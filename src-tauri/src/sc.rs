//! Talks to the private API the SoundCloud website itself uses (api-v2).
//! This is not the official, documented API: it can change without notice.
//! Rules this code keeps:
//! - it never sees the password: the session comes from SoundCloud's own sign-in page;
//! - it never logs the session token or signed stream URLs;
//! - it skips encrypted (DRM) streams instead of trying to play them;
//! - it identifies itself honestly and does nothing to get past bot checks.

use std::io::Write;
use std::path::PathBuf;
use std::time::Instant;

use regex::Regex;
use serde_json::{json, Value};
use tokio::sync::Mutex;

const API: &str = "https://api-v2.soundcloud.com";

pub fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn shape_obj(o: &Value) -> String {
    o.as_object()
        .map(|m| m.keys().cloned().collect::<Vec<_>>().join(","))
        .unwrap_or_else(|| "-".into())
}

/// Field names of a reply (and of its first collection item), for the probe log.
fn shape(v: &Value) -> String {
    let keys = |o: &Value| {
        o.as_object()
            .map(|m| m.keys().cloned().collect::<Vec<_>>().join(","))
            .unwrap_or_else(|| "-".into())
    };
    let mut s = format!("keys [{}]", keys(v));
    if let Some(items) = v["collection"].as_array() {
        s += &format!("; {} items", items.len());
        let types: std::collections::BTreeSet<&str> = items.iter().filter_map(|i| i["type"].as_str()).collect();
        if !types.is_empty() {
            s += &format!("; types [{}]", types.into_iter().collect::<Vec<_>>().join(","));
        }
        if let Some(first) = items.first() {
            s += &format!("; item [{}]", keys(first));
            for nested in ["track", "playlist", "user", "items"] {
                if first.get(nested).map_or(false, |n| n.is_object()) {
                    s += &format!("; item.{nested} [{}]", keys(&first[nested]));
                }
            }
        }
    }
    s
}

pub struct Sc {
    http: reqwest::Client,
    token: Mutex<Option<String>>,
    client_id: Mutex<Option<String>>,
    log: Mutex<Vec<String>>,
    log_file: Option<PathBuf>,
    started: Instant,
}

impl Sc {
    pub fn new(log_file: Option<PathBuf>) -> Self {
        if let Some(path) = &log_file {
            let _ = std::fs::write(path, "");
        }
        let http = reqwest::Client::builder()
            .user_agent(concat!(
                "Wavedeck/",
                env!("CARGO_PKG_VERSION"),
                " (personal desktop client)"
            ))
            .build()
            .expect("HTTP client");
        Self {
            http,
            token: Mutex::new(None),
            client_id: Mutex::new(None),
            log: Mutex::new(Vec::new()),
            log_file,
            started: Instant::now(),
        }
    }

    pub async fn token(&self) -> Option<String> {
        self.token.lock().await.clone()
    }

    pub async fn set_token(&self, token: Option<String>) {
        *self.token.lock().await = token;
    }

    pub async fn log(&self, line: impl Into<String>) {
        let line = format!("[{:>7.1}s] {}", self.started.elapsed().as_secs_f32(), line.into());
        if let Some(path) = &self.log_file {
            if let Ok(mut f) = std::fs::OpenOptions::new().append(true).create(true).open(path) {
                let _ = writeln!(f, "{line}");
            }
        }
        let mut log = self.log.lock().await;
        log.push(line);
        let n = log.len();
        if n > 400 {
            log.drain(0..n - 400);
        }
    }

    pub async fn logs(&self) -> Vec<String> {
        self.log.lock().await.clone()
    }

    /// The website's public client ID, read from the website's own script bundles.
    async fn client_id(&self) -> Result<String, String> {
        if let Some(id) = self.client_id.lock().await.clone() {
            return Ok(id);
        }
        let resp = self.http.get("https://soundcloud.com/").send().await.map_err(err)?;
        let status = resp.status();
        self.log(format!("GET soundcloud.com -> {}", status.as_u16())).await;
        if !status.is_success() {
            return Err(format!("soundcloud.com answered HTTP {}", status.as_u16()));
        }
        let html = resp.text().await.map_err(err)?;
        let script_re = Regex::new(r#"https://a-v2\.sndcdn\.com/assets/[^"'\s]+\.js"#).unwrap();
        let id_re = Regex::new(r#"client_id["']?\s*[:=]\s*["']?([A-Za-z0-9]{32})"#).unwrap();
        let scripts: Vec<String> = script_re.find_iter(&html).map(|m| m.as_str().to_string()).collect();
        self.log(format!("Found {} website script bundles", scripts.len())).await;
        // The ID usually lives in one of the last bundles.
        for src in scripts.iter().rev() {
            let Ok(resp) = self.http.get(src).send().await else { continue };
            let Ok(js) = resp.text().await else { continue };
            if let Some(c) = id_re.captures(&js) {
                let id = c[1].to_string();
                *self.client_id.lock().await = Some(id.clone());
                self.log("Found the website's public client ID").await;
                return Ok(id);
            }
        }
        Err("Couldn't find the website's client ID in its scripts".into())
    }

    /// GET on api-v2 (or a full api-v2 URL) as the signed-in user.
    async fn get(&self, path_or_url: &str, query: &[(&str, String)]) -> Result<Value, String> {
        self.get_as(path_or_url, query, true).await
    }

    /// Builds an api-v2 URL from a path ("/me") or a full URL (a `next_href`).
    /// Anything that isn't exactly https://api-v2.soundcloud.com is refused, so the
    /// session token can never be sent to another host.
    fn api_url(path_or_url: &str) -> Result<reqwest::Url, String> {
        let mut url = if path_or_url.starts_with('/') {
            reqwest::Url::parse(&format!("{API}{path_or_url}"))
        } else {
            reqwest::Url::parse(path_or_url)
        }
        .map_err(err)?;
        if url.scheme() != "https" || url.host_str() != Some("api-v2.soundcloud.com") || url.port().is_some() {
            return Err("Refusing to send the session outside api-v2.soundcloud.com".into());
        }
        // Drop any client_id already in the URL; the current one is added on send.
        let kept: Vec<(String, String)> = url
            .query_pairs()
            .filter(|(k, _)| k != "client_id")
            .map(|(k, v)| (k.into_owned(), v.into_owned()))
            .collect();
        url.set_query(None);
        if !kept.is_empty() {
            url.query_pairs_mut().extend_pairs(kept);
        }
        Ok(url)
    }

    /// GET on api-v2 for the frontend: a path or a `next_href`, plus query pairs.
    pub async fn api_get(&self, path_or_url: &str, query: &[(String, String)]) -> Result<Value, String> {
        let q: Vec<(&str, String)> = query.iter().map(|(k, v)| (k.as_str(), v.clone())).collect();
        self.get(path_or_url, &q).await
    }

    /// GET on api-v2, with or without the user's session.
    async fn get_as(&self, path_or_url: &str, query: &[(&str, String)], signed_in: bool) -> Result<Value, String> {
        let url = Self::api_url(path_or_url)?;
        let token = self.token().await.ok_or("Not signed in")?;
        let client_id = self.client_id().await?;
        let mut q: Vec<(&str, String)> = query.iter().filter(|(k, _)| *k != "client_id").cloned().collect();
        q.push(("client_id", client_id));
        let short = url.path().to_string();
        let mut req = self.http.get(url).query(&q).header("Accept", "application/json");
        if signed_in {
            req = req.header("Authorization", format!("OAuth {token}"));
        }
        let resp = req.send().await.map_err(err)?;
        let status = resp.status();
        let limits: Vec<String> = resp
            .headers()
            .iter()
            .filter(|(k, _)| k.as_str().starts_with("x-ratelimit") || k.as_str() == "retry-after")
            .map(|(k, v)| format!("{}={}", k, v.to_str().unwrap_or("?")))
            .collect();
        self.log(format!(
            "GET {short}{} -> {}{}",
            if signed_in { "" } else { " (no session)" },
            status.as_u16(),
            if limits.is_empty() { String::new() } else { format!("  [{}]", limits.join(", ")) }
        ))
        .await;
        let body = resp.text().await.map_err(err)?;
        if !status.is_success() {
            let snippet: String = body.chars().take(200).collect();
            return Err(format!("HTTP {} from {short}: {snippet}", status.as_u16()));
        }
        serde_json::from_str(&body).map_err(|e| format!("Unexpected reply from {short}: {e}"))
    }

    pub async fn me(&self) -> Result<Value, String> {
        self.get("/me", &[]).await
    }

    /// Read-only check of the endpoints the next features need. Logs each one's
    /// status and the *names* of the fields it returns, never their contents.
    pub async fn probe(&self, user_id: u64, track_id: Option<u64>) {
        let five = || vec![("limit", "5".to_string())];
        let mut endpoints: Vec<(&str, String, Vec<(&str, String)>)> = vec![
            ("Feed", "/stream".into(), five()),
            ("SoundCloud history", "/me/play-history/tracks".into(), five()),
            ("Library", "/me/library/all".into(), five()),
            ("Playlists", format!("/users/{user_id}/playlists_without_albums"), five()),
            ("Playlists (all)", format!("/users/{user_id}/playlists"), five()),
            ("Following", format!("/users/{user_id}/followings"), five()),
            ("Discover", "/mixed-selections".into(), five()),
            ("Search", "/search/tracks".into(), vec![("q", "mix".into()), ("limit", "5".into())]),
        ];
        if let Some(t) = track_id {
            endpoints.push((
                "Comments",
                format!("/tracks/{t}/comments"),
                vec![("threaded", "0".into()), ("filter_replies", "1".into()), ("limit", "5".into())],
            ));
            endpoints.push(("Related", format!("/tracks/{t}/related"), five()));
        }
        self.log("[probe] start").await;
        let mut playlist_id: Option<u64> = None;
        for (name, path, query) in endpoints {
            match self.get(&path, &query).await {
                Ok(v) => {
                    self.log(format!("[probe] {name} OK: {}", shape(&v))).await;
                    if name == "Library" {
                        playlist_id = v["collection"]
                            .as_array()
                            .and_then(|a| a.iter().find_map(|i| i["playlist"]["id"].as_u64()));
                    }
                    if name == "Discover" {
                        // What kinds of cards each Discover row holds, and their fields.
                        for row in v["collection"].as_array().into_iter().flatten().take(4) {
                            let inner = row["items"]["collection"].as_array();
                            let kinds: std::collections::BTreeSet<&str> = inner
                                .into_iter()
                                .flatten()
                                .filter_map(|i| i["kind"].as_str())
                                .collect();
                            let first = inner.and_then(|a| a.first()).map(shape_obj).unwrap_or_default();
                            self.log(format!(
                                "[probe] Discover row kinds [{}]; first card [{first}]",
                                kinds.into_iter().collect::<Vec<_>>().join(",")
                            ))
                            .await;
                        }
                    }
                }
                Err(e) => {
                    let short: String = e.chars().take(80).collect();
                    self.log(format!("[probe] {name} FAILED: {short}")).await
                }
            }
        }
        if let Some(pid) = playlist_id {
            match self.get(&format!("/playlists/{pid}"), &[]).await {
                Ok(v) => {
                    let tracks = v["tracks"].as_array().cloned().unwrap_or_default();
                    let full = tracks.iter().filter(|t| t["title"].is_string()).count();
                    self.log(format!(
                        "[probe] Playlist detail OK: {} tracks, {full} with full details; keys [{}]",
                        tracks.len(),
                        shape_obj(&v)
                    ))
                    .await;
                    let ids: Vec<String> = tracks
                        .iter()
                        .filter(|t| !t["title"].is_string())
                        .filter_map(|t| t["id"].as_u64())
                        .take(5)
                        .map(|i| i.to_string())
                        .collect();
                    if !ids.is_empty() {
                        match self.get("/tracks", &[("ids", ids.join(","))]).await {
                            Ok(v) => {
                                let n = v.as_array().map(|a| a.len()).unwrap_or(0);
                                self.log(format!(
                                    "[probe] Track batch OK: {} (array of {n})",
                                    if v.is_array() { "array" } else { "object" }
                                ))
                                .await
                            }
                            Err(e) => self.log(format!("[probe] Track batch FAILED: {e}")).await,
                        }
                    }
                }
                Err(e) => self.log(format!("[probe] Playlist detail FAILED: {e}")).await,
            }
        }
        self.log("[probe] done").await;
    }

    /// Picks an unencrypted stream for the track and returns its playable URL.
    pub async fn resolve_stream(&self, track_id: u64) -> Result<Value, String> {
        let track = self.get(&format!("/tracks/{track_id}"), &[]).await?;
        let transcodings = track["media"]["transcodings"].as_array().cloned().unwrap_or_default();
        let describe = |t: &Value| {
            format!(
                "{} {} preset={} quality={}{}",
                t["format"]["protocol"].as_str().unwrap_or("?"),
                t["format"]["mime_type"].as_str().unwrap_or("?"),
                t["preset"].as_str().unwrap_or("?"),
                t["quality"].as_str().unwrap_or("?"),
                if t["snipped"].as_bool().unwrap_or(false) { " snipped" } else { "" }
            )
        };
        self.log(format!(
            "Track {track_id} (policy {}, has track_authorization: {}) offers: {}",
            track["policy"].as_str().unwrap_or("?"),
            track["track_authorization"].is_string(),
            transcodings.iter().map(describe).collect::<Vec<_>>().join("; ")
        ))
        .await;

        // Unencrypted streams only, best first. Encrypted (DRM) ones are never tried.
        let rank = |t: &Value| {
            let protocol = t["format"]["protocol"].as_str().unwrap_or("");
            let mime = t["format"]["mime_type"].as_str().unwrap_or("");
            match (protocol, mime.contains("aac") || mime.contains("mp4"), mime.contains("mpeg")) {
                ("hls", true, _) => Some(0),
                ("hls", _, true) => Some(1),
                ("progressive", _, _) => Some(2),
                ("hls", _, _) => Some(3),
                _ => None,
            }
        };
        let mut candidates: Vec<&Value> = transcodings.iter().filter(|t| rank(*t).is_some()).collect();
        candidates.sort_by_key(|t| rank(*t));
        if candidates.is_empty() {
            return Err("This track only offers encrypted (DRM) streams, so it's skipped".into());
        }

        let mut query = Vec::new();
        if let Some(auth) = track["track_authorization"].as_str() {
            query.push(("track_authorization", auth.to_string()));
        }
        let mut last_error = String::new();
        for chosen in candidates {
            let Some(lookup) = chosen["url"].as_str() else { continue };
            self.log(format!("Trying {}", describe(chosen))).await;
            // The website asks with the session when signed in, and without it when not: try both.
            for signed_in in [true, false] {
                match self.get_as(lookup, &query, signed_in).await {
                    Ok(resolved) => {
                        let Some(url) = resolved["url"].as_str() else {
                            last_error = "Stream lookup returned no URL".into();
                            continue;
                        };
                        if let Ok(u) = reqwest::Url::parse(url) {
                            self.log(format!("Stream served from {}", u.host_str().unwrap_or("?"))).await;
                        }
                        return Ok(json!({
                            "url": url,
                            "protocol": chosen["format"]["protocol"],
                            "mime": chosen["format"]["mime_type"],
                            "preset": chosen["preset"],
                            "snipped": chosen["snipped"].as_bool().unwrap_or(false) || track["policy"] == "SNIP",
                        }));
                    }
                    Err(e) => last_error = e,
                }
            }
        }
        Err(format!("No stream worked. Last error: {last_error}"))
    }

    /// Waveform heights from SoundCloud's waveform CDN.
    pub async fn waveform(&self, url: &str) -> Result<Value, String> {
        if !url.starts_with("https://wave.sndcdn.com/") {
            return Err("Unexpected waveform address".into());
        }
        let url = match url.strip_suffix(".png") {
            Some(base) => format!("{base}.json"),
            None => url.to_string(),
        };
        let resp = self.http.get(&url).send().await.map_err(err)?;
        let status = resp.status();
        self.log(format!("GET waveform -> {}", status.as_u16())).await;
        if !status.is_success() {
            return Err(format!("Waveform answered HTTP {}", status.as_u16()));
        }
        let v: Value = resp.json().await.map_err(err)?;
        Ok(json!({ "height": v["height"], "samples": v["samples"] }))
    }
}

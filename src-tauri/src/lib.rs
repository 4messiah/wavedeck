mod sc;

use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use sc::{err, Sc};

const LOGIN_LABEL: &str = "login";
const SITE: &str = "https://soundcloud.com";
const SESSION_COOKIE: &str = "oauth_token";

/// Reads the SoundCloud session from the shared WebView2 cookie store.
/// Returns the token (if signed in) and the cookie names (never values) for diagnosis.
fn session_from_cookies(win: &WebviewWindow) -> Result<(Option<String>, Vec<String>), String> {
    let url = Url::parse(SITE).map_err(err)?;
    let cookies = win.cookies_for_url(url).map_err(err)?;
    let mut names: Vec<String> = cookies.iter().map(|c| c.name().to_string()).collect();
    names.sort();
    let token = cookies
        .iter()
        .find(|c| c.name() == SESSION_COOKIE)
        .map(|c| c.value().to_string())
        .filter(|v| !v.is_empty());
    Ok((token, names))
}

#[derive(Serialize)]
struct Session {
    signed_in: bool,
    username: Option<String>,
    user_id: Option<u64>,
    error: Option<String>,
}

#[tauri::command]
async fn session_status(app: AppHandle, sc: State<'_, Arc<Sc>>) -> Result<Session, String> {
    if sc.token().await.is_none() {
        if let Some(main) = app.get_webview_window("main") {
            if let Ok((Some(token), _)) = session_from_cookies(&main) {
                sc.log("Reusing the saved SoundCloud session").await;
                sc.set_token(Some(token)).await;
            }
        }
    }
    let signed_out = |error: Option<String>| Session { signed_in: false, username: None, user_id: None, error };
    if sc.token().await.is_none() {
        return Ok(signed_out(None));
    }
    match sc.me().await {
        Ok(me) => Ok(Session {
            signed_in: true,
            username: me["username"].as_str().map(String::from),
            user_id: me["id"].as_u64(),
            error: None,
        }),
        Err(e) => {
            sc.log(format!("Profile check failed: {e}")).await;
            Ok(signed_out(Some(e)))
        }
    }
}

#[tauri::command]
async fn open_login(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(LOGIN_LABEL) {
        let _ = win.set_focus();
        return Ok(());
    }
    let url = Url::parse(SITE).map_err(err)?;
    WebviewWindowBuilder::new(&app, LOGIN_LABEL, WebviewUrl::External(url))
        .title("Sign in to SoundCloud")
        .inner_size(1000.0, 760.0)
        .center()
        .build()
        .map_err(err)?;
    let app2 = app.clone();
    tauri::async_runtime::spawn(async move { watch_login(app2).await });
    Ok(())
}

/// Waits until the user has signed in on SoundCloud's page, then closes that window.
async fn watch_login(app: AppHandle) {
    let sc = app.state::<Arc<Sc>>().inner().clone();
    sc.log("Sign-in window opened").await;
    let mut last_names: Vec<String> = Vec::new();
    for _ in 0..1800 {
        tokio::time::sleep(Duration::from_secs(1)).await;
        let Some(win) = app.get_webview_window(LOGIN_LABEL) else {
            sc.log("Sign-in window closed before signing in").await;
            let _ = app.emit("login-cancelled", ());
            return;
        };
        match session_from_cookies(&win) {
            Ok((Some(token), _)) => {
                sc.set_token(Some(token)).await;
                sc.log("Signed in: found the session cookie").await;
                let _ = win.close();
                let _ = app.emit("login-complete", ());
                return;
            }
            Ok((None, names)) => {
                if names != last_names {
                    sc.log(format!("Cookies on soundcloud.com: {}", names.join(", "))).await;
                    last_names = names;
                }
            }
            Err(e) => sc.log(format!("Reading cookies failed: {e}")).await,
        }
    }
    sc.log("Gave up waiting for sign-in after 30 minutes").await;
}

#[tauri::command]
async fn sign_out(app: AppHandle, sc: State<'_, Arc<Sc>>) -> Result<(), String> {
    sc.set_token(None).await;
    if let Some(main) = app.get_webview_window("main") {
        // Same cookie store as the sign-in window, so this signs SoundCloud out too.
        main.clear_all_browsing_data().map_err(err)?;
    }
    sc.log("Signed out and cleared the saved session").await;
    Ok(())
}

/// Read-only access to api-v2 for the interface. `Sc` refuses any other host.
#[tauri::command]
async fn api_get(sc: State<'_, Arc<Sc>>, path: String, query: Vec<(String, String)>) -> Result<Value, String> {
    sc.api_get(&path, &query).await
}

#[tauri::command]
async fn probe(sc: State<'_, Arc<Sc>>, user_id: u64, track_id: Option<u64>) -> Result<(), String> {
    sc.probe(user_id, track_id).await;
    Ok(())
}

#[tauri::command]
async fn resolve_stream(sc: State<'_, Arc<Sc>>, track_id: u64) -> Result<Value, String> {
    sc.resolve_stream(track_id).await
}

#[tauri::command]
async fn waveform(sc: State<'_, Arc<Sc>>, url: String) -> Result<Value, String> {
    sc.waveform(&url).await
}

#[tauri::command]
async fn diagnostics(sc: State<'_, Arc<Sc>>) -> Result<Vec<String>, String> {
    Ok(sc.logs().await)
}

#[tauri::command]
async fn note(sc: State<'_, Arc<Sc>>, line: String) -> Result<(), String> {
    sc.log(line).await;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Arc::new(Sc::new(Some(dir.join("wavedeck.log")))));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            session_status,
            open_login,
            sign_out,
            api_get,
            probe,
            resolve_stream,
            waveform,
            diagnostics,
            note
        ])
        .run(tauri::generate_context!())
        .expect("error while running Wavedeck");
}

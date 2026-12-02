// Made-up data for previewing the interface in a plain browser tab (no SoundCloud
// involved). Only used when the page isn't running inside the Wavedeck app.
import type { Track } from "./types";

const words = ["night", "drive", "lumen", "glass", "afterhours", "static", "velvet", "orbit", "neon", "drift", "halo", "echo", "cinder", "tidal", "y2k", "bloom"];
const artists = ["datafruits", "phoeNXC", "lilith*", "virtual brat", "pissxie", "NON STOP NXC", "nightchop", "loving"];

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

const cover = (i: number) => {
  const h = (i * 47) % 360;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${h},70%,55%)'/><stop offset='1' stop-color='hsl(${(h + 60) % 360},60%,25%)'/></linearGradient></defs><rect width='200' height='200' fill='url(#g)'/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

const tracks: Track[] = Array.from({ length: 420 }, (_, i) => {
  const long = rand() < 0.18;
  const title = `${pick(words)} ${pick(words)}${rand() < 0.3 ? " (extended edit)" : ""}${long ? " - live set" : ""}`;
  return {
    id: 1000 + i,
    title: title[0].toUpperCase() + title.slice(1),
    duration: Math.round((long ? 1800 + rand() * 5400 : 90 + rand() * 300) * 1000),
    artwork_url: rand() < 0.08 ? null : cover(i),
    permalink_url: `https://example.invalid/track-${i}`,
    waveform_url: "https://wave.sndcdn.com/preview_m.json",
    policy: rand() < 0.06 ? "SNIP" : "ALLOW",
    user: { id: i % 8, username: pick(artists) },
    description: "Preview data.\nTracklist:\n00:00 intro\n03:12 something",
    genre: "Electronic",
    playback_count: Math.round(rand() * 200000),
    likes_count: Math.round(rand() * 5000),
    comment_count: Math.round(rand() * 300),
  };
});

let silent: string | null = null;
function silentWav(seconds = 60) {
  if (silent) return silent;
  const rate = 8000;
  const n = rate * seconds;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, "data"); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  silent = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
  return silent;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fixture(cmd: string, args?: Record<string, unknown>): Promise<unknown> {
  await delay(80);
  switch (cmd) {
    case "session_status":
      return { signed_in: true, username: "preview", user_id: 1, error: null };
    case "api_get": {
      const path = String(args?.path ?? "");
      const query = Object.fromEntries((args?.query as [string, string][]) ?? []);
      if (path.includes("track_likes")) return { collection: tracks.map((track) => ({ track })), next_href: null };
      if (path === "/stream")
        return {
          collection: tracks.slice(100, 160).map((track, i) => ({
            type: i % 9 === 4 ? "track-promoted" : i % 3 === 0 ? "track-repost" : "track",
            track,
            user: { id: 9, username: pick(artists) },
            created_at: `2026-12-0${(i % 9) + 1}`,
          })),
          next_href: null,
        };
      if (path === "/me/library/all")
        return {
          collection: ["late night", "y3k sets", "club edits", "va4 / va5", "a very long playlist name that should truncate nicely"].map((title, i) => ({
            type: "playlist",
            playlist: { id: 500 + i, title, artwork_url: cover(i * 3), track_count: 20 + i * 7, user: { id: 1, username: "preview" } },
          })),
        };
      if (path.startsWith("/playlists/"))
        return { id: 500, title: "x", tracks: tracks.slice(200, 240).map((t, i) => (i < 5 ? t : { id: t.id, kind: "track" })) };
      if (path === "/tracks") {
        const ids = new Set(String(query.ids).split(",").map(Number));
        return tracks.filter((t) => ids.has(t.id));
      }
      if (path.startsWith("/search/tracks")) {
        const q = String(query.q ?? "").toLowerCase();
        const hits = tracks.filter((t) => t.title.toLowerCase().includes(q.split(" ")[0] ?? ""));
        return { collection: hits.slice(0, Number(query.limit ?? 50)), total_results: hits.length, next_href: null };
      }
      if (path === "/mixed-selections")
        return {
          collection: ["Made for you", "Trending in Electronic", "Fresh pressed"].map((title, r) => ({
            id: r,
            title,
            description: r === 0 ? "Mixes built from your likes" : null,
            items: {
              collection: Array.from({ length: 9 }, (_, i) => ({
                urn: `soundcloud:system-playlists:${r}-${i}`,
                kind: "system-playlist",
                short_title: `${pick(words)} mix`,
                short_description: pick(artists),
                artwork_url: cover(r * 10 + i),
                tracks: tracks.slice(r * 30 + i, r * 30 + i + 15).map((t) => ({ id: t.id, kind: "track" })),
              })),
            },
          })),
        };
      if (path.includes("/comments")) {
        const t = tracks.find((x) => path.includes(String(x.id)));
        const len = t ? t.duration : 60000;
        const bodies = ["ID?? this is insane", "the drop at 1:12 🔥", "tracklist please", "so good", "what is this track", "brb crying", "best part"];
        return {
          collection: Array.from({ length: 40 }, (_, i) => ({
            id: i,
            body: pick(bodies),
            timestamp: i === 3 ? null : Math.round(rand() * len),
            created_at: "2026-11-01",
            user: { id: i, username: pick(artists) },
          })),
          next_href: null,
        };
      }
      return { collection: [] };
    }
    case "resolve_stream":
      return { url: silentWav(), protocol: "progressive", mime: "audio/wav", preset: "preview", snipped: false };
    case "waveform":
      return { height: 140, samples: Array.from({ length: 1800 }, (_, i) => 30 + Math.abs(Math.sin(i / 23) * 80) + rand() * 30) };
    case "diagnostics":
      return ["Preview mode: made-up data, nothing is sent to SoundCloud."];
    default:
      return null;
  }
}

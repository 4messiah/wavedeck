import type { Track } from "./types";

export const fmt = (sec: number) => {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  const m = Math.floor((sec / 60) % 60);
  const h = Math.floor(sec / 3600);
  return h ? `${h}:${m.toString().padStart(2, "0")}:${s}` : `${m}:${s}`;
};

/** SoundCloud's API hands out 100px artwork ("-large"); ask for a size that stays sharp. */
export const art = (url: string | null | undefined, size: "t200x200" | "t500x500" = "t200x200") =>
  url ? url.replace("-large.", `-${size}.`) : null;

export const isSet = (t: Track) => t.duration > 15 * 60 * 1000;
export const isPreview = (t: Track) => t.policy === "SNIP";

export const compact = (n: number | null | undefined) =>
  n == null ? "" : Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** Keeps only the fields the app uses, so saved history and queue stay small. */
export const slim = (t: Track): Track => ({
  id: t.id,
  title: t.title,
  duration: t.duration,
  artwork_url: t.artwork_url,
  permalink_url: t.permalink_url,
  waveform_url: t.waveform_url,
  policy: t.policy,
  user: t.user ? { id: t.user.id, username: t.user.username } : undefined,
});

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable: not worth interrupting playback */
  }
}

/** Simple match score for the command palette: every word must appear; earlier is better. */
export function score(t: Track, words: string[]): number {
  const title = t.title.toLowerCase();
  const artist = (t.user?.username ?? "").toLowerCase();
  let total = 0;
  for (const w of words) {
    const i = title.indexOf(w);
    const j = artist.indexOf(w);
    if (i < 0 && j < 0) return -1;
    total += i >= 0 ? (i === 0 ? 3 : 2) : 1;
  }
  return total;
}

export function shuffled<T>(items: T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Playback engine: one <audio> element, hls.js for HLS streams, the queue and
// the OS media controls. Stream addresses are fetched only when a track plays.
import Hls from "hls.js";
import { createSignal } from "solid-js";
import { api } from "./api";
import { commentsFor, loadComments } from "./data";
import { notify, recordPlay } from "./store";
import type { StreamInfo, Track, Waveform } from "./types";
import { art, load, save, slim } from "./util";

export type Context = { name: string; tracks: Track[]; index: number };

const audio = new Audio();
audio.preload = "auto";

const saved = load<{ track: Track; time: number } | null>("wd.now", null);

export const [current, setCurrent] = createSignal<Track | null>(saved?.track ?? null);
export const [playing, setPlaying] = createSignal(false);
export const [buffering, setBuffering] = createSignal(false);
export const [position, setPosition] = createSignal(saved?.time ?? 0);
export const [duration, setDuration] = createSignal((saved?.track.duration ?? 0) / 1000);
export const [volume, setVolumeSignal] = createSignal<number>(load("wd.volume", 0.8));
export const [muted, setMuted] = createSignal(false);
export const [wave, setWave] = createSignal<Waveform | null>(null);
export const [stream, setStream] = createSignal<StreamInfo | null>(null);
export const [upNext, setUpNext] = createSignal<Track[]>(load("wd.upnext", []));
export const [context, setContext] = createSignal<Context | null>(null);
export const [accent, setAccent] = createSignal<string | null>(null);

let hls: Hls | null = null;
let loadedId: number | null = null;
let pendingSeek: number | null = saved?.time ?? null;
let loadRun = 0;
let recordedFor: number | null = null;
let seekStarted: number | null = null;

audio.volume = volume() ** 2;

/** Current playback time, read straight from the element (for animation frames). */
export const now = () => (loadedId === current()?.id ? audio.currentTime : position());
export const length = () => (isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration());

function teardown() {
  hls?.destroy();
  hls = null;
  audio.removeAttribute("src");
  audio.load();
  loadedId = null;
}

async function loadTrack(t: Track, autoplay: boolean): Promise<void> {
  const run = ++loadRun;
  teardown();
  setCurrent(t);
  setStream(null);
  setWave(null);
  setPlaying(false);
  setBuffering(autoplay);
  setDuration(t.duration / 1000);
  if (pendingSeek == null) setPosition(0);
  updateMediaSession(t);
  readAccent(t);
  if (commentsFor() !== t.id) loadComments(t.id);

  if (t.waveform_url) {
    api.waveform(t.waveform_url).then(
      (w) => run === loadRun && setWave(w),
      () => {},
    );
  }

  let info: StreamInfo;
  try {
    info = await api.resolveStream(t.id);
  } catch (e) {
    if (run !== loadRun) return;
    setBuffering(false);
    notify(`Can't play “${t.title}”: ${e}`);
    return;
  }
  if (run !== loadRun) return;
  setStream(info);
  loadedId = t.id;

  audio.addEventListener(
    "loadedmetadata",
    () => {
      if (run !== loadRun) return;
      if (pendingSeek != null) {
        audio.currentTime = Math.min(pendingSeek, Math.max(0, audio.duration - 1));
        pendingSeek = null;
      }
      if (autoplay) audio.play().catch((e) => notify(String(e)));
      else setBuffering(false);
    },
    { once: true },
  );

  if (info.protocol === "hls") {
    if (!Hls.isSupported()) {
      notify("This system can't play HLS streams.");
      return;
    }
    hls = new Hls({ maxBufferLength: 30, maxMaxBufferLength: 120 });
    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (!data.fatal) return;
      api.note(`[player] fatal ${data.type}: ${data.details}`);
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls?.startLoad();
      else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls?.recoverMediaError();
      else notify(`Playback error: ${data.details}`);
    });
    hls.loadSource(info.url);
    hls.attachMedia(audio);
  } else {
    audio.src = info.url;
  }
}

// ---- Public controls

export function playContext(name: string, tracks: Track[], index: number) {
  if (!tracks[index]) return;
  setContext({ name, tracks, index });
  pendingSeek = null;
  loadTrack(tracks[index], true);
}

export function playTrack(t: Track) {
  pendingSeek = null;
  loadTrack(t, true);
}

export function toggle() {
  const t = current();
  if (!t) return;
  if (loadedId !== t.id) {
    loadTrack(t, true); // e.g. the track restored from last session
    return;
  }
  if (audio.paused) audio.play().catch((e) => notify(String(e)));
  else audio.pause();
}

export function next() {
  const queued = upNext();
  if (queued.length) {
    setUpNext(queued.slice(1));
    pendingSeek = null;
    loadTrack(queued[0], true);
    return;
  }
  const ctx = context();
  if (ctx && ctx.index + 1 < ctx.tracks.length) {
    setContext({ ...ctx, index: ctx.index + 1 });
    pendingSeek = null;
    loadTrack(ctx.tracks[ctx.index + 1], true);
    return;
  }
  audio.pause();
}

export function prev() {
  const ctx = context();
  if (now() > 3 || !ctx || ctx.index === 0) {
    seek(0);
    return;
  }
  setContext({ ...ctx, index: ctx.index - 1 });
  pendingSeek = null;
  loadTrack(ctx.tracks[ctx.index - 1], true);
}

export function jumpInContext(index: number) {
  const ctx = context();
  if (ctx) playContext(ctx.name, ctx.tracks, index);
}

export function seek(sec: number) {
  const t = current();
  if (!t) return;
  const target = Math.max(0, Math.min(sec, length() - 0.5));
  if (loadedId !== t.id) {
    pendingSeek = target;
    setPosition(target);
    return;
  }
  seekStarted = performance.now();
  audio.currentTime = target;
  setPosition(target);
}

export const seekBy = (delta: number) => seek(now() + delta);
export const seekFraction = (f: number) => seek(f * length());

export function setVolume(v: number) {
  const clamped = Math.max(0, Math.min(1, v));
  setVolumeSignal(clamped);
  audio.volume = clamped ** 2; // perceptually even steps
  if (clamped > 0 && muted()) toggleMute();
  save("wd.volume", clamped);
}

export function toggleMute() {
  setMuted(!muted());
  audio.muted = muted();
}

export function enqueue(t: Track) {
  setUpNext([...upNext(), slim(t)]);
  notify(`Added to queue: ${t.title}`);
}

export function enqueueNext(t: Track) {
  setUpNext([slim(t), ...upNext()]);
  notify(`Playing next: ${t.title}`);
}

export const removeQueued = (i: number) => setUpNext(upNext().filter((_, k) => k !== i));
export const clearQueue = () => setUpNext([]);

// ---- Element events

audio.addEventListener("playing", () => {
  setPlaying(true);
  setBuffering(false);
  if (seekStarted != null) {
    api.note(`[seek] resumed in ${Math.round(performance.now() - seekStarted)} ms at ${Math.round(audio.currentTime)}s`);
    seekStarted = null;
  }
  const t = current();
  if (t && recordedFor !== t.id) {
    recordedFor = t.id;
    recordPlay(t);
  }
});
audio.addEventListener("pause", () => setPlaying(false));
audio.addEventListener("waiting", () => {
  setBuffering(true);
  if (seekStarted == null) api.note(`[buffer] stalled at ${Math.round(audio.currentTime)}s`);
});
audio.addEventListener("timeupdate", () => setPosition(audio.currentTime));
audio.addEventListener("durationchange", () => isFinite(audio.duration) && setDuration(audio.duration));
audio.addEventListener("ended", () => {
  recordedFor = null;
  next();
});

// Remember what was playing and where, a few times a minute and on close.
const remember = () => {
  const t = current();
  save("wd.now", t ? { track: slim(t), time: now() } : null);
  save("wd.upnext", upNext());
};
setInterval(remember, 5000);
window.addEventListener("beforeunload", remember);

// ---- OS media controls (media keys, Windows media overlay)

function updateMediaSession(t: Track) {
  if (!("mediaSession" in navigator)) return;
  const big = art(t.artwork_url, "t500x500");
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: t.user?.username ?? "",
    artwork: big ? [{ src: big, sizes: "500x500", type: "image/jpeg" }] : [],
  });
}

if ("mediaSession" in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler("play", () => toggle());
  ms.setActionHandler("pause", () => audio.pause());
  ms.setActionHandler("nexttrack", () => next());
  ms.setActionHandler("previoustrack", () => prev());
  ms.setActionHandler("seekbackward", () => seekBy(-10));
  ms.setActionHandler("seekforward", () => seekBy(10));
  ms.setActionHandler("seekto", (d) => d.seekTime != null && seek(d.seekTime));
}

// ---- Artwork colour: one muted hue for the glow behind the player

function readAccent(t: Track) {
  const src = art(t.artwork_url);
  if (!src) return setAccent(null);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 24;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, 24, 24);
      const d = ctx.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < d.length; i += 4) {
        const max = Math.max(d[i], d[i + 1], d[i + 2]);
        const min = Math.min(d[i], d[i + 1], d[i + 2]);
        const weight = (max - min) / 255 + 0.05; // favour colourful pixels
        r += d[i] * weight; g += d[i + 1] * weight; b += d[i + 2] * weight; w += weight;
      }
      if (current()?.id === t.id) setAccent(`rgb(${Math.round(r / w)}, ${Math.round(g / w)}, ${Math.round(b / w)})`);
    } catch {
      setAccent(null); // artwork server didn't allow reading pixels
    }
  };
  img.onerror = () => setAccent(null);
  img.src = src;
}

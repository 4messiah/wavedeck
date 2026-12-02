import { createSignal } from "solid-js";
import { api } from "./api";
import type { HistoryEntry, Page, Session, Track } from "./types";
import { load, save, slim } from "./util";

export type View = "feed" | "likes" | "history" | "discover" | "search" | "playlist" | "log";

/** The playlist (or Discover card) shown in the "playlist" view. */
export type OpenList = {
  key: string;
  title: string;
  subtitle?: string;
  source: { id?: number | string; tracks?: Partial<Track>[] };
};

export const [session, setSession] = createSignal<Session | null>(null);
export const [openList, setOpenList] = createSignal<OpenList | null>(load<OpenList | null>("wd.openlist", null));
const initialView = load<View>("wd.view", "feed");
export const [view, setView] = createSignal<View>(initialView === "playlist" && !openList() ? "feed" : initialView);

export function openPlaylist(list: OpenList) {
  setOpenList(list);
  setView("playlist");
}
export const [drawerOpen, setDrawerOpen] = createSignal(load("wd.drawer", true));
export const [drawerTab, setDrawerTab] = createSignal<"queue" | "comments" | "info">("queue");
/** Show a comment caption above the waveform as playback passes it. */
export const [liveComments, setLiveCommentsSignal] = createSignal(load("wd.liveComments", true));
export function setLiveComments(on: boolean) {
  setLiveCommentsSignal(on);
  save("wd.liveComments", on);
}
export const [paletteOpen, setPaletteOpen] = createSignal(false);

// ---- Likes (loaded page by page; the first page shows right away)
export const [likes, setLikes] = createSignal<Track[]>([]);
export const [likesLoading, setLikesLoading] = createSignal(false);
let likesRun = 0;

export async function loadLikes(userId: number) {
  const run = ++likesRun;
  setLikesLoading(true);
  try {
    let page = await api.get<Page<{ track?: Track }>>(`/users/${userId}/track_likes`, {
      limit: 200,
      linked_partitioning: 1,
    });
    const all: Track[] = [];
    for (let guard = 0; guard < 50; guard++) {
      if (run !== likesRun) return;
      all.push(...page.collection.map((i) => i.track).filter((t): t is Track => !!t));
      setLikes(all.slice());
      if (!page.next_href) break;
      page = await api.get<Page<{ track?: Track }>>(page.next_href);
    }
  } catch (e) {
    notify(`Couldn't load your likes: ${e}`);
  } finally {
    if (run === likesRun) setLikesLoading(false);
  }
}

// ---- Local listening history (kept on this computer, newest first)
export const [history, setHistory] = createSignal<HistoryEntry[]>(load("wd.history", []));

export function recordPlay(t: Track) {
  const entries = [{ track: slim(t), playedAt: Date.now() }, ...history().filter((h) => h.track.id !== t.id)];
  setHistory(entries.slice(0, 1000));
  save("wd.history", history());
}

export function clearHistory() {
  setHistory([]);
  save("wd.history", []);
}

/** Signing out clears the shared browser storage, so put the app's own data back after. */
export async function signOut() {
  const keep: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k.startsWith("wd.") && k !== "wd.now") keep[k] = localStorage.getItem(k)!;
  }
  await api.signOut();
  localStorage.clear();
  for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, v);
  location.reload();
}

// ---- Toasts
export const [toast, setToast] = createSignal<string | null>(null);
let toastTimer: number | undefined;
export function notify(message: string) {
  setToast(message);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => setToast(null), 4000);
}

// Loaders for everything beyond Likes. All reads; nothing here changes your account.
import { createSignal } from "solid-js";
import { api } from "./api";
import { notify } from "./store";
import type { Card, Comment, FeedItem, LibraryItem, Page, Playlist, Selection, Track } from "./types";

/** Turns partial track entries (playlists only send ids for most) into full tracks, 50 per request. */
export async function hydrate(items: Partial<Track>[]): Promise<Track[]> {
  const full = new Map<number, Track>();
  const missing: number[] = [];
  for (const t of items) {
    if (t.id == null) continue;
    if (t.title) full.set(t.id, t as Track);
    else missing.push(t.id);
  }
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const res = await api.get<Track[] | Page<Track>>("/tracks", { ids: batch.join(",") });
    const list = Array.isArray(res) ? res : res.collection;
    for (const t of list) full.set(t.id, t);
  }
  return items.map((t) => (t.id != null ? full.get(t.id) : undefined)).filter((t): t is Track => !!t);
}

// ---- Feed

export type FeedTrack = { track: Track; repostedBy: string | null; key: string };
export const [feed, setFeed] = createSignal<FeedTrack[]>([]);
export const [feedLoading, setFeedLoading] = createSignal(false);
export const [feedHidden, setFeedHidden] = createSignal(0); // promoted (ad) items removed
let feedNext: string | null = null;
let feedDone = false;

export async function loadFeed(more = false) {
  if (feedLoading() || (more && feedDone)) return;
  setFeedLoading(true);
  try {
    const page = more && feedNext
      ? await api.get<Page<FeedItem>>(feedNext)
      : await api.get<Page<FeedItem>>("/stream", { limit: 50, linked_partitioning: 1 });
    const out: FeedTrack[] = [];
    let ads = 0;
    for (const item of page.collection) {
      if (item.type.includes("promoted")) { ads++; continue; } // SoundCloud's paid placements
      if (!item.track) continue;
      const reposted = item.type.endsWith("repost");
      out.push({
        track: item.track,
        repostedBy: reposted ? item.user?.username ?? null : null,
        key: `${item.type}:${item.track.id}:${item.created_at ?? ""}`,
      });
    }
    setFeedHidden((more ? feedHidden() : 0) + ads);
    const seen = new Set((more ? feed() : []).map((f) => f.key));
    setFeed([...(more ? feed() : []), ...out.filter((f) => !seen.has(f.key))]);
    feedNext = page.next_href ?? null;
    feedDone = !feedNext || page.collection.length === 0;
  } catch (e) {
    notify(`Couldn't load the feed: ${e}`);
  } finally {
    setFeedLoading(false);
  }
}

// ---- Playlists (yours and the ones you liked)

export const [playlists, setPlaylists] = createSignal<Playlist[]>([]);

export async function loadPlaylists() {
  try {
    const all: Playlist[] = [];
    let page = await api.get<Page<LibraryItem>>("/me/library/all", { limit: 100, linked_partitioning: 1 });
    for (let guard = 0; guard < 10; guard++) {
      all.push(...page.collection.map((i) => i.playlist).filter((p): p is Playlist => !!p));
      if (!page.next_href) break;
      page = await api.get<Page<LibraryItem>>(page.next_href);
    }
    const seen = new Set<number>();
    setPlaylists(all.filter((p) => !seen.has(p.id) && (seen.add(p.id), true)));
  } catch (e) {
    notify(`Couldn't load your playlists: ${e}`);
  }
}

const playlistCache = new Map<string, Track[]>();

/** Tracks of a playlist from the library (by id) or of a Discover card (already has track stubs). */
export async function playlistTracks(key: string, source: { id?: number | string; tracks?: Partial<Track>[] }) {
  const cached = playlistCache.get(key);
  if (cached) return cached;
  let stubs = source.tracks;
  if (!stubs?.length && typeof source.id === "number") {
    const full = await api.get<Playlist>(`/playlists/${source.id}`);
    stubs = full.tracks ?? [];
  }
  const tracks = await hydrate(stubs ?? []);
  playlistCache.set(key, tracks);
  return tracks;
}

// ---- Search

export const [searchQuery, setSearchQuery] = createSignal("");
export const [searchResults, setSearchResults] = createSignal<Track[]>([]);
export const [searchTotal, setSearchTotal] = createSignal<number | null>(null);
export const [searchLoading, setSearchLoading] = createSignal(false);
let searchNext: string | null = null;
let searchRun = 0;

export async function runSearch(q: string, more = false) {
  if (!q.trim()) return;
  const run = more ? searchRun : ++searchRun;
  if (more && (!searchNext || searchLoading())) return;
  setSearchLoading(true);
  if (!more) {
    setSearchQuery(q);
    setSearchResults([]);
    setSearchTotal(null);
  }
  try {
    const page = more
      ? await api.get<Page<Track> & { total_results?: number }>(searchNext!)
      : await api.get<Page<Track> & { total_results?: number }>("/search/tracks", { q, limit: 50, linked_partitioning: 1 });
    if (run !== searchRun) return;
    setSearchResults([...(more ? searchResults() : []), ...page.collection.filter((t) => t.kind === undefined || t.kind === "track")]);
    if (page.total_results != null) setSearchTotal(page.total_results);
    searchNext = page.next_href ?? null;
  } catch (e) {
    notify(`Search failed: ${e}`);
  } finally {
    if (run === searchRun) setSearchLoading(false);
  }
}

/** Quick search for the command palette: one small page, no state. */
export async function quickSearch(q: string): Promise<Track[]> {
  const page = await api.get<Page<Track>>("/search/tracks", { q, limit: 12 });
  return page.collection;
}

// ---- Discover

export const [discover, setDiscover] = createSignal<Selection[]>([]);
export const [discoverLoading, setDiscoverLoading] = createSignal(false);

export async function loadDiscover() {
  if (discover().length || discoverLoading()) return;
  setDiscoverLoading(true);
  try {
    const page = await api.get<Page<Selection>>("/mixed-selections", { limit: 20 });
    setDiscover(page.collection.filter((s) => s.items?.collection?.length));
  } catch (e) {
    notify(`Couldn't load Discover: ${e}`);
  } finally {
    setDiscoverLoading(false);
  }
}

export const cardTitle = (c: Card) => c.short_title || c.title || "Untitled";
export const cardArt = (c: Card) => c.calculated_artwork_url || c.artwork_url || null;
export const cardKey = (c: Card) => String(c.urn ?? c.id ?? cardTitle(c));

// ---- Comments for the playing track

export const [comments, setComments] = createSignal<Comment[]>([]);
export const [commentsFor, setCommentsFor] = createSignal<number | null>(null);
let commentsRun = 0;

export async function loadComments(trackId: number) {
  const run = ++commentsRun;
  setCommentsFor(trackId);
  setComments([]);
  try {
    const all: Comment[] = [];
    let page = await api.get<Page<Comment>>(`/tracks/${trackId}/comments`, {
      threaded: 0,
      filter_replies: 1,
      limit: 200,
      linked_partitioning: 1,
    });
    for (let guard = 0; guard < 5; guard++) {
      if (run !== commentsRun) return;
      all.push(...page.collection);
      if (!page.next_href) break;
      page = await api.get<Page<Comment>>(page.next_href);
    }
    if (run !== commentsRun) return;
    all.sort((a, b) => (a.timestamp ?? Infinity) - (b.timestamp ?? Infinity));
    setComments(all);
  } catch {
    if (run === commentsRun) setComments([]);
  }
}

/** Comments that ask for or give track IDs / timestamps: gold in DJ mixes. */
export const isIdComment = (c: Comment) => /\bids?\b|track ?list|\b\d{1,2}:\d{2}\b|what('?s| is) this/i.test(c.body);

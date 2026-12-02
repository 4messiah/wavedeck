import { createEffect, createSignal, For, on, onMount, Show } from "solid-js";
import {
  cardArt, cardKey, cardTitle, discover, discoverLoading, feed, feedHidden, feedLoading, loadDiscover, loadFeed,
  playlistTracks, runSearch, searchLoading, searchQuery, searchResults, searchTotal,
} from "../data";
import { playContext } from "../player";
import { openList, openPlaylist } from "../store";
import type { Track } from "../types";
import { art, load, save, shuffled } from "../util";
import { TrackList } from "./TrackList";
import { Header } from "./Views";

const playButtons = (name: () => string, tracks: () => Track[]) => (
  <>
    <button class="btn primary" disabled={!tracks().length} onClick={() => playContext(name(), tracks(), 0)}>Play</button>
    <button class="btn" disabled={!tracks().length} onClick={() => playContext(`${name()} (shuffled)`, shuffled(tracks()), 0)}>Shuffle</button>
  </>
);

// ---------------- Feed

export function FeedView() {
  const [hideReposts, setHideReposts] = createSignal(load("wd.hideReposts", false));
  const items = () => (hideReposts() ? feed().filter((f) => !f.repostedBy) : feed());
  const tracks = () => items().map((f) => f.track);

  onMount(() => {
    if (!feed().length) loadFeed();
  });

  const count = () => {
    if (!feed().length) return feedLoading() ? "Loading…" : "";
    const ads = feedHidden() ? ` · ${feedHidden()} promoted ${feedHidden() === 1 ? "track" : "tracks"} removed` : "";
    return `${tracks().length} tracks${ads}`;
  };

  return (
    <section class="view">
      <Header title="Feed" count={count()}>
        <label class="toggle">
          <input
            type="checkbox"
            checked={hideReposts()}
            onChange={(e) => (setHideReposts(e.currentTarget.checked), save("wd.hideReposts", e.currentTarget.checked))}
          />
          Hide reposts
        </label>
        <button class="btn" disabled={feedLoading()} onClick={() => loadFeed()}>Refresh</button>
        {playButtons(() => "Feed", tracks)}
      </Header>
      <TrackList
        tracks={tracks()}
        contextName="Feed"
        onEnd={() => loadFeed(true)}
        sub={(_t, i) => (
          <Show when={items()[i]?.repostedBy}>
            <span class="repost" title="Reposted">↻ {items()[i].repostedBy}</span>
          </Show>
        )}
        empty={<p class="empty">{feedLoading() ? "Loading your feed…" : "Nothing in your feed yet. Follow some artists on SoundCloud."}</p>}
      />
    </section>
  );
}

// ---------------- Playlist (library playlist or Discover card)

export function PlaylistView() {
  const [tracks, setTracks] = createSignal<Track[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  createEffect(
    on(
      () => openList()?.key,
      async (key) => {
        const list = openList();
        if (!key || !list) return;
        setTracks([]);
        setError(null);
        setLoading(true);
        try {
          const t = await playlistTracks(key, list.source);
          if (openList()?.key === key) setTracks(t);
        } catch (e) {
          if (openList()?.key === key) setError(String(e));
        } finally {
          if (openList()?.key === key) setLoading(false);
        }
      },
    ),
  );

  const name = () => openList()?.title ?? "Playlist";
  const count = () => {
    if (loading()) return "Loading…";
    const n = tracks().length;
    const sub = openList()?.subtitle;
    return `${sub ? sub + " · " : ""}${n} tracks`;
  };

  return (
    <section class="view">
      <Header title={name()} count={count()}>{playButtons(name, tracks)}</Header>
      <TrackList
        tracks={tracks()}
        contextName={name()}
        empty={<p class="empty">{loading() ? "Loading tracks…" : error() ? `Couldn't load this playlist: ${error()}` : "This playlist is empty."}</p>}
      />
    </section>
  );
}

// ---------------- Search (all of SoundCloud)

export function SearchView() {
  let input!: HTMLInputElement;
  const [draft, setDraft] = createSignal(searchQuery());
  onMount(() => input.focus());

  const count = () => {
    if (searchLoading() && !searchResults().length) return "Searching…";
    if (!searchQuery()) return "Search all of SoundCloud";
    const total = searchTotal();
    return `${searchResults().length}${total != null ? ` of ${total.toLocaleString()}` : ""} tracks for “${searchQuery()}”`;
  };

  return (
    <section class="view">
      <Header title="Search" count={count()}>
        <form
          class="search-form"
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(draft());
          }}
        >
          <input
            ref={input}
            class="search-input"
            type="search"
            placeholder="Artists, tracks, mixes…"
            value={draft()}
            onInput={(e) => setDraft(e.currentTarget.value)}
            spellcheck={false}
          />
        </form>
      </Header>
      <TrackList
        tracks={searchResults()}
        contextName={`Search: ${searchQuery()}`}
        onEnd={() => runSearch(searchQuery(), true)}
        empty={<p class="empty">{searchLoading() ? "Searching…" : searchQuery() ? "No tracks found." : "Type and press Enter."}</p>}
      />
    </section>
  );
}

// ---------------- Discover

export function DiscoverView() {
  onMount(loadDiscover);
  return (
    <section class="view">
      <Header title="Discover" count={discoverLoading() ? "Loading…" : "Mixes and stations SoundCloud picked for you"} />
      <div class="discover">
        <For each={discover()} fallback={<p class="empty">{discoverLoading() ? "Loading…" : "Nothing to show."}</p>}>
          {(row) => (
            <section class="shelf">
              <div class="shelf-head">
                <h2>{row.title}</h2>
                <Show when={row.description}><p class="muted small">{row.description}</p></Show>
              </div>
              <div class="shelf-row">
                <For each={row.items?.collection ?? []}>
                  {(card) => (
                    <button
                      class="card-tile"
                      onClick={() =>
                        openPlaylist({
                          key: `card:${cardKey(card)}`,
                          title: cardTitle(card),
                          subtitle: card.short_description ?? card.user?.username,
                          source: { id: card.id, tracks: card.tracks },
                        })
                      }
                    >
                      <Show when={art(cardArt(card), "t500x500")} fallback={<span class="tile-art placeholder" />}>
                        <img class="tile-art" src={art(cardArt(card), "t500x500")!} alt="" loading="lazy" decoding="async" />
                      </Show>
                      <span class="tile-title">{cardTitle(card)}</span>
                      <span class="tile-sub">{card.short_description ?? card.user?.username ?? ""}</span>
                    </button>
                  )}
                </For>
              </div>
            </section>
          )}
        </For>
      </div>
    </section>
  );
}

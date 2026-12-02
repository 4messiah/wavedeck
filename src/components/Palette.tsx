import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { quickSearch, runSearch } from "../data";
import { clearQueue, context, current, enqueue, enqueueNext, now, playContext, upNext } from "../player";
import { drawerOpen, history, likes, notify, setDrawerOpen, setPaletteOpen, setView, signOut } from "../store";
import type { Track } from "../types";
import { art, fmt, score } from "../util";

type Action = { label: string; hint?: string; run: () => void };

const actions = (): Action[] => [
  { label: "Go to Feed", hint: "G F", run: () => setView("feed") },
  { label: "Go to Discover", hint: "G D", run: () => setView("discover") },
  { label: "Go to Search", hint: "G S", run: () => setView("search") },
  { label: "Go to Likes", hint: "G L", run: () => setView("likes") },
  { label: "Go to History", hint: "G H", run: () => setView("history") },
  { label: "Show the log", run: () => setView("log") },
  { label: drawerOpen() ? "Hide the side panel" : "Show the side panel", run: () => setDrawerOpen(!drawerOpen()) },
  {
    label: "Copy link at current time",
    run: () => {
      const t = current();
      if (!t) return notify("Nothing playing");
      navigator.clipboard.writeText(`${t.permalink_url}#t=${fmt(now())}`).then(() => notify("Link copied"));
    },
  },
  { label: "Clear the queue", run: clearQueue },
  { label: "Sign out", run: () => void signOut() },
];

/** Ctrl+K: search everything already loaded, or type ">" for commands. */
export function Palette() {
  let input!: HTMLInputElement;
  let list!: HTMLDivElement;
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);

  const commandMode = () => query().startsWith(">");

  const corpus = createMemo(() => {
    const seen = new Set<number>();
    const out: Track[] = [];
    const add = (t: Track) => !seen.has(t.id) && (seen.add(t.id), out.push(t));
    likes().forEach(add);
    history().forEach((h) => add(h.track));
    upNext().forEach(add);
    context()?.tracks.forEach(add);
    return out;
  });

  const localResults = createMemo(() => {
    if (commandMode()) return [];
    const words = query().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return history().slice(0, 12).map((h) => h.track);
    return corpus()
      .map((t) => ({ t, s: score(t, words) }))
      .filter((r) => r.s >= 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 40)
      .map((r) => r.t);
  });

  // SoundCloud-wide results, fetched 300 ms after typing stops.
  const [remote, setRemote] = createSignal<Track[]>([]);
  const [remoteFor, setRemoteFor] = createSignal("");
  let timer: number | undefined;
  createEffect(() => {
    const q = query().trim();
    clearTimeout(timer);
    if (commandMode() || q.length < 2) {
      setRemote([]);
      setRemoteFor("");
      return;
    }
    timer = window.setTimeout(async () => {
      try {
        const r = await quickSearch(q);
        if (query().trim() === q) {
          setRemote(r);
          setRemoteFor(q);
        }
      } catch {
        /* the local results still work */
      }
    }, 300);
  });
  onCleanup(() => clearTimeout(timer));

  const remoteResults = createMemo(() => {
    const local = new Set(localResults().map((t) => t.id));
    return remoteFor() === query().trim() ? remote().filter((t) => !local.has(t.id)) : [];
  });
  const trackResults = createMemo(() => [...localResults(), ...remoteResults()]);

  const actionResults = createMemo(() => {
    if (!commandMode()) return [];
    const q = query().slice(1).trim().toLowerCase();
    return actions().filter((a) => a.label.toLowerCase().includes(q));
  });

  const count = () => (commandMode() ? actionResults().length : trackResults().length);
  const close = () => setPaletteOpen(false);

  function choose(i: number, shift = false) {
    if (commandMode()) {
      const a = actionResults()[i];
      if (!a) return;
      close();
      a.run();
      return;
    }
    const tracks = trackResults();
    const t = tracks[i];
    if (!t) return;
    close();
    if (shift) enqueue(t);
    else playContext("Search results", tracks, i);
  }

  function move(d: number) {
    const n = count();
    if (!n) return;
    const k = (active() + d + n) % n;
    setActive(k);
    list.querySelector<HTMLElement>(`[data-i="${k}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Enter" && e.ctrlKey && !commandMode() && query().trim()) {
      close();
      runSearch(query().trim());
      setView("search");
    } else if (e.key === "Enter") choose(active(), e.shiftKey);
    else if (e.key === "Escape") close();
    else if (e.key === "Tab" && !commandMode()) {
      const t = trackResults()[active()];
      if (t) enqueueNext(t);
    } else return;
    e.preventDefault();
  }

  onMount(() => input.focus());

  return (
    <div class="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div class="palette" role="dialog" aria-label="Search and commands">
        <input
          ref={input}
          class="palette-input"
          placeholder="Search your library and SoundCloud…  (type > for commands)"
          value={query()}
          onInput={(e) => (setQuery(e.currentTarget.value), setActive(0))}
          onKeyDown={onKey}
          spellcheck={false}
        />
        <div class="palette-list" ref={list}>
          <Show when={!commandMode()}>
            <Show when={!query()}>
              <div class="palette-label">Recently played</div>
            </Show>
            <For each={trackResults()} fallback={<div class="palette-empty">{query() ? "Searching…" : "Nothing played yet."}</div>}>
              {(t, i) => (
                <>
                <Show when={i() === 0 && localResults().length && query()}>
                  <div class="palette-label">Your library</div>
                </Show>
                <Show when={i() === localResults().length && remoteResults().length}>
                  <div class="palette-label">On SoundCloud <span class="muted">· Ctrl+Enter for all results</span></div>
                </Show>
                <div
                  classList={{ "palette-item": true, on: active() === i() }}
                  data-i={i()}
                  onMouseMove={() => setActive(i())}
                  onClick={(e) => choose(i(), e.shiftKey)}
                >
                  <Show when={art(t.artwork_url)} fallback={<span class="art placeholder sm" />}>
                    <img class="art sm" src={art(t.artwork_url)!} alt="" />
                  </Show>
                  <div class="row-meta">
                    <div class="title">{t.title}</div>
                    <div class="sub">{t.user?.username}</div>
                  </div>
                  <span class="time">{fmt(t.duration / 1000)}</span>
                </div>
                </>
              )}
            </For>
          </Show>
          <Show when={commandMode()}>
            <For each={actionResults()} fallback={<div class="palette-empty">No matching command.</div>}>
              {(a, i) => (
                <div
                  classList={{ "palette-item": true, action: true, on: active() === i() }}
                  data-i={i()}
                  onMouseMove={() => setActive(i())}
                  onClick={() => choose(i())}
                >
                  <span>{a.label}</span>
                  <Show when={a.hint}><kbd>{a.hint}</kbd></Show>
                </div>
              )}
            </For>
          </Show>
        </div>
        <div class="palette-foot">
          <span><kbd>Enter</kbd> play</span>
          <span><kbd>Shift</kbd>+<kbd>Enter</kbd> queue</span>
          <span><kbd>Tab</kbd> play next</span>
          <span><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}

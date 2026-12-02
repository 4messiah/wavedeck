import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { api } from "../api";
import { playContext } from "../player";
import { clearHistory, history, likes, likesLoading, setPaletteOpen } from "../store";
import { shuffled } from "../util";
import { TrackList } from "./TrackList";

export function Header(props: { title: string; count?: string; children?: any }) {
  return (
    <header class="view-head">
      <div>
        <h1>{props.title}</h1>
        <Show when={props.count}><div class="muted small">{props.count}</div></Show>
      </div>
      <div class="view-actions">
        {props.children}
        <button class="search-btn" onClick={() => setPaletteOpen(true)}>
          Search <kbd>Ctrl K</kbd>
        </button>
      </div>
    </header>
  );
}

const totalTime = (ms: number) => {
  const h = Math.floor(ms / 3_600_000);
  return h ? `${h} h ${Math.round((ms % 3_600_000) / 60_000)} min` : `${Math.round(ms / 60_000)} min`;
};

export function LikesView() {
  const count = () => {
    const n = likes().length;
    if (!n) return likesLoading() ? "Loading…" : "";
    return `${n} tracks · ${totalTime(likes().reduce((a, t) => a + t.duration, 0))}${likesLoading() ? " · loading more…" : ""}`;
  };
  return (
    <section class="view">
      <Header title="Likes" count={count()}>
        <button class="btn primary" disabled={!likes().length} onClick={() => playContext("Likes", likes(), 0)}>Play</button>
        <button class="btn" disabled={!likes().length} onClick={() => playContext("Likes (shuffled)", shuffled(likes()), 0)}>Shuffle</button>
      </Header>
      <TrackList
        tracks={likes()}
        contextName="Likes"
        empty={<p class="empty">{likesLoading() ? "Loading your likes…" : "No liked tracks yet."}</p>}
      />
    </section>
  );
}

const ago = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};

export function HistoryView() {
  const tracks = () => history().map((h) => h.track);
  return (
    <section class="view">
      <Header title="History" count={history().length ? `${history().length} tracks, kept on this computer` : ""}>
        <button class="btn" disabled={!history().length} onClick={clearHistory}>Clear</button>
      </Header>
      <TrackList
        tracks={tracks()}
        contextName="History"
        sub={(_t, i) => <span class="muted">· {ago(history()[i]?.playedAt ?? Date.now())}</span>}
        empty={<p class="empty">Tracks you play show up here. Unlike SoundCloud's own history, this isn't capped.</p>}
      />
    </section>
  );
}

export function LogView() {
  const [lines, setLines] = createSignal<string[]>([]);
  let box!: HTMLPreElement;
  onMount(() => {
    const tick = async () => {
      const next = await api.logs().catch(() => lines());
      if (next.length !== lines().length) {
        const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 8;
        setLines(next);
        if (atBottom) box.scrollTop = box.scrollHeight;
      }
    };
    tick();
    const id = setInterval(tick, 1500);
    onCleanup(() => clearInterval(id));
  });
  return (
    <section class="view">
      <Header title="Log" count="What the app asked SoundCloud for. Never includes your session or stream addresses." />
      <pre class="log" ref={box}>
        <For each={lines()}>{(l) => <div>{l}</div>}</For>
      </pre>
    </section>
  );
}

export function SignedOut(props: { busy: boolean; error: string | null; onSignIn: () => void }) {
  return (
    <div class="signed-out">
      <div class="card">
        <span class="logo big" aria-hidden="true" />
        <h1>Wavedeck</h1>
        <p class="muted">
          Sign in on SoundCloud's own page. Wavedeck never sees your password. Use email and password: Google sign-in is
          often blocked inside apps.
        </p>
        <Show when={props.error}><p class="error small">{props.error}</p></Show>
        <button class="btn primary big" disabled={props.busy} onClick={props.onSignIn}>
          {props.busy ? "Waiting for sign-in…" : "Sign in with SoundCloud"}
        </button>
      </div>
    </div>
  );
}

import { createEffect, createSignal, Match, onCleanup, onMount, Show, Switch } from "solid-js";
import { api, inApp, on } from "./api";
import { Drawer } from "./components/Drawer";
import { Palette } from "./components/Palette";
import { PlayerBar } from "./components/PlayerBar";
import { Sidebar } from "./components/Sidebar";
import { HistoryView, LikesView, LogView, SignedOut } from "./components/Views";
import { DiscoverView, FeedView, PlaylistView, SearchView } from "./components/Browse";
import { loadPlaylists } from "./data";
import { accent, next, prev, seekBy, seekFraction, toggle, toggleMute } from "./player";
import {
  drawerOpen, likes, loadLikes, openList, paletteOpen, session, setPaletteOpen, setSession, setView, toast, view,
} from "./store";
import { save } from "./util";

export default function App() {
  const [checking, setChecking] = createSignal(true);
  const [waitingForLogin, setWaitingForLogin] = createSignal(false);
  let probed = false;

  async function start() {
    setChecking(true);
    try {
      const s = await api.session();
      setSession(s);
      if (s.signed_in && s.user_id != null) {
        setWaitingForLogin(false);
        loadPlaylists();
        await loadLikes(s.user_id);
        // Developer-only endpoint check; installed copies don't spend requests on it.
        if (!probed && inApp && import.meta.env.DEV) {
          probed = true;
          api.probe(s.user_id, likes()[0]?.id ?? null);
        }
      }
    } finally {
      setChecking(false);
    }
  }

  async function signIn() {
    setWaitingForLogin(true);
    await api.openLogin();
  }

  createEffect(() => save("wd.view", view()));
  createEffect(() => save("wd.drawer", drawerOpen()));
  // Library playlists can be reopened next time; Discover cards can't (their contents rotate).
  createEffect(() => {
    const l = openList();
    save("wd.openlist", l && typeof l.source.id === "number" && l.key.startsWith("pl:") ? { ...l, source: { id: l.source.id } } : null);
  });

  onMount(() => {
    const unlisten = [
      on("login-complete", () => start()),
      on("login-cancelled", () => setWaitingForLogin(false)),
    ];
    let chord: string | null = null;
    let chordTimer: number | undefined;

    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(!paletteOpen());
        return;
      }
      if (paletteOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target;
      if (el instanceof Element && el.closest("input, textarea, [contenteditable]")) return;

      if (chord === "g") {
        chord = null;
        const to = ({ l: "likes", h: "history", f: "feed", d: "discover", s: "search" } as const)[
          e.key.toLowerCase() as "l" | "h" | "f" | "d" | "s"
        ];
        if (to) {
          setView(to);
          e.preventDefault();
          return;
        }
      }
      switch (e.key) {
        case " ": toggle(); break;
        case "ArrowLeft": seekBy(e.shiftKey ? -30 : -5); break;
        case "ArrowRight": seekBy(e.shiftKey ? 30 : 5); break;
        case "[": prev(); break;
        case "]": next(); break;
        case "m": case "M": toggleMute(); break;
        case "/": setPaletteOpen(true); break;
        case "g": case "G":
          chord = "g";
          clearTimeout(chordTimer);
          chordTimer = window.setTimeout(() => (chord = null), 1000);
          break;
        default:
          if (/^[0-9]$/.test(e.key)) seekFraction(Number(e.key) / 10);
          else return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    onCleanup(() => {
      window.removeEventListener("keydown", onKey);
      unlisten.forEach((u) => u.then((f) => f()));
    });
    start();
  });

  return (
    <Show
      when={session()?.signed_in}
      fallback={
        <Show when={!checking() || waitingForLogin()} fallback={<div class="splash"><span class="logo big" /></div>}>
          <SignedOut busy={waitingForLogin()} error={session()?.error ?? null} onSignIn={signIn} />
        </Show>
      }
    >
      <div
        classList={{ app: true, "with-drawer": drawerOpen() }}
        style={{ "--glow": accent() ?? "transparent" }}
      >
        <Sidebar />
        <main class="main">
          <Switch>
            <Match when={view() === "feed"}><FeedView /></Match>
            <Match when={view() === "discover"}><DiscoverView /></Match>
            <Match when={view() === "search"}><SearchView /></Match>
            <Match when={view() === "playlist"}><PlaylistView /></Match>
            <Match when={view() === "likes"}><LikesView /></Match>
            <Match when={view() === "history"}><HistoryView /></Match>
            <Match when={view() === "log"}><LogView /></Match>
          </Switch>
        </main>
        <Show when={drawerOpen()}><Drawer /></Show>
        <PlayerBar />
        <Show when={paletteOpen()}><Palette /></Show>
        <Show when={toast()}><div class="toast" role="status">{toast()}</div></Show>
      </div>
    </Show>
  );
}

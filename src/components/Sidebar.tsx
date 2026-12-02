import { For, Show } from "solid-js";
import { playlists } from "../data";
import { history, likes, likesLoading, openList, openPlaylist, session, setView, signOut, view, type View } from "../store";

function NavItem(props: { to: View; label: string; count?: number; hint?: string }) {
  return (
    <button classList={{ nav: true, on: view() === props.to }} onClick={() => setView(props.to)} title={props.hint}>
      <span>{props.label}</span>
      <Show when={props.count != null}>
        <span class="count">{props.count}</span>
      </Show>
    </button>
  );
}

export function Sidebar() {
  return (
    <nav class="sidebar">
      <div class="brand">
        <span class="logo" aria-hidden="true" />
        Wavedeck
      </div>

      <div class="nav-group">
        <NavItem to="feed" label="Feed" hint="G F" />
        <NavItem to="discover" label="Discover" hint="G D" />
        <NavItem to="search" label="Search" hint="G S" />
      </div>

      <div class="nav-group">
        <div class="nav-label">Library</div>
        <NavItem to="likes" label="Likes" count={likesLoading() ? undefined : likes().length} hint="G L" />
        <NavItem to="history" label="History" count={history().length} hint="G H" />
      </div>

      <div class="nav-group playlists">
        <div class="nav-label">Playlists</div>
        <For each={playlists()} fallback={<div class="nav dim">None yet</div>}>
          {(p) => (
            <button
              classList={{ nav: true, on: view() === "playlist" && openList()?.key === `pl:${p.id}` }}
              title={`${p.title}${p.user ? ` · ${p.user.username}` : ""}`}
              onClick={() =>
                openPlaylist({
                  key: `pl:${p.id}`,
                  title: p.title,
                  subtitle: p.user?.username,
                  source: { id: p.id },
                })
              }
            >
              <span class="nav-text">{p.title}</span>
              <Show when={p.track_count != null}><span class="count">{p.track_count}</span></Show>
            </button>
          )}
        </For>
      </div>

      <div class="sidebar-foot">
        <NavItem to="log" label="Log" />
        <Show when={session()?.signed_in}>
          <div class="account">
            <span class="account-name">{session()!.username}</span>
            <button class="link-btn" onClick={() => void signOut()}>Sign out</button>
          </div>
        </Show>
      </div>
    </nav>
  );
}

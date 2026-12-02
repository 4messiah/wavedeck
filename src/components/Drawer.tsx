import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { comments, commentsFor, isIdComment } from "../data";
import { clearQueue, context, current, jumpInContext, now, position, removeQueued, seek, upNext } from "../player";
import { drawerTab, liveComments, notify, setDrawerTab, setLiveComments } from "../store";
import { art, compact, fmt } from "../util";

/** Timed comments, in track order. Text only: comment bodies are never rendered as HTML. */
function CommentsPanel() {
  const [onlyIds, setOnlyIds] = createSignal(false);
  const [follow, setFollow] = createSignal(true);
  let box!: HTMLDivElement;

  const list = createMemo(() => {
    if (commentsFor() !== current()?.id) return [];
    return onlyIds() ? comments().filter(isIdComment) : comments();
  });
  // Index of the last comment the playhead has passed.
  const activeIndex = createMemo(() => {
    const ms = position() * 1000;
    let k = -1;
    list().forEach((c, i) => {
      if (c.timestamp != null && c.timestamp <= ms) k = i;
    });
    return k;
  });

  createEffect(() => {
    const k = activeIndex();
    if (!follow() || k < 0 || !box) return;
    box.querySelector<HTMLElement>(`[data-k="${k}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });

  return (
    <div class="drawer-body comments" ref={box}>
      <div class="comment-tools">
        <div class="seg">
          <button classList={{ on: !onlyIds() }} onClick={() => setOnlyIds(false)}>All</button>
          <button classList={{ on: onlyIds() }} onClick={() => setOnlyIds(true)} title="Comments asking for or naming track IDs and timestamps">
            IDs &amp; times
          </button>
        </div>
        <label class="toggle small">
          <input type="checkbox" checked={follow()} onChange={(e) => setFollow(e.currentTarget.checked)} />
          Follow
        </label>
        <label class="toggle small" title="Show comments above the waveform while playing">
          <input type="checkbox" checked={liveComments()} onChange={(e) => setLiveComments(e.currentTarget.checked)} />
          Live
        </label>
      </div>
      <Show
        when={list().length}
        fallback={<p class="muted small">{!current() ? "Nothing playing." : onlyIds() ? "No ID or timestamp comments." : "No comments on this track."}</p>}
      >
        <For each={list()}>
          {(c, i) => (
            <div classList={{ comment: true, passed: i() <= activeIndex(), active: i() === activeIndex() }} data-k={i()}>
              <button
                class="comment-time"
                disabled={c.timestamp == null}
                onClick={() => c.timestamp != null && seek(c.timestamp / 1000)}
                title="Jump here"
              >
                {c.timestamp != null ? fmt(c.timestamp / 1000) : "—"}
              </button>
              <div class="comment-text">
                <span class="comment-user">{c.user?.username}</span>
                <span class="comment-body">{c.body}</span>
              </div>
            </div>
          )}
        </For>
      </Show>
    </div>
  );
}

function copy(text: string, label: string) {
  navigator.clipboard.writeText(text).then(
    () => notify(`${label} copied`),
    () => notify("Couldn't copy to the clipboard"),
  );
}

export function Drawer() {
  const upcoming = () => {
    const ctx = context();
    return ctx ? ctx.tracks.slice(ctx.index + 1, ctx.index + 51).map((t, k) => ({ t, index: ctx.index + 1 + k })) : [];
  };

  return (
    <aside class="drawer">
      <div class="tabs" role="tablist">
        <button role="tab" classList={{ tab: true, on: drawerTab() === "queue" }} onClick={() => setDrawerTab("queue")}>
          Queue
        </button>
        <button role="tab" classList={{ tab: true, on: drawerTab() === "comments" }} onClick={() => setDrawerTab("comments")}>
          Comments
          <Show when={commentsFor() === current()?.id && comments().length}>
            <span class="tab-count">{comments().length}</span>
          </Show>
        </button>
        <button role="tab" classList={{ tab: true, on: drawerTab() === "info" }} onClick={() => setDrawerTab("info")}>
          Info
        </button>
      </div>

      <Show when={drawerTab() === "queue"}>
        <div class="drawer-body">
          <Show when={current()}>
            <h3>Now playing</h3>
            <div class="mini-row current">
              <span class="mini-title">{current()!.title}</span>
              <span class="time">{fmt(current()!.duration / 1000)}</span>
            </div>
          </Show>

          <div class="section-head">
            <h3>Up next</h3>
            <Show when={upNext().length}>
              <button class="link-btn" onClick={clearQueue}>Clear</button>
            </Show>
          </div>
          <Show when={upNext().length} fallback={<p class="muted small">Press Q on a track to queue it here.</p>}>
            <For each={upNext()}>
              {(t, i) => (
                <div class="mini-row">
                  <span class="mini-title" title={t.title}>{t.title}</span>
                  <span class="time">{fmt(t.duration / 1000)}</span>
                  <button class="icon-btn tiny" onClick={() => removeQueued(i())} aria-label={`Remove ${t.title}`}>×</button>
                </div>
              )}
            </For>
          </Show>

          <Show when={context()}>
            <h3>Playing from {context()!.name}</h3>
            <For each={upcoming()}>
              {({ t, index }) => (
                <button class="mini-row as-button" onDblClick={() => jumpInContext(index)} title="Double-click to play">
                  <span class="mini-title">{t.title}</span>
                  <span class="time">{fmt(t.duration / 1000)}</span>
                </button>
              )}
            </For>
          </Show>
        </div>
      </Show>

      <Show when={drawerTab() === "comments"}>
        <CommentsPanel />
      </Show>

      <Show when={drawerTab() === "info"}>
        <div class="drawer-body">
          <Show when={current()} fallback={<p class="muted small">Nothing playing.</p>}>
            {(t) => (
              <>
                <Show when={art(t().artwork_url, "t500x500")}>
                  <img class="info-art" src={art(t().artwork_url, "t500x500")!} alt="" />
                </Show>
                <h2 class="info-title">{t().title}</h2>
                <div class="muted">{t().user?.username}</div>
                <div class="stats">
                  <Show when={t().playback_count != null}><span>▶ {compact(t().playback_count)}</span></Show>
                  <Show when={t().likes_count != null}><span>♥ {compact(t().likes_count)}</span></Show>
                  <Show when={t().comment_count != null}><span>💬 {compact(t().comment_count)}</span></Show>
                  <Show when={t().genre}><span>{t().genre}</span></Show>
                </div>
                <div class="info-actions">
                  <button class="btn small-btn" onClick={() => copy(t().permalink_url, "Link")}>Copy link</button>
                  <button
                    class="btn small-btn"
                    onClick={() => copy(`${t().permalink_url}#t=${fmt(now())}`, "Link at " + fmt(now()))}
                  >
                    Copy link at {fmt(position())}
                  </button>
                </div>
                {/* Descriptions are user-written: shown as plain text, never as HTML. */}
                <Show when={t().description}>
                  <p class="description">{t().description}</p>
                </Show>
              </>
            )}
          </Show>
        </div>
      </Show>
    </aside>
  );
}

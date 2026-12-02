import { createMemo, createSignal, For, onCleanup, Show, type JSX } from "solid-js";
import { current, enqueue, enqueueNext, playContext, playing } from "../player";
import type { Track } from "../types";
import { art, fmt, isPreview, isSet } from "../util";

const ROW = 56;
const OVERSCAN = 8;

/**
 * Virtualised track list: only the rows on screen (plus a few) exist in the page,
 * so a library of thousands of tracks scrolls as smoothly as ten.
 * Keys when focused: ↑/↓ select, Enter play, Q add to queue, Shift+Q play next.
 */
export function TrackList(props: {
  tracks: Track[];
  contextName: string;
  sub?: (t: Track, i: number) => JSX.Element;
  empty?: JSX.Element;
  /** Called when the list is scrolled near its end, to load more. */
  onEnd?: () => void;
}) {
  let scroller!: HTMLDivElement; // set by attach() once the list renders
  const [scrollTop, setScrollTop] = createSignal(0);
  const [height, setHeight] = createSignal(800);
  const [selected, setSelected] = createSignal(-1);

  const range = createMemo(() => {
    const start = Math.max(0, Math.floor(scrollTop() / ROW) - OVERSCAN);
    const end = Math.min(props.tracks.length, Math.ceil((scrollTop() + height()) / ROW) + OVERSCAN);
    return { start, end };
  });
  const rows = createMemo(() => props.tracks.slice(range().start, range().end));

  // The list element only exists once there are tracks, so watch it from its ref.
  const ro = new ResizeObserver(() => scroller && setHeight(scroller.clientHeight));
  onCleanup(() => ro.disconnect());
  const attach = (el: HTMLDivElement) => {
    scroller = el;
    ro.observe(el);
  };

  const play = (i: number) => playContext(props.contextName, props.tracks, i);

  function select(i: number) {
    const n = props.tracks.length;
    if (!n) return;
    const k = Math.max(0, Math.min(n - 1, i));
    setSelected(k);
    const top = k * ROW;
    if (top < scroller.scrollTop) scroller.scrollTop = top;
    else if (top + ROW > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top + ROW - scroller.clientHeight;
  }

  function onKey(e: KeyboardEvent) {
    const i = selected();
    const t = props.tracks[i];
    const page = Math.max(1, Math.floor(scroller.clientHeight / ROW) - 1);
    switch (e.key) {
      case "ArrowDown": select(i + 1); break;
      case "ArrowUp": select(i - 1); break;
      case "PageDown": select(i + page); break;
      case "PageUp": select(i - page); break;
      case "Home": select(0); break;
      case "End": select(props.tracks.length - 1); break;
      case "Enter": if (t) play(i); break;
      case "q": case "Q":
        if (!t) return;
        e.shiftKey ? enqueueNext(t) : enqueue(t);
        break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <Show when={props.tracks.length} fallback={props.empty}>
      <div
        class="tracklist"
        ref={attach}
        tabIndex={0}
        onScroll={() => {
          setScrollTop(scroller.scrollTop);
          if (props.onEnd && scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - ROW * 10) props.onEnd();
        }}
        onKeyDown={onKey}
        onFocus={() => selected() < 0 && setSelected(Math.floor(scroller.scrollTop / ROW))}
        role="listbox"
        aria-label={props.contextName}
      >
        <div class="tracklist-inner" style={{ height: `${props.tracks.length * ROW}px` }}>
          <For each={rows()}>
            {(t, k) => {
              const i = () => range().start + k();
              const isCurrent = () => current()?.id === t.id;
              return (
                <div
                  classList={{ row: true, selected: selected() === i(), current: isCurrent() }}
                  style={{ transform: `translateY(${i() * ROW}px)` }}
                  role="option"
                  aria-selected={selected() === i()}
                  onClick={() => setSelected(i())}
                  onDblClick={() => play(i())}
                >
                  <button class="row-art" onClick={(e) => (e.stopPropagation(), play(i()))} aria-label={`Play ${t.title}`}>
                    <Show when={art(t.artwork_url)} fallback={<span class="art placeholder" />}>
                      <img class="art" src={art(t.artwork_url)!} alt="" loading="lazy" decoding="async" />
                    </Show>
                    <span class="row-play" aria-hidden="true">
                      {isCurrent() && playing() ? <span class="eq"><i /><i /><i /></span> : "▶"}
                    </span>
                  </button>
                  <div class="row-meta">
                    <div class="title" title={t.title}>{t.title}</div>
                    <div class="sub">
                      <span class="artist">{t.user?.username}</span>
                      {props.sub?.(t, i())}
                    </div>
                  </div>
                  <div class="row-badges">
                    <Show when={isPreview(t)}><span class="badge warn" title="Go+ track: 30-second preview">PREVIEW</span></Show>
                    <Show when={isSet(t)}><span class="badge">SET</span></Show>
                  </div>
                  <div class="row-actions">
                    <button class="icon-btn" title="Play next (Shift+Q)" onClick={(e) => (e.stopPropagation(), enqueueNext(t))}>⤒</button>
                    <button class="icon-btn" title="Add to queue (Q)" onClick={(e) => (e.stopPropagation(), enqueue(t))}>＋</button>
                  </div>
                  <div class="dur">{fmt(t.duration / 1000)}</div>
                </div>
              );
            }}
          </For>
        </div>
      </div>
    </Show>
  );
}

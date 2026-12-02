import { createMemo, Show } from "solid-js";
import { comments, commentsFor } from "../data";
import {
  buffering, current, length, muted, next, now, playing, position, prev, seekFraction,
  stream, toggle, toggleMute, volume, setVolume, wave,
} from "../player";
import { drawerOpen, liveComments, setDrawerOpen, setDrawerTab } from "../store";
import { art, fmt, isPreview } from "../util";
import { WaveformView } from "../WaveformView";

export function PlayerBar() {
  const remaining = () => Math.max(0, length() - position());

  const timed = createMemo(() =>
    commentsFor() === current()?.id ? comments().filter((c) => c.timestamp != null) : [],
  );
  const marks = createMemo(() => {
    const len = length();
    return len > 0 ? timed().map((c) => c.timestamp! / 1000 / len) : [];
  });
  // The comment the playhead passed most recently, shown for about 4 seconds.
  const caption = createMemo(() => {
    if (!liveComments() || !playing()) return null;
    const ms = position() * 1000;
    let hit = null;
    for (const c of timed()) {
      if (c.timestamp! > ms) break;
      if (c.timestamp! > ms - 4000) hit = c;
    }
    return hit;
  });
  return (
    <footer class="dock">
      <div class="dock-now">
        <button
          class="dock-art"
          disabled={!current()}
          onClick={() => (setDrawerTab("info"), setDrawerOpen(true))}
          title="Track info"
        >
          <Show when={art(current()?.artwork_url)} fallback={<span class="art placeholder" />}>
            <img class="art" src={art(current()?.artwork_url)!} alt="" />
          </Show>
        </button>
        <div class="dock-meta">
          <div class="title" title={current()?.title}>{current()?.title ?? "Nothing playing"}</div>
          <div class="sub">
            <span class="artist">{current()?.user?.username ?? "Pick a track, or press Ctrl+K"}</span>
            <Show when={stream()?.snipped || (current() && isPreview(current()!))}>
              <span class="badge warn" title="Go+ track: only a 30-second preview plays">30s PREVIEW</span>
            </Show>
          </div>
        </div>
      </div>

      <div class="dock-center">
        <div class="transport">
          <button class="icon-btn" onClick={prev} disabled={!current()} title="Previous ([)" aria-label="Previous">⏮</button>
          <button
            classList={{ "play-btn": true, buffering: buffering() }}
            onClick={toggle}
            disabled={!current()}
            title="Play / pause (Space)"
            aria-label={playing() ? "Pause" : "Play"}
          >
            {playing() ? "❚❚" : "▶"}
          </button>
          <button class="icon-btn" onClick={next} disabled={!current()} title="Next (])" aria-label="Next">⏭</button>
        </div>
        <div class="scrub">
          <span class="time">{fmt(position())}</span>
          <div class="scrub-wave">
            <Show when={caption()}>
              {(c) => (
                <button
                  class="caption"
                  onClick={() => (setDrawerTab("comments"), setDrawerOpen(true))}
                  title="Open comments"
                >
                  <span class="caption-user">{c().user?.username}</span> {c().body}
                </button>
              )}
            </Show>
            <WaveformView
              wave={wave()}
              progress={() => (length() > 0 ? now() / length() : 0)}
              length={length}
              onSeek={seekFraction}
              marks={marks}
            />
          </div>
          <span class="time" title="Time left">-{fmt(remaining())}</span>
        </div>
      </div>

      <div class="dock-right">
        <button class="icon-btn" onClick={toggleMute} title="Mute (M)" aria-label="Mute">
          {muted() || volume() === 0 ? "🔇" : "🔊"}
        </button>
        <input
          class="volume"
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={muted() ? 0 : volume()}
          onInput={(e) => setVolume(e.currentTarget.valueAsNumber)}
          onWheel={(e) => (e.preventDefault(), setVolume(volume() + (e.deltaY < 0 ? 0.05 : -0.05)))}
          aria-label="Volume"
        />
        <button
          classList={{ "icon-btn": true, on: drawerOpen() }}
          onClick={() => setDrawerOpen(!drawerOpen())}
          title="Queue and info"
          aria-label="Toggle side panel"
        >
          ☰
        </button>
      </div>
    </footer>
  );
}

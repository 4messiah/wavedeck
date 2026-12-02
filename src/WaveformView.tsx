import { onCleanup, onMount } from "solid-js";
import type { Waveform } from "./types";
import { fmt } from "./util";

/**
 * Canvas waveform. Redraws only when the playhead, hover or size changes.
 * Click to seek; hovering shows a hairline and the exact time.
 */
export function WaveformView(props: {
  wave: Waveform | null;
  progress: () => number; // 0..1, read every frame
  length: () => number; // seconds
  onSeek: (fraction: number) => void;
  /** Comment positions as fractions 0..1, drawn as dots under the bars. */
  marks?: () => number[];
}) {
  let canvas!: HTMLCanvasElement;
  let tip!: HTMLDivElement;
  let raf = 0;
  let hoverX: number | null = null;
  let last = "";
  let played = "#ff5500";
  let rest = "#3a3a44";
  let hair = "rgba(255,255,255,0.7)";

  const draw = () => {
    raf = requestAnimationFrame(draw);
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const playedX = Math.min(1, Math.max(0, props.progress())) * w;
    const wave = props.wave;
    const marks = props.marks?.() ?? [];
    const key = `${w}x${h}@${dpr}|${Math.round(playedX * 2)}|${hoverX ?? -1}|${wave?.samples.length ?? 0}|${wave ? 1 : 0}|${marks.length}`;
    if (key === last) return;
    last = key;

    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const bar = 2;
    const step = 3;
    const n = Math.max(1, Math.floor(w / step));
    const samples = wave?.samples ?? [];
    const maxH = wave?.height || 140;

    // Comment dots along the bottom: busier moments (drops, ID requests) glow brighter.
    const dotsH = marks.length ? 6 : 0;
    if (dotsH) {
      const buckets = new Uint16Array(n);
      for (const f of marks) buckets[Math.min(n - 1, Math.max(0, Math.floor(f * n)))]++;
      for (let i = 0; i < n; i++) {
        if (!buckets[i]) continue;
        ctx.globalAlpha = Math.min(1, 0.35 + buckets[i] * 0.22);
        ctx.fillStyle = i * step < playedX ? played : "#c9c9d4";
        ctx.fillRect(i * step, h - 3, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    const barsH = h - dotsH;
    for (let i = 0; i < n; i++) {
      let v = 0.08;
      if (samples.length) {
        const s0 = Math.floor((i * samples.length) / n);
        const s1 = Math.max(s0 + 1, Math.floor(((i + 1) * samples.length) / n));
        let m = 0;
        for (let j = s0; j < s1; j++) m = Math.max(m, samples[j]);
        v = Math.max(0.05, m / maxH);
      }
      const bh = Math.max(2, v * barsH);
      const x = i * step;
      ctx.fillStyle = x < playedX ? played : rest;
      ctx.fillRect(x, (barsH - bh) / 2, bar, bh);
    }
    if (hoverX != null) {
      ctx.fillStyle = hair;
      ctx.fillRect(Math.round(hoverX), 0, 1, barsH);
    }
  };

  const onMove = (e: MouseEvent) => {
    hoverX = e.offsetX;
    const sec = (e.offsetX / canvas.clientWidth) * props.length();
    tip.textContent = fmt(sec);
    tip.style.left = `${e.offsetX}px`;
    tip.style.opacity = "1";
  };
  const onLeave = () => {
    hoverX = null;
    tip.style.opacity = "0";
  };

  onMount(() => {
    const css = getComputedStyle(document.documentElement);
    played = css.getPropertyValue("--accent").trim() || played;
    rest = css.getPropertyValue("--wave-rest").trim() || rest;
    raf = requestAnimationFrame(draw);
  });
  onCleanup(() => cancelAnimationFrame(raf));

  return (
    <div class="waveform-wrap">
      <canvas
        class="waveform"
        ref={canvas}
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        onClick={(e) => props.onSeek(e.offsetX / canvas.clientWidth)}
        aria-label="Seek"
      />
      <div class="wave-tip" ref={tip} />
    </div>
  );
}

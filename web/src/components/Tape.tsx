'use client';

import { useEffect, useRef } from 'react';

// A bill as the strip of paper it is. One row is one answer: the 32 bytes of the hash after it, a larger dot for a larger
// byte. The last row is the one the program on Solana keeps, when the two are the same.
type Rgb = [number, number, number];
const WHITE: Rgb = [226, 226, 231], GREEN: Rgb = [20, 241, 149], WARN: Rgb = [240, 160, 90], INK: Rgb = [14, 14, 16], PAPER: Rgb = [28, 28, 31];
const GAP = 11.2, COL = 19.4, HALF = 16.6 * COL, YAW = -0.46, FAR = 2300, ROWS = 268;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const v = clamp(x); return v * v * (3 - 2 * v); };
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (c: Rgb, o = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${o.toFixed(3)})`;

// It leaves the slot at the bottom, stands up, and rolls over backwards at the top.
const PATH: [number, number, number][] = [];
for (let s = 0, y = 0, z = 0, a = 0.1; s <= ROWS + 4; s++) {
  PATH.push([y, z, a]);
  a += s < 52 ? 0.0004 : 0.0004 + Math.min(0.052, (s - 52) * 0.0016);
  y += Math.cos(a) * GAP;
  z += Math.sin(a) * GAP;
}
const at = (x: number, y: number, z: number, yaw: number): [number, number, number] => {
  const c = Math.cos(yaw), s = Math.sin(yaw), z1 = z * c - x * s, k = FAR / (FAR + z1);
  return [(x * c + z * s) * k, -y * k, k];
};

export type TapeProps = {
  /** The hash after each answer, in hex. */
  rows: string[];
  /** The first row that is not what was paid for, or null. */
  wrong: number | null;
  /** Whether the last cashed row is the one on Solana, and which row that is. */
  proved: number | null;
};

export default function Tape({ rows, wrong, proved }: TapeProps) {
  const canvas = useRef<HTMLCanvasElement>(null), was = useRef<{ first: string; wrong: number | null }>({ first: '', wrong: null });
  useEffect(() => {
    const cv = canvas.current, g = cv?.getContext('2d');
    if (!cv || !g || !rows.length) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const skip = Math.max(0, rows.length - ROWS), seen = rows.slice(skip), n = seen.length;
    const bytes = seen.map((h) => (h.match(/../g) ?? []).map((x) => parseInt(x, 16) / 255));
    // A new bill comes out of the slot; the same one with a price changed, or put back, only changes from that row down.
    const print = was.current.first !== rows[0], turned = !print && was.current.wrong !== wrong, from = Math.max(0, (wrong ?? was.current.wrong ?? 0) - skip);
    was.current = { first: rows[0], wrong };
    const end = proved === null ? -1 : proved - skip, bad = (r: number) => wrong !== null && r >= wrong - skip;
    const took = print ? 1500 : 900, t0 = performance.now();
    let w = 0, h = 0, frame = 0;
    const draw = (t: number) => {
      g.clearRect(0, 0, w, h);
      const fit = Math.min(w / 800, h / 985), ox = w / 2 + 62 * fit, oy = h - 34 * fit;
      const shown = print ? 1 + (n - 1) * ease(t) ** 1.2 : n, last = Math.floor(shown + 1e-6) - 1, slide = print ? shown - 1 - last : 0;
      const front = turned ? from + (n - from) * ease(t) : n, green = print ? ease((t - 0.86) / 0.14) : 1;
      const strips = Array.from({ length: last + 1 }, (_, r) => {
        const s = last - r + slide, i = Math.min(PATH.length - 2, Math.floor(s)), f = s - i, [y0, z0, a] = PATH[i], [y1, z1] = PATH[i + 1];
        const y = y0 + (y1 - y0) * f, z = z0 + (z1 - z0) * f;
        return { r, y, z, a, depth: z * Math.cos(YAW), dy: (Math.cos(a) * GAP) / 2, dz: (Math.sin(a) * GAP) / 2 };
      }).sort((a, b) => b.depth - a.depth);
      // The row Solana keeps is drawn after the paper of the rows around it.
      const held = strips.findIndex((d) => d.r === end);
      if (held >= 0) strips.push({ ...strips[held], again: true } as (typeof strips)[number]);
      for (const d of strips) {
        const again = 'again' in d, face = Math.cos(d.a), back = face < 0, light = 0.5 + 0.5 * face, foot = d.r === last ? -5 : -1;
        if (!again) g.fillStyle = rgb(mix(INK, PAPER, back ? 0.1 : light));
        if (!again) g.beginPath();
        if (!again) [[-HALF, foot], [HALF, foot], [HALF, 1.06], [-HALF, 1.06]].forEach(([x, e], i) => { const [px, py] = at(x, d.y + d.dy * e, d.z + d.dz * e, YAW); if (i) g.lineTo(ox + px * fit, oy + py * fit); else g.moveTo(ox + px * fit, oy + py * fit); });
        if (!again) { g.closePath(); g.fill(); }
        // Until the change has come down to a row it still looks the way it did.
        const off = turned && d.r >= from && d.r >= front ? wrong === null : bad(d.r), edge = turned && d.r >= from && t < 1 ? Math.max(0, 1 - Math.abs(d.r - front) / 7) : 0;
        const key = d.r === end && !off && green > 0, ink = off ? WARN : key ? mix(WHITE, GREEN, green) : WHITE;
        const strong = Math.min(1, ((key ? 1 : off ? 0.68 : 0.5) + edge) * (back ? 0.34 : 0.35 + 0.65 * light));
        for (let b = 0; b < 32; b++) {
          const v = bytes[d.r][b], [x, y, k] = at((b - 15.5) * COL, d.y, d.z, YAW), r = Math.max(0.45, (key ? 1.1 + 0.9 * green + 3.6 * v : 1.1 + 3.6 * v) * k * fit * (key ? 1 + 0.4 * green : 1));
          g.fillStyle = rgb(ink, strong * (key ? 0.75 + 0.25 * v : 0.3 + 0.7 * v));
          g.beginPath();
          g.ellipse(ox + x * fit, oy + y * fit, r, r * (key ? 1 : Math.max(0.35, Math.abs(face))), 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    };
    const step = (now: number) => {
      const t = still ? 1 : clamp((now - t0) / took);
      draw(t);
      frame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    const size = () => {
      const box = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      w = box.width; h = box.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!frame) frame = requestAnimationFrame(step);
    };
    const watch = new ResizeObserver(size);
    watch.observe(cv);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [rows, wrong, proved]);
  return <canvas ref={canvas} aria-hidden="true" />;
}

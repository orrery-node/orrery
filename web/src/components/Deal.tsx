'use client';

import { useEffect, useRef } from 'react';
import { DOTS, QUESTION, STOPS } from '@/lib/onchain';

// The planet is what the program keeps on Solana, one dot a byte. The ring is a question, one dot a byte, going past.
const GOLD = Math.PI * (3 - Math.sqrt(5));
const R = 216, IN = 318, OUT = 616, TILT = 0.36, LEAN = -0.17;
const TAU = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const v = clamp(x); return v * v * (3 - 2 * v); };
type Rgb = [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const NIGHT: Rgb = [20, 20, 22], DIM: Rgb = [92, 92, 98], SHADE: Rgb = [6, 66, 42], LIT: Rgb = [20, 241, 149];
const SHADES = 10;

const planet = DOTS.map((kind, i) => {
  const y = (2 * (i + 0.5)) / DOTS.length - 1, r = Math.sqrt(1 - y * y), a = i * GOLD;
  return { kind, x: r * Math.cos(a), y, z: r * Math.sin(a) };
});
const ring = Array.from({ length: QUESTION }, (_, i) => ({
  r: Math.sqrt(IN ** 2 + ((i + 0.5) / QUESTION) * (OUT ** 2 - IN ** 2)),
  a: i * GOLD,
  late: (i * 0.61803) % 1,
}));

/** How lit each part of the planet is, and how much of the question is here, at a place in the scroll: 0 is the top of
 * the page, 1 the first stop, and so on. */
export function lightAt(p: number): { who: number; price: number; money: number; rest: number; question: number; near: number } {
  const at = (key: string) => STOPS.findIndex((s) => s.key === key) + 1;
  const top = 1 - ease(p / 0.55), whole = ease((p - at('all') + 0.6) / 0.5);
  const part = (key: string) => {
    const here = ease(1.45 - Math.abs(p - at(key)) * 2), gone = p > at(key) ? 0.42 * ease((p - at(key)) * 2) : 0;
    return Math.max(top, whole, here, gone);
  };
  const question = Math.max(top, ease((p - at('question') + 0.75) / 0.8));
  return { who: part('who'), price: part('price'), money: part('money'), rest: Math.max(top, whole), question, near: 1 - question };
}

/** The scroll-drawn picture of what goes on Solana and what does not. Its stops are the list items inside it. */
export default function Deal({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = root.current, cv = canvas.current, g = cv?.getContext('2d');
    if (!el || !cv || !g) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const items = [...el.querySelectorAll<HTMLElement>('[data-stop]')];
    let w = 0, h = 0, narrow = false, frame = 0, last = 0, spin = 0, shown = -1, seen = true;
    const size = () => {
      const box = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      w = box.width; h = box.height; narrow = w < 861;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const place = (): number => {
      const line = window.innerHeight * (narrow ? 0.74 : 0.5);
      const mids = items.map((i) => { const b = i.getBoundingClientRect(); return b.top + b.height / 2; });
      if (mids[0] >= line || window.scrollY < 4) return 0;
      for (let i = 1; i < mids.length; i++) if (mids[i] >= line) return i - (mids[i] - line) / (mids[i] - mids[i - 1]);
      return mids.length - 1;
    };
    const draw = () => {
      g.clearRect(0, 0, w, h);
      const lit = lightAt(shown), fit = narrow ? Math.min(w / 1130, h / 640) : Math.min(w / 1920, h / 1000), zoom = 1 + 0.42 * lit.near;
      const cx = narrow ? w / 2 : w * 0.668, cy = narrow ? h * 0.54 : h * (0.53 + 0.08 * (1 - ease(shown / 0.8)));
      const c = Math.cos(spin), s = Math.sin(spin), ct = Math.cos(TILT), st = Math.sin(TILT), cl = Math.cos(LEAN), sl = Math.sin(LEAN);
      const buckets = [0, 1].map(() => Array.from({ length: SHADES }, () => [] as number[]));
      if (lit.question > 0.001) for (const d of ring) {
        const a = ease(lit.question * 1.9 - d.late * 0.9);
        if (a < 0.02) continue;
        const turn = d.a + spin * 2.2 * (IN / d.r) ** 1.5 - (1 - a) * 1.5, far = (d.r + (1 - a) * (560 + 300 * d.late)) * zoom;
        const x = far * Math.cos(turn), z = far * Math.sin(turn), y1 = z * st, z1 = z * ct;
        const px = cx + (x * cl - y1 * sl) * fit, py = cy + (x * sl + y1 * cl) * fit;
        // On a wide screen the words are on the left; the question comes in past them, not through them.
        const clear = narrow || a > 0.98 ? 1 : ease((px - w * 0.36) / (w * 0.08));
        const near = clamp((z1 / OUT + 1) / 2), alpha = (0.2 + 0.72 * near) * a ** 3 * clear;
        if (alpha < 0.03) continue;
        buckets[z1 < 0 ? 0 : 1][Math.min(SHADES - 1, Math.floor(alpha * SHADES))].push(px, py, Math.max(narrow ? 0.62 : 0.7, (1.3 + 1.75 * near) * fit));
      }
      const paint = (side: number) => buckets[side].forEach((dots, i) => {
        g.fillStyle = `rgba(247,247,247,${((i + 0.5) / SHADES).toFixed(2)})`;
        g.beginPath();
        for (let k = 0; k < dots.length; k += 3) { g.moveTo(dots[k] + dots[k + 2], dots[k + 1]); g.arc(dots[k], dots[k + 1], dots[k + 2], 0, TAU); }
        g.fill();
      });
      paint(0);
      const dots = planet.map((d) => {
        const x = d.x * c - d.z * s, z = d.x * s + d.z * c, y1 = d.y * ct + z * st;
        return { kind: d.kind, x: x * cl - y1 * sl, y: x * sl + y1 * cl, z: z * ct - d.y * st };
      }).sort((a, b) => a.z - b.z);
      for (const d of dots) {
        const near = clamp((d.z + 1) / 2), light = Math.min(1, 0.16 + near * 1.02);
        const on = d.kind === 'who' ? lit.who : d.kind === 'price' ? lit.price : d.kind === 'money' ? lit.money : lit.rest;
        const [r1, g1, b1] = mix(mix(NIGHT, DIM, light), mix(SHADE, LIT, light), on);
        g.fillStyle = `rgba(${r1 | 0},${g1 | 0},${b1 | 0},${(0.35 + 0.65 * light).toFixed(2)})`;
        g.beginPath();
        g.arc(cx + d.x * R * zoom * fit, cy + d.y * R * zoom * fit, (2.2 + 5.9 * near) * zoom * fit, 0, TAU);
        g.fill();
      }
      paint(1);
    };
    const tick = (now: number) => {
      const step = Math.min(0.05, (now - last) / 1000 || 0.016), want = place();
      last = now;
      if (still.matches) { shown = want; draw(); frame = 0; return; }
      shown = shown < 0 ? want : shown + (want - shown) * (1 - Math.exp(-step * 7));
      spin += step * 0.2;
      draw();
      frame = seen ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    const resized = () => { size(); wake(); };
    size();
    wake();
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); });
    io.observe(el);
    window.addEventListener('resize', resized);
    window.addEventListener('scroll', wake, { passive: true });
    return () => { cancelAnimationFrame(frame); io.disconnect(); window.removeEventListener('resize', resized); window.removeEventListener('scroll', wake); };
  }, []);
  return (
    <section className="deal" ref={root}>
      <div className="deal__stage"><canvas ref={canvas} aria-hidden="true" /></div>
      {children}
    </section>
  );
}

'use client';

import { useEffect, useRef } from 'react';
import { BOX, EYES, FILE_NAME } from '@/lib/agents';
import { clamp, ease, eyesAt, lay } from '@/lib/eyes';
import { stopAt } from '@/lib/stops';

// One file, one dot a byte, seen through the eyes of whoever holds it at that point of the page: words, dots where words
// were, a box of 4,096 bytes, words again at the node, and dots.
const TAU = Math.PI * 2, GOLD = Math.PI * (3 - Math.sqrt(5));
const LINE = 1.34, SHADES = 12;

const ball = Array.from({ length: BOX }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / BOX, r = Math.sqrt(1 - y * y), a = i * GOLD;
  return { x: r * Math.cos(a), y, z: r * Math.sin(a), late: (i * 0.61803) % 1 };
});
// Neighbours on the page land all over the box: byte i of the file takes the i-th latest place.
const seats = ball.map((_, i) => i).sort((a, b) => ball[a].late - ball[b].late);

export default function Eyes({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), tag = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = root.current, cv = canvas.current, g = cv?.getContext('2d');
    if (!el || !cv || !g) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const items = [...el.querySelectorAll<HTMLElement>('[data-stop]')], mono = getComputedStyle(cv).fontFamily;
    let w = 0, h = 0, narrow = false, frame = 0, last = 0, spin = 0, shown = -1, seen = true, eye = -1;
    let page = lay(74), size = 14, x0 = 0, y0 = 0;
    const fit = () => {
      const box = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      w = box.width; h = box.height; narrow = w < 861;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      page = lay(narrow ? 46 : 74);
      const gutter = parseFloat(getComputedStyle(el).getPropertyValue('--eyes-gutter')) || 24;
      if (narrow) {
        size = Math.min(15, (w - gutter * 2) / 46 / 0.6);
        x0 = (w - 46 * size * 0.6) / 2;
        y0 = 64 + (h - 64) / 2 - page.key * size * LINE;
      } else {
        size = Math.min((w * 0.5 - gutter) / 74 / 0.6, (h - 64 - 68 - 40) / page.tall / LINE);
        x0 = w - gutter - 74 * size * 0.6;
        y0 = 64 + 68 + (h - 64 - 68 - 40 - page.tall * size * LINE) / 2;
      }
      el.style.setProperty('--eyes-x', `${Math.round(x0)}px`);
    };
    const draw = () => {
      g.clearRect(0, 0, w, h);
      const at = eyesAt(shown), cw = size * 0.6, rh = size * LINE, words = Math.max(at.you, at.node);
      if (words > 0.01) {
        g.font = `400 ${size}px ${mono}`; g.textBaseline = 'middle'; g.textAlign = 'left';
        for (const r of page.rows) {
          const y = y0 + (r.row + 0.5) * rh;
          if (y < -20 || y > h + 20) continue;
          const lit = at.node > at.you && r.key ? at.lit : 0;
          const o = at.node > at.you ? at.node * (r.key ? 1 : 0.86 - 0.5 * at.lit) : at.you * 0.92;
          g.fillStyle = `rgba(${Math.round(247 - 227 * lit)},${Math.round(247 - 6 * lit)},${Math.round(247 - 98 * lit)},${o.toFixed(3)})`;
          g.fillText(r.text, x0, y);
        }
      }
      const c = Math.cos(spin), s = Math.sin(spin), cx = narrow ? w / 2 : x0 + 37 * cw, cy = narrow ? 64 + (h - 64) / 2 : h * 0.53, R = narrow ? Math.min(w * 0.36, (h - 64) * 0.4) : Math.min(w * 0.19, h * 0.32);
      const green = Array.from({ length: SHADES }, () => [] as number[]), grey = Array.from({ length: SHADES }, () => [] as number[]);
      const rest = 0.62 * (1 - words);
      for (let i = 0; i < BOX; i++) {
        const b = ball[seats[i]], d = page.dots[i], shut = at.shut(b.late);
        if (!d && shut < 0.01) continue;
        if (d && shut < 0.01 && rest < 0.02) continue;
        const x3 = b.x * c + b.z * s, z = b.z * c - b.x * s, k = 1 + z * 0.14, sx = cx + x3 * R * k, sy = cy + b.y * R * k;
        const hx = d ? x0 + (d.col + 0.5) * cw : sx, hy = d ? y0 + (d.row + 0.5) * rh : sy;
        const x = hx + (sx - hx) * shut, y = hy + (sy - hy) * shut;
        if (y < -4 || y > h + 4) continue;
        const near = 0.16 + 0.84 * clamp((z + 1) / 2) ** 1.6, o = d ? rest * (d.blank ? 0.4 : 1) * (1 - shut) + near * shut : near * shut ** 3;
        if (o < 0.03) continue;
        const flat = Math.max(0.8, size * (d?.blank ? 0.07 : 0.115)), r = flat + (Math.max(0.8, R * (0.0052 + 0.0048 * near)) - flat) * shut;
        (shut > 0.12 ? green : grey)[Math.min(SHADES - 1, Math.floor(o * SHADES))].push(x, y, r);
      }
      for (const [set, rgb] of [[grey, '247,247,247'], [green, '20,241,149']] as const) set.forEach((dots, i) => {
        if (!dots.length) return;
        g.fillStyle = `rgba(${rgb},${((i + 0.5) / SHADES).toFixed(2)})`;
        g.beginPath();
        for (let k = 0; k < dots.length; k += 3) { g.moveTo(dots[k] + dots[k + 2], dots[k + 1]); g.arc(dots[k], dots[k + 1], dots[k + 2], 0, TAU); }
        g.fill();
      });
      const now = Math.round(shown);
      if (now !== eye && tag.current) { eye = now; tag.current.textContent = EYES[now].tag; }
    };
    const tick = (now: number) => {
      const step = Math.min(0.05, (now - last) / 1000 || 0.016), want = stopAt(items, window.innerHeight * (narrow ? 0.74 : 0.5));
      last = now;
      if (still.matches) { shown = Math.round(want); draw(); frame = 0; return; }
      shown = shown < 0 || Math.abs(want - shown) < 0.002 ? want : shown + (want - shown) * (1 - Math.exp(-step * 7));
      spin += step * 0.35;
      draw();
      // A page of dots or words does not move by itself; only the box turns.
      frame = seen && (shown !== want || (shown > 1.25 && shown < 2.75)) ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    const resized = () => { fit(); wake(); };
    fit();
    wake();
    document.fonts.ready.then(resized);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); });
    io.observe(el);
    window.addEventListener('resize', resized);
    window.addEventListener('scroll', wake, { passive: true });
    return () => { cancelAnimationFrame(frame); io.disconnect(); window.removeEventListener('resize', resized); window.removeEventListener('scroll', wake); };
  }, []);
  return (
    <section className="eyes" ref={root}>
      <div className="eyes__stage" aria-hidden="true">
        <canvas ref={canvas} />
        <p className="eyes__tag"><b className="num">{FILE_NAME}</b> <span ref={tag}>{EYES[0].tag}</span></p>
      </div>
      {children}
    </section>
  );
}

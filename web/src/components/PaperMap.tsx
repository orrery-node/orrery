'use client';

import { useEffect, useMemo, useRef } from 'react';

const GROUND = [255, 255, 255, 0.13] as const, LIT = [20, 241, 149, 1] as const, MS = 180;

/** Every paragraph of a folder as a square, a file's side by side and a gap after each file. The ones that go with the
 * question are lit. A folder of two thousand papers has tens of thousands of them, so they are drawn and not laid out. */
export default function PaperMap({ sizes, lit, label }: { /** How many paragraphs each file has. */ sizes: readonly number[]; /** Which of them go, file by file. */ lit: ReadonlyMap<number, readonly number[]>; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), glow = useRef<Float32Array>(new Float32Array(0));
  const starts = useMemo(() => { let n = 0; return sizes.map((s) => { const at = n; n += s; return at; }); }, [sizes]);
  const total = sizes.reduce((n, s) => n + s, 0);

  useEffect(() => {
    const c = canvas.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    if (glow.current.length !== total) glow.current = new Float32Array(total);
    const on = new Uint8Array(total), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const [doc, parts] of lit) for (const p of parts) on[starts[doc]! + p] = 1;
    let frame = 0, before = 0;
    const draw = (now: number) => {
      const w = c.clientWidth, slots = total + sizes.length, dpr = Math.min(3, devicePixelRatio || 1);
      // As large as fits in about two hundred pixels of height, and never a square nobody could see.
      const step = Math.max(4, Math.min(24, Math.floor(Math.sqrt((w * 200) / Math.max(1, slots))))), size = step - (step > 16 ? 4 : step > 8 ? 3 : step > 5 ? 2 : 1), across = Math.max(1, Math.floor(w / step)), h = Math.ceil(slots / across) * step;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.height = `${h}px`; }
      const by = still || !before ? 1 : (now - before) / MS;
      before = now;
      let moving = false;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      let slot = 0, i = 0;
      for (const n of sizes) {
        for (let k = 0; k < n; k++, i++, slot++) {
          const to = on[i]!, g = glow.current[i]!, v = to > g ? Math.min(to, g + by) : Math.max(to, g - by);
          if (v !== to) moving = true;
          glow.current[i] = v;
          const [r, gr, b, a] = GROUND.map((x, j) => x + (LIT[j]! - x) * v);
          ctx.fillStyle = `rgba(${r!.toFixed(0)},${gr!.toFixed(0)},${b!.toFixed(0)},${a!.toFixed(3)})`;
          ctx.fillRect((slot % across) * step, Math.floor(slot / across) * step, size, size);
        }
        slot++;
      }
      if (moving) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame((t) => { before = t - 16; draw(t); });
    const wide = new ResizeObserver(() => { cancelAnimationFrame(frame); before = 0; frame = requestAnimationFrame(draw); });
    wide.observe(c);
    return () => { cancelAnimationFrame(frame); wide.disconnect(); };
  }, [sizes, starts, total, lit]);

  return <canvas ref={canvas} className="fold__map" role="img" aria-label={label} />;
}

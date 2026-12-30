'use client';

// One line. It climbs through every release there has been, comes down past what runs today, and goes on to what is next.
// The page's scroll draws it, and scrolling back takes it away. Up to today it is green; past today it is not there yet.
import { useEffect, useRef, type ReactNode } from 'react';
import { reducedMotion } from '@/lib/bus';
import type { Mark } from '@/lib/road';

const HEAD_AT = 0.66, CLIMB_MS = 1500;

export default function Road({ marks, children }: { marks: Mark[]; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), ghost = useRef<SVGPathElement>(null), done = useRef<SVGPathElement>(null), ahead = useRef<SVGPathElement>(null), dots = useRef<SVGGElement>(null), head = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const host = root.current!, still = reducedMotion(), chart = host.querySelector<HTMLElement>('.road__climb')!;
    // The line's points by height, for the part the scroll draws: at this many pixels down, this much of it is drawn.
    let down: { y: number; len: number }[] = [], climbLen = 0, doneLen = 0, aheadLen = 0, started = 0, raf = 0, stops: { el: HTMLElement; y: number }[] = [];

    const build = () => {
      const box = host.getBoundingClientRect(), W = host.clientWidth, H = host.clientHeight, narrow = W < 860;
      const c = chart.getBoundingClientRect(), l = c.left - box.left, t = c.top - box.top, r = l + c.width, b = t + c.height;
      const last = marks[marks.length - 1], x = (m: Mark) => l + 4 + (m.day / last.day) * (c.width - (narrow ? 20 : 60)), y = (m: Mark) => b - 6 - ((m.n - 1) / (last.n - 1)) * (c.height - 24);
      const f = (n: number) => n.toFixed(1), up = marks.map((m, i) => (i ? `H${f(x(m))} V${f(y(m))}` : `M${f(x(m))} ${f(y(m))}`)).join(' ');
      stops = [...host.querySelectorAll<HTMLElement>('.road__stop')].map((el) => { const i = el.querySelector('i')!.getBoundingClientRect(); return { el, y: i.top + i.height / 2 - box.top }; });
      const at = stops.map(({ el, y: cy }) => { const i = el.querySelector('i')!.getBoundingClientRect(), whole = el.getBoundingClientRect(), above = el.previousElementSibling?.tagName === 'H2' ? el.previousElementSibling.getBoundingClientRect().top - box.top - 12 : cy; return { x: i.left + i.width / 2 - box.left, y: cy, foot: whole.bottom - box.top, above, live: el.dataset.live === '1' }; });
      // From one stop to the next: straight down beside its words, then across in the space under them, and down past a heading.
      const to = (from: { x: number; y: number; foot: number }, next: { x: number; y: number; above: number }) => {
        if (Math.abs(from.x - next.x) < 1) return ` V${f(next.y)}`;
        const start = Math.min(from.foot, next.above - 40), g = (next.above - start) * 0.62;
        return ` V${f(start)} C${f(from.x)} ${f(start + g)} ${f(next.x)} ${f(next.above - g)} ${f(next.x)} ${f(next.above)} V${f(next.y)}`;
      };
      const top = { x: x(last), y: y(last) }, side = Math.min(W - 6, r - 2), first = at[0], bend = Math.min(28, side - top.x);
      const over = `H${f(side - bend)} Q${f(side)} ${f(top.y)} ${f(side)} ${f(top.y + bend)}`;
      const lives = at.filter((s) => s.live), rest = at.filter((s) => !s.live), turn = lives[lives.length - 1] ?? first;
      let d = `${up} ${over}${to({ x: side, y: top.y + bend, foot: b }, first)}`;
      for (let i = 1; i < lives.length; i++) d += to(lives[i - 1], lives[i]);
      let e = `M${f(turn.x)} ${f(turn.y)}`;
      rest.forEach((s, i) => { e += to(i ? rest[i - 1] : turn, s); });

      svg.current!.setAttribute('viewBox', `0 0 ${W} ${H}`);
      ghost.current!.setAttribute('d', `${d} ${e}`);
      done.current!.setAttribute('d', up);
      climbLen = done.current!.getTotalLength();
      done.current!.setAttribute('d', d);
      ahead.current!.setAttribute('d', e);
      doneLen = done.current!.getTotalLength(); aheadLen = ahead.current!.getTotalLength();
      done.current!.style.strokeDasharray = `${doneLen} ${doneLen}`;
      ahead.current!.style.strokeDasharray = `${aheadLen} ${aheadLen}`;
      down = [];
      let low = -Infinity;
      for (let i = 0; i <= 480; i++) {
        const len = climbLen + ((doneLen + aheadLen - climbLen) * i) / 480, p = len <= doneLen ? done.current!.getPointAtLength(len) : ahead.current!.getPointAtLength(len - doneLen);
        low = Math.max(low, p.y);
        down.push({ y: low, len });
      }
      dots.current!.replaceChildren(...marks.map((m) => {
        const o = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        o.setAttribute('cx', f(x(m))); o.setAttribute('cy', f(y(m))); o.setAttribute('r', /\.0\.0$/.test(m.version) ? '4.5' : '2.4');
        return o;
      }));
      draw();
    };

    const draw = () => {
      raf = 0;
      if (!down.length) return;
      const box = host.getBoundingClientRect(), climbed = still ? 1 : started ? Math.min(1, (performance.now() - started) / CLIMB_MS) : 0, ease = 1 - (1 - climbed) ** 3;
      let len = climbLen * ease;
      if (climbed === 1) {
        const y = still ? Infinity : innerHeight * HEAD_AT - box.top;
        let lo = 0, hi = down.length - 1;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (down[mid].y <= y) lo = mid; else hi = mid - 1; }
        const a = down[lo], z = down[Math.min(lo + 1, down.length - 1)], part = z.y > a.y ? Math.min(1, Math.max(0, (y - a.y) / (z.y - a.y))) : 0;
        len = Math.max(climbLen, a.len + (z.len - a.len) * part);
        // The end of the page is the end of the line, also on a tall screen.
        if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) len = doneLen + aheadLen;
      } else raf = requestAnimationFrame(draw);
      done.current!.style.strokeDashoffset = String(Math.max(0, doneLen - len));
      ahead.current!.style.strokeDashoffset = String(Math.max(0, aheadLen - Math.max(0, len - doneLen)));
      const p = len <= doneLen ? done.current!.getPointAtLength(len) : ahead.current!.getPointAtLength(len - doneLen);
      head.current!.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
      head.current!.classList.toggle('is-ahead', len > doneLen);
      const on = Math.round(climbed * ease * marks.length);
      [...dots.current!.children].forEach((o, i) => o.classList.toggle('is-on', i < on));
      for (const s of stops) s.el.classList.toggle('is-reached', climbed === 1 && p.y >= s.y - 1);
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(draw); };

    host.classList.add('is-on');
    build();
    started = performance.now();
    queue();
    const ro = new ResizeObserver(build);
    ro.observe(host);
    document.fonts?.ready.then(build);
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    return () => { ro.disconnect(); removeEventListener('scroll', queue); removeEventListener('resize', queue); if (raf) cancelAnimationFrame(raf); };
  }, [marks]);

  return (
    <div className="road" ref={root}>
      <svg ref={svg} className="road__svg" aria-hidden="true">
        <path ref={ghost} className="road__ghost" />
        <path ref={ahead} className="road__ahead" />
        <path ref={done} className="road__done" />
        <g ref={dots} className="road__dots" />
      </svg>
      <span ref={head} className="road__head" aria-hidden="true" />
      {children}
    </div>
  );
}

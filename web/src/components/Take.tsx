'use client';

// A terminal that was recorded as it was used, played at the speed it had. The page comes with its last screen, so the
// answer is there to read before anything is fetched and where nothing should move. The recording is fetched when the
// section is about a screen away, starts from its beginning when it is in view, and stands still out of it.
import { memo, useEffect, useRef, useState } from 'react';
import { reducedMotion } from '@/lib/bus';
import { clock, colourOf, screenAt, screens, type Line, type Recorded, type Screen } from '@/lib/take';
import './take.css';

const Row = memo(function Row({ line, cursor }: { line: Line; cursor: number }) {
  let x = 0;
  const out = line.map((run, i) => {
    const [text, colour, bold, reverse] = run, at = x, name = colourOf(colour);
    x += text.length;
    const cls = [name && `take__${name}`, bold && 'take__bold', reverse && 'take__back'].filter(Boolean).join(' ') || undefined;
    if (cursor < at || cursor >= x) return <span key={i} className={cls}>{text}</span>;
    const c = cursor - at;
    return <span key={i} className={cls}>{text.slice(0, c)}<i className="take__cursor">{text[c]}</i>{text.slice(c + 1)}</span>;
  });
  return (
    <div className="take__row">
      {out}
      {cursor >= x && <>{' '.repeat(cursor - x)}<i className="take__cursor"> </i></>}
    </div>
  );
});

export default function Take({ file, title, by, day, last, ms }: { file: string; title: string; by: string; day: string; last: Screen; ms: number }) {
  const box = useRef<HTMLDivElement>(null);
  const all = useRef<Screen[] | null>(null);
  const passed = useRef(ms);
  const [ready, setReady] = useState(false);
  const [near, setNear] = useState(false);
  const [seen, setSeen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState<{ screen: Screen; ms: number }>({ screen: last, ms });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ahead = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: '100% 0px' });
    const inside = new IntersectionObserver((e) => setSeen(e[e.length - 1].isIntersecting), { threshold: 0.45 });
    ahead.observe(el);
    inside.observe(el);
    return () => {
      ahead.disconnect();
      inside.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!near || all.current) return;
    const stop = new AbortController();
    fetch(`/takes/${file}.json`, { signal: stop.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Recorded>) : Promise.reject(new Error(String(r.status)))))
      .then((t) => {
        all.current = screens(t);
        if (!reducedMotion()) {
          passed.current = 0;
          setAt({ screen: all.current[0], ms: 0 });
          setPlaying(true);
        }
        setReady(true);
      })
      .catch(() => undefined);
    return () => stop.abort();
  }, [near, file]);

  useEffect(() => {
    const list = all.current;
    if (!playing || !seen || !list) return;
    const from = performance.now() - passed.current;
    let frame = 0, shown = -1, second = -1;
    const draw = () => {
      const now = Math.min(performance.now() - from, ms), i = screenAt(list, now), s = Math.floor(now / 1000);
      passed.current = now;
      if (i !== shown || s !== second || now >= ms) {
        shown = i;
        second = s;
        setAt({ screen: list[i], ms: now });
      }
      if (now >= ms) setPlaying(false);
      else frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [playing, seen, ready, ms]);

  const press = () => {
    if (playing) return setPlaying(false);
    if (passed.current >= ms) passed.current = 0;
    setPlaying(true);
  };
  return (
    <figure className="take" ref={box}>
      <div className="take__bar">
        <span>{title}</span>
        <span className="take__side">
          <span className="num">{clock(at.ms)}</span>
          <button type="button" className="copy" onClick={press} disabled={!ready}>{playing ? 'Pause' : at.ms >= ms ? 'Play again' : 'Play'}</button>
        </span>
      </div>
      <div className="take__screen" tabIndex={0} role="img" aria-label={`A recorded terminal. At the end it says: ${last.lines.map((l) => l.map((r) => r[0]).join('')).join('\n').trim()}`}>
        <div className="take__lines num" aria-hidden="true">
          {at.screen.lines.map((line, y) => (
            <Row key={y} line={line} cursor={at.screen.cursor && at.screen.cursor[1] === y ? at.screen.cursor[0] : -1} />
          ))}
        </div>
      </div>
      <figcaption>Recorded on {day} at this speed, against this site. {by}, a computer we don&apos;t run, gave the answer.</figcaption>
    </figure>
  );
}

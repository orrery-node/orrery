'use client';

// The providers chapter: three night shots of the kinds of machine a node can be, crossfading in turn. The caption
// says what the machine is and what it has room for; the nodes that are up are on /run. Nothing is fetched until the
// section is about a screen away, so the first screen does not wait for it. Videos play only while the section is on screen; under reduced motion the
// stills stay. Rendered straight into the film section so the shade sits between the footage and the text.
import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '@/lib/bus';

export type Reel = { src: string; poster: string; name: string; fits: string };

export default function FilmReel({ reels }: { reels: Reel[] }) {
  const cap = useRef<HTMLDivElement>(null);
  const vids = useRef<(HTMLVideoElement | null)[]>([]);
  const [on, setOn] = useState(0);
  const [near, setNear] = useState(false);
  const [inView, setInView] = useState(false);
  const [still, setStill] = useState(false);

  useEffect(() => {
    setStill(reducedMotion());
    const target = cap.current?.parentElement;
    if (!target) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.15 });
    io.observe(target);
    const ahead = new IntersectionObserver(
      (seen) => {
        if (!seen.some((e) => e.isIntersecting)) return;
        setNear(true);
        ahead.disconnect();
      },
      { rootMargin: '100% 0px' },
    );
    ahead.observe(target);
    return () => {
      io.disconnect();
      ahead.disconnect();
    };
  }, []);

  useEffect(() => {
    vids.current.forEach((v, i) => {
      if (!v || !near) return;
      if (inView && !still && i === on) {
        v.currentTime = 0;
        void v.play().catch(() => undefined);
      } else v.pause();
    });
    if (!inView || still) return;
    const t = window.setTimeout(() => setOn((x) => (x + 1) % reels.length), 5200);
    return () => window.clearTimeout(t);
  }, [on, inView, near, still, reels.length]);

  return (
    <>
      {reels.map((r, i) => (
        <video
          key={r.src}
          ref={(el) => {
            vids.current[i] = el;
          }}
          className={`film__media reel__v${i === on ? ' is-on' : ''}`}
          src={near ? r.src : undefined}
          poster={near ? r.poster : undefined}
          muted
          loop
          playsInline
          preload={i === 0 ? 'metadata' : 'none'}
          aria-hidden="true"
        />
      ))}
      <div className="reel__cap" ref={cap}>
        <div className="reel__rows">
          {reels.map((r, i) => (
            <div key={r.name} className={`reel__row${i === on ? ' is-on' : ''}`} aria-hidden={i !== on}>
              <span className="reel__name">{r.name}</span>
              <span className="num">fits {r.fits}</span>
            </div>
          ))}
        </div>
        <div className="reel__ticks" aria-hidden="true">
          {reels.map((r, i) => (
            <b key={r.name} className={i === on ? 'is-on' : undefined} />
          ))}
        </div>
      </div>
    </>
  );
}

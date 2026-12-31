'use client';

// The hero object and its labels. The labels are part of the page; the scene behind them (orrery-scene.ts, and three.js with it)
// is fetched and built only once the page has been painted and the browser has a moment, because the words and the question box
// come first. The one at the end of the page waits until it is about to be scrolled to.
import { useEffect, useRef } from 'react';
import { emit } from '@/lib/bus';
import { afterPaint, whenNear } from '@/lib/later';
import { perM, rehearsal, ROUTE_AT, ROUTE_WORD } from '@/lib/rehearsal';
import { byRoom, type SkyNode } from '@/lib/sky';

export default function Orrery({ variant = 'hero', nodes: listed }: { variant?: 'hero' | 'close' | 'run'; nodes?: SkyNode[] }) {
  const host = useRef<HTMLDivElement>(null);
  const chipLayer = useRef<HTMLDivElement>(null);
  const hero = variant !== 'close';
  const real = variant === 'run';
  const seated = useRef(listed ?? []);

  useEffect(() => {
    const el = host.current!;
    let stop: (() => void) | void, gone = false;
    const begin = () => {
      import('./orrery-scene')
        .then((m) => void (gone || (stop = m.startScene(el, chipLayer.current!, { hero, real, seated: seated.current }))))
        .catch((e) => {
          el.classList.add('orrery--off');
          console.error(e);
        });
    };
    const cancel = hero ? afterPaint(begin) : whenNear(el, () => afterPaint(begin));
    return () => {
      gone = true;
      cancel();
      stop?.();
    };
  }, [hero, real]);

  const fromPrice = (name: string) => {
    const p = rehearsal.providers.find((x) => x.name === name)!;
    return perM(Math.min(...p.models.map((m) => m.input)));
  };

  return (
    <div className={`orrery orrery--${variant}`} ref={host}>
      <div className="orrery__chips" ref={chipLayer}>
        {real && (
          <>
            {byRoom(seated.current).map((p) => (
              <a key={p.key} className={`ochip ochip--node${p.open ? ' is-open' : p.live ? ' is-live' : ''}`} data-anchor={`p:${p.key}`} href={p.href ?? '#steps'}>
                <b>
                  <i aria-hidden="true" />
                  {p.name}
                  {p.tag && <em>{p.tag}</em>}
                </b>
                <span>{p.sub}</span>
              </a>
            ))}
            <div className="ochip ochip--you" data-anchor="you">
              <b>The demo</b>
              <span>asks, then pays</span>
            </div>
            <span className="ofollow" data-follow="out" aria-hidden="true" />
            <span className="ofollow ofollow--paid" data-follow="back" aria-hidden="true" />
          </>
        )}
        {hero && !real && (
          <>
            <div className="ochip ochip--you" data-anchor="you">
              <b>Your router</b>
              <span>127.0.0.1:7171</span>
            </div>
            {rehearsal.providers.map((p) => (
              <div key={p.name} className="ochip" data-anchor={`p:${p.name}`}>
                <b>
                  {p.name}
                  {p.enclave && <em>enclave</em>}
                </b>
                <span>
                  {p.region} · from {fromPrice(p.name)}/M
                </span>
              </div>
            ))}
            {ROUTE_AT.map(([r]) => (
              <button key={r} className="ochip ochip--route" data-anchor={`r:${r}`} onClick={() => emit('orrery:fire', { route: r })}>
                {ROUTE_WORD[r]}
              </button>
            ))}
            <span className="ofollow" data-follow="out" aria-hidden="true" />
            <span className="ofollow ofollow--paid" data-follow="back" aria-hidden="true" />
          </>
        )}
      </div>
    </div>
  );
}

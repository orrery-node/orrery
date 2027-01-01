'use client';

import { useEffect, useState } from 'react';
import { DREW, isMark, squares } from '@/lib/gallery';

/** What a site hangs on its wall that can't see the pictures. Nothing is shown before one came through. */
export default function Gallery() {
  const [hung, setHung] = useState<string[]>([]), [mine, setMine] = useState<string[]>([]);
  useEffect(() => {
    const look = () => void fetch('/api/try?hung').then((r) => r.json()).then((s: { hung?: unknown[] }) => setHung((s.hung ?? []).filter(isMark)), () => undefined);
    const drew = (e: Event) => { const m = (e as CustomEvent<unknown>).detail; if (isMark(m)) setMine((all) => [...all, m]); look(); };
    look();
    window.addEventListener(DREW, drew);
    return () => window.removeEventListener(DREW, drew);
  }, []);
  if (!hung.length) return null;
  const yours = hung.filter((m) => mine.includes(m)).length;
  return (
    <section className="drw__wall" id="gallery">
      <h2><span className="lead">Every picture site has a gallery.</span> This is ours.</h2>
      <p>Pictures that came through here lately, as this site saw them: sealed. One of them may be a masterpiece. This site can&rsquo;t tell.</p>
      <ul>
        {hung.map((m) => (
          <li key={m} className={mine.includes(m) ? 'is-mine' : undefined}>
            <svg viewBox="-1 -1 18 18" shapeRendering="crispEdges" role="img" aria-label={mine.includes(m) ? 'Your picture, as this site saw it' : 'A sealed picture'}><path d={squares(m)} /></svg>
          </li>
        ))}
        <li className="is-open">
          <button type="button" onClick={() => document.querySelector<HTMLTextAreaElement>('.drw__form textarea')?.focus()}>Hang yours</button>
        </li>
      </ul>
      <p className="drw__note">
        {yours > 0 && <><b>{yours === 1 ? 'The green one is yours.' : 'The green ones are yours.'}</b> Your browser found that out by itself, and this site keeps no note of whose is whose. </>}
        Each tile is the fingerprint of one sealed picture, 256 bits, a square for each. It is all that stays here, without a time or an address, and it goes when this server starts again.
      </p>
    </section>
  );
}

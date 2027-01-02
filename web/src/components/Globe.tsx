'use client';

import { useEffect, useRef, useState } from 'react';
import { LISTS, listOfKey } from '@/lib/allowance';
import { on, reducedMotion } from '@/lib/bus';
import { BEADS, beadsFor, eachBead, FALL, FILE, pile } from '@/lib/globe';
import { KEPT, keptKeys } from '@/lib/keybuy';

const store = () => { try { return localStorage; } catch { return null; } };
type Shown = { beads: number; each: number | null; falls: boolean };

/** The machine at the top of /key. To somebody without a key it shows fifty beads falling in. With a key in this browser it
 * holds what is left of it, and when one has just been bought the beads fall in again. */
export default function Globe() {
  const clip = useRef<HTMLVideoElement>(null), [shown, setShown] = useState<Shown>({ beads: BEADS, each: null, falls: false });
  useEffect(() => {
    const v = clip.current, all = store();
    if (!v) return;
    let here = true, was: string | null = null, want: Shown | null = null, url = '';
    // A phone draws nothing of a film that never played, so a pile is started and stopped. One that may not play shows it by itself.
    const show = async () => {
      if (!want || !url) return;
      const now = want;
      v.currentTime = now.falls ? FALL : pile(now.beads);
      await v.play().catch(() => { now.falls = false; });
      if (!now.falls && now === want) { v.pause(); v.currentTime = pile(now.beads); }
    };
    const look = () => {
      const first = keptKeys(all)[0], k = first?.paid ? first : null, left = k ? (listOfKey(all, k.line)?.length ?? k.answers) : 0, now = k ? `${k.line} ${left}` : '';
      if (now === was) return;
      want = { beads: k ? beadsFor(left, k.answers) : BEADS, each: k && eachBead(k.answers), falls: !reducedMotion() && (!k || (was === '' && left === k.answers)) };
      was = now;
      setShown(want);
      void show();
    };
    const other = (e: StorageEvent) => { if (e.key === KEPT || e.key === LISTS || e.key === null) look(); };
    look();
    // All of it at once: a browser that looks for a place in a film may ask for just that piece of the file.
    fetch(FILE).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (!b || !here) return; url = URL.createObjectURL(b); v.src = url; void show(); }).catch(() => undefined);
    const stop = on('orrery:key', look);
    window.addEventListener('storage', other);
    return () => { here = false; want = null; stop(); window.removeEventListener('storage', other); if (url) URL.revokeObjectURL(url); };
  }, []);
  return (
    <figure className="keyg">
      <div role="img" aria-label={`A gumball machine with ${shown.beads} green beads in its globe`}>
        <video ref={clip} poster="/globe/open.webp" width={800} height={800} muted playsInline preload="auto" />
      </div>
      <figcaption>{shown.each === null ? '50 answers. Each one takes a bead.' : shown.each === 1 ? 'A bead for every answer left' : `A bead for every ${shown.each} answers left`}</figcaption>
    </figure>
  );
}

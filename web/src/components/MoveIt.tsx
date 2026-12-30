'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CopyButton } from './parts';

type Ready = { link: string; until: number; /** The code, and how many squares it is wide with the quiet part around it. */ path: string; side: number; /** What it goes up to: with more of it the link is behind. */ upTo: string };

/** The way for something in this browser to another device: a code to point a phone at, and the same link to send to
 * yourself. `make` gives the words; they are locked here (lib/moved). */
export default function MoveIt({ make, upTo, label, what, there }: { make: () => Promise<string>; upTo: string; label: string; /** "The talk", "Your notes". */ what: string; /** What happens on the other side. */ there: ReactNode }) {
  const [ready, setReady] = useState<Ready | null>(null), [busy, setBusy] = useState(false), [over, setOver] = useState(false), [failed, setFailed] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** On a phone the next device is a computer more often than not, and that one has nothing to point at a code. */
  const [phone, setPhone] = useState(false), [shares, setShares] = useState(false);
  useEffect(() => { setPhone(matchMedia('(pointer: coarse)').matches); setShares(!!navigator.share); }, []);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => { setReady(null); setOver(true); }, ready.until - Date.now());
    return () => clearTimeout(t);
  }, [ready]);

  const go = async () => {
    setBusy(true);
    setFailed(null);
    setOver(false);
    try {
      const [{ leave, linkOf }, { qr }, { qrPath }, words] = await Promise.all([import('@/lib/moved'), import('@/lib/qr'), import('@/lib/homescreen'), make()]);
      const { secret, until } = await leave(words), link = linkOf(secret, location.origin), code = qr(link);
      setReady({ link, until, path: qrPath(code.map((r) => r.map((x) => (x ? '#' : ' ')).join(''))), side: code.length + 8, upTo });
      requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const here = ready?.upTo === upTo ? ready : null, it = what.replace(/^./, (c) => c.toLowerCase());
  return (
    <>
      <button type="button" className="pill pill--gray" disabled={busy} onClick={() => void go()}>{busy ? 'Locking it' : here ? 'Make a new link' : label}</button>
      <div className="move" ref={panel} aria-live="polite">
        {failed && <p className="move__no">{failed}</p>}
        {over && !here && <p className="move__no">The link is over, and nothing here is gone. Make a new one when your other device is at hand.</p>}
        {here && (
          <div className={phone ? 'move__it move__it--phone' : 'move__it'}>
            <svg viewBox={`-4 -4 ${here.side} ${here.side}`} role="img" aria-label="A code with the link in it" shapeRendering="crispEdges">
              <path d={`M-4 -4h${here.side}v${here.side}h-${here.side}z`} fill="#f7f7f7" />
              <path d={here.path} fill="#000" />
            </svg>
            <div>
              <p className="move__how">{phone ? 'Open this link on your computer' : 'Point your phone\u2019s camera here'}</p>
              <p>{there} The link works once, until {new Date(here.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.{phone && ' Another phone can read it off the code below.'}</p>
              <div className="move__send">
                {phone && shares && <button type="button" className="copy" onClick={() => void navigator.share({ url: here.link }).catch(() => undefined)}>Send the link</button>}
                <CopyButton text={here.link} label="Copy the link" />
              </div>
              <p className="move__fine">Your browser locked {it} before anything left. orrerynode.com keeps the locked box until your other device fetches it, and has no key to it: the key is in the link, in the part a browser doesn&apos;t send. What this site does see is the internet address of both devices. Whoever has the link can open the box, so give it to nobody else.</p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

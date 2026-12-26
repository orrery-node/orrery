'use client';

import { useEffect, useRef, useState } from 'react';
import { APP_QR, APP_URL, insideAnApp, KEEP, phoneOf, qrPath, type Phone } from '@/lib/homescreen';
import { CopyButton } from './parts';

/** The code with the empty margin a camera needs around it. */
const side = APP_QR.length + 8;
/** Chrome's own offer to install, which a page may hold until somebody presses its button. */
type Offer = Event & { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> };

/** How to keep the site on a phone: the steps for the one in hand, Chrome's own button when Chrome offers it, and a code to
 * point a phone at from a computer. */
export default function HomeScreen() {
  const [phone, setPhone] = useState<Phone>('iphone'), [hand, setHand] = useState<Phone | null>(null), [stuck, setStuck] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null), [kept, setKept] = useState(false);
  const tabs = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ua = navigator.userAgent, mine = phoneOf(ua, navigator.maxTouchPoints);
    if (mine) setPhone(mine);
    setHand(mine);
    setStuck(insideAnApp(ua, navigator.maxTouchPoints));
    const hold = (e: Event) => { e.preventDefault(); setOffer(e as Offer); }, done = () => { setKept(true); setOffer(null); };
    window.addEventListener('beforeinstallprompt', hold);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('beforeinstallprompt', hold);
      window.removeEventListener('appinstalled', done);
    };
  }, []);

  const install = async () => {
    if (!offer) return;
    await offer.prompt();
    if ((await offer.userChoice).outcome === 'accepted') setKept(true);
    setOffer(null);
  };
  const turn = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const to: Phone = phone === 'iphone' ? 'android' : 'iphone';
    setPhone(to);
    tabs.current?.querySelector<HTMLButtonElement>(`[data-phone=${to}]`)?.focus();
  };

  const k = KEEP[phone];
  return (
    <section className="hs" aria-label="Keep it on your phone">
      <div className="hs__how">
        {stuck && (
          <div className="hs__stuck">
            <p>This page is open inside another app, and that can&apos;t keep it. Open it in {KEEP[hand ?? 'iphone'].browser} first.</p>
            <div className="installbar">
              <code className="num">{APP_URL}</code>
              <CopyButton text={APP_URL} />
            </div>
          </div>
        )}
        {kept ? (
          <p className="hs__kept" role="status">It&apos;s with your other apps now. Open it from there.</p>
        ) : offer ? (
          <button type="button" className="pill hs__get" onClick={() => void install()}>Install it</button>
        ) : (
          <>
            <div className="hs__tabs" role="tablist" aria-label="Your phone" ref={tabs} onKeyDown={turn}>
              {(Object.keys(KEEP) as Phone[]).map((p) => (
                <button key={p} type="button" role="tab" id={`hs-${p}`} data-phone={p} aria-selected={phone === p} aria-controls="hs-steps" tabIndex={phone === p ? 0 : -1} onClick={() => setPhone(p)}>{KEEP[p].name}</button>
              ))}
            </div>
            <ol className="hs__steps" id="hs-steps" role="tabpanel" aria-labelledby={`hs-${phone}`}>
              {k.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          </>
        )}
      </div>
      <figure className="hs__code">
        <svg viewBox={`-4 -4 ${side} ${side}`} role="img" aria-label={`A code that opens ${APP_URL}`} shapeRendering="crispEdges">
          <path d={`M-4 -4h${side}v${side}h-${side}z`} fill="#f7f7f7" />
          <path d={qrPath(APP_QR)} fill="#000" />
        </svg>
        <figcaption>Point your phone&apos;s camera here</figcaption>
      </figure>
    </section>
  );
}

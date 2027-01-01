'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import '@/app/key/key.css';
import { keepSigned, listOfKey, type AtHand } from '@/lib/allowance';
import { isGift } from '@/lib/gift';
import { buy, keepKey, keyIn, type OnSale } from '@/lib/keybuy';

const KeyShop = dynamic(() => import('./KeyShop'), { ssr: false });
const store = () => { try { return localStorage; } catch { return null; } };

/** For somebody who has a key from a terminal or another computer. Its list is signed once more, which it was paid for. */
export function HaveOne({ onHave }: { onHave: () => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [said, setSaid] = useState<string | null>(null);
  const put = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaid(null);
    try {
      const k = keyIn(text, location.host), here = store();
      if (!listOfKey(here, k.line)) {
        const sale = await fetch('/api/key').then((r) => (r.ok ? (r.json() as Promise<OnSale>) : null), () => null);
        if (!sale) throw new Error('This site doesn\u2019t take keys right now. Yours keeps everything that is on it.');
        const got = await buy(k, sale, (u, i) => fetch(u, i), null);
        if (!keepSigned(here, k.line, got.passes)) throw new Error('This browser keeps nothing for this site, so a key can\u2019t be used here.');
      }
      if (!listOfKey(here, k.line)?.length) throw new Error('All the answers of that key were used from this browser.');
      keepKey(here, { ...k, paid: true });
      setText('');
      onHave();
    } catch (err) {
      setSaid((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="kask__paste" onSubmit={(e) => void put(e)}>
      <label htmlFor="kask-key">Your key</label>
      <div>
        <input id="kask-key" type="password" autoComplete="off" spellCheck={false} placeholder="ork-" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="pill pill--gray" disabled={busy || !text.trim()}>{busy ? 'Reading it\u2026' : 'Use it'}</button>
      </div>
      {said && <p className="kask__said" role="alert">{said}</p>}
    </form>
  );
}

/** The key in this browser, beside the question it pays for. Without one it shows nothing until the free questions are over,
 * and then where to go on: a key is bought right here, and the question that waits goes out with it. */
export default function KeyAsk({ mine, waits, from, busy, onHave, onAsk, picture }: { mine: AtHand | null; /** A question was turned away for want of a free one. */ waits: boolean; /** What the smallest key costs here, or nothing when none is for sale. */ from: { answers: number; usd: string } | null; busy: boolean; onHave: () => void; onAsk: () => void; /** Beside a picture: how many answers of a key one takes. */ picture?: number }) {
  const [open, setOpen] = useState<'buy' | 'have' | null>(null);
  if (mine) {
    const few = !!picture && mine.left < picture;
    return (
      <div className="kask" id="your-key">
        <p><b className="num">{mine.left}</b> of {mine.total.toLocaleString('en-US')} {isGift(mine.line) ? <>answers you were given are left. They are used</> : <>answers left on <a href="/key">your key</a>. It is used</>} when the free {picture ? 'pictures are drawn, and one takes ' : 'questions are over'}{picture ? <b className="num">{picture}</b> : null}{picture ? ' of them' : ''}.</p>
        {waits && few ? <a className="pill" href="/key">Get another key</a> : waits && <button type="button" className="pill" disabled={busy} onClick={onAsk}>{picture ? `Draw it for ${picture === 1 ? 'one' : picture} of them` : 'Ask it now'}</button>}
      </div>
    );
  }
  if (!waits || !from) return null;
  return (
    <section className="kask kask--open" id="your-key" aria-label="Go on with a key">
      <h3>Go on now, with a key</h3>
      <p>{from.answers} private answers for ${from.usd.replace(/\.00$/, '')}, paid once in USDC on Solana. No account. {picture ? <>A picture takes {picture === 1 ? 'one' : picture} of them. This site can tell that it is paid for, and not by whom. What you wrote is still here.</> : <>This site can tell that a question is paid for, and not by whom. Your question is still here and goes out with the first one.</>}</p>
      {open !== 'buy' && (
        <div className="kask__go">
          <button type="button" className="pill" onClick={() => setOpen('buy')}>Get a key</button>
          {open !== 'have' && <button type="button" className="pill pill--gray" onClick={() => setOpen('have')}>I have one</button>}
        </div>
      )}
      {open === 'buy' && <KeyShop onHave={onHave} />}
      {open === 'have' && <HaveOne onHave={onHave} />}
    </section>
  );
}

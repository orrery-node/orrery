'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { givable, keyAtHand, type AtHand } from '@/lib/allowance';
import { forgetMade, madeHere, makeGift, takeGift, type Made } from '@/lib/gift';
import { GIFT, GIFTS, giftIn } from '@/lib/giftlink';
import type { SentPass } from '@/lib/holderday';
import { HaveOne } from './KeyAsk';

const store = () => { try { return localStorage; } catch { return null; } };
const WORDS: Record<number, string> = { 5: 'five', 10: 'ten', 15: 'fifteen' };
const said = (n: number) => WORDS[n] ?? String(n);
const hex = (p: SentPass) => Array.from(atob(p.i).slice(0, 2), (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
const s = (n: number) => (n === 1 ? '' : 's');

/** What came in the link, one cell for each answer. Each shows the start of its own number. */
function Opened({ passes }: { passes: SentPass[] }) {
  const [trouble, setTrouble] = useState<string | null>(null), n = passes.length;
  const take = () => {
    const left = takeGift(store(), passes);
    if (left === null) setTrouble('This browser keeps nothing for this site, so a gift can\u2019t stay in it. Open the link in an ordinary window.');
    else if (!left) setTrouble('You have used all of these from this browser.');
    else location.assign('/try');
  };
  return (
    <>
      <h1><span className="lead">Somebody gave you</span> {said(n)} private AI answer{s(n)}.</h1>
      <p className="d-lead">Ask the open models of this network. Your browser seals the question, this site passes it on without being able to read it, and nobody asks who you are.</p>
      <section className="gift" aria-label="Your gift">
        <div className="gift__all">{passes.map((p) => <span key={p.i}>{hex(p)}</span>)}</div>
        <div className="keys__go">
          <button type="button" className="pill" onClick={take}>Take {n === 1 ? 'it' : 'them'} and ask something</button>
        </div>
        {trouble && <p className="gift__said" role="alert">{trouble}</p>}
        <p className="gift__fine">Each number is good for one answer, whenever you like. A few questions are free here for everybody, and those go first. Whoever else has the link can use the same numbers, until they are gone.</p>
      </section>
    </>
  );
}

function OneMade({ m, onForget }: { m: Made; onForget(): void }) {
  const [copied, setCopied] = useState(false), [shares, setShares] = useState(false);
  useEffect(() => setShares(typeof navigator.share === 'function'), []);
  const copy = () => void navigator.clipboard?.writeText(m.link).then(() => setCopied(true), () => undefined);
  return (
    <li>
      <p><b className="num">{m.answers}</b> answers, made {new Date(m.when).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</p>
      <code>{m.link.replace(/^https?:\/\//, '')}</code>
      <div className="keys__go">
        <button type="button" className="pill" onClick={copy}>{copied ? 'Copied' : 'Copy the link'}</button>
        {shares && <button type="button" className="pill pill--gray" onClick={() => void navigator.share({ url: m.link }).catch(() => undefined)}>Send it</button>}
        <button type="button" className="gift__plain" onClick={onForget}>I sent it, forget it here</button>
      </div>
    </li>
  );
}

/** Takes some answers off the key in this browser and puts them into a link. */
function Maker() {
  const [key, setKey] = useState<(AtHand & { free: number }) | null | undefined>(undefined), [made, setMade] = useState<Made[]>([]), [n, setN] = useState<number>(GIFTS[0]);
  const look = useCallback(() => {
    const k = keyAtHand(store(), 'ork', (line) => givable(store(), line) >= GIFTS[0]) ?? keyAtHand(store(), 'ork');
    setKey(k && { ...k, free: givable(store(), k.line) });
    setMade(madeHere(store()));
  }, []);
  useEffect(() => {
    look();
    window.addEventListener('storage', look);
    return () => window.removeEventListener('storage', look);
  }, [look]);
  const fit = key ? GIFTS.filter((g) => g <= key.free) : [], size = fit.includes(n as (typeof GIFTS)[number]) ? n : fit[0];
  const make = () => {
    if (!key || !size) return;
    // It is on the page even in a browser that wrote nothing down.
    const m = makeGift(store(), key.line, size, location.origin);
    look();
    if (m) setMade((all) => (all.some((x) => x.link === m.link) ? all : [m, ...all]));
  };
  const forget = (m: Made) => { forgetMade(store(), m.link); setMade((all) => all.filter((x) => x.link !== m.link)); };
  return (
    <section className="gift" aria-label="Make a gift">
      {made.length > 0 && <ul className="gift__made">{made.map((m) => <OneMade key={m.link} m={m} onForget={() => forget(m)} />)}</ul>}
      {key && size ? (
        <>
          <h2>{made.length ? 'One more' : 'How many answers'}</h2>
          <div className="gift__sizes" role="radiogroup" aria-label="How many answers">
            {fit.map((g) => <button key={g} type="button" role="radio" aria-checked={g === size} onClick={() => setN(g)}><b className="num">{g}</b> answers</button>)}
          </div>
          <div className="keys__go"><button type="button" className={made.length ? 'pill pill--gray' : 'pill'} onClick={make}>Make the link</button></div>
          <p className="gift__fine"><span className="num">{(key.left - size).toLocaleString('en-US')}</span> of {key.total.toLocaleString('en-US')} then stay on your key.</p>
        </>
      ) : key ? <p>Your key has {key.free} left to give, and a gift is {GIFTS[0]} or more. <Link href="/key">Get another key</Link></p> : key === null && (
        <>
          <p>A gift comes off a key, and there is none in this browser. 50 private answers cost $1, paid once in USDC on Solana.</p>
          <div className="keys__go"><Link href="/key" className="pill">Get a key</Link></div>
          <HaveOne onHave={look} />
        </>
      )}
    </section>
  );
}

/** What stands on top of /gift: a gift for whoever opened somebody's link, and the way to make one for everybody else. */
export default function Gift({ children }: { children: React.ReactNode }) {
  const [came, setCame] = useState<SentPass[] | 'cut' | null>(null);
  useEffect(() => {
    // The numbers stay in the address until they are taken, so a page that is loaded again still has them.
    const look = () => setCame(location.hash.startsWith(GIFT) ? (giftIn(location.hash) ?? 'cut') : null);
    look();
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, []);
  if (came === 'cut') {
    return (
      <>
        <h1><span className="lead">Some of this link</span> got lost on the way.</h1>
        <p className="d-lead">Nothing was used. Ask whoever sent it to copy the whole link and send it once more.</p>
      </>
    );
  }
  return came ? <Opened passes={came} /> : <>{children}<Maker /></>;
}

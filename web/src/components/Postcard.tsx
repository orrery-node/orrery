'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { cityOf, lockedFor, onOneLine, SAMPLE, told } from '@/lib/postcard';
import { useAsk } from './useAsk';
import Words from './Words';

const here = (): Promise<string | null> => fetch('/api/here', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j: { from?: string } | null) => (j?.from ? onOneLine(j.from) : null)).catch(() => null);

/** A question on a postcard, with what really comes along with it: the address this site sees, and the time zone of the
 * browser. One switch does what a VPN does to it, the other locks it, and then it can be asked. */
export default function Postcard() {
  const { run, busy, error, missed, status, ask, follow, clear, dry, held, askRest } = useAsk();
  const [words, setWords] = useState(''), [vpn, setVpn] = useState(false), [locked, setLocked] = useState(false), [more, setMore] = useState('');
  const [from, setFrom] = useState<string | null>(null), [was, setWas] = useState<string | null>(null), [mark, setMark] = useState<{ city: string; at: string } | null>(null);
  const [box, setBox] = useState<{ name: string; box: string } | null>(null), [no, setNo] = useState(''), turn = useRef(0), field = useRef<HTMLTextAreaElement>(null), reply = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const city = cityOf(Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (city) setMark({ city, at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) });
    void here().then(setFrom);
  }, []);

  const lock = async () => {
    const mine = ++turn.current;
    setLocked(true); setNo('');
    try { const b = await lockedFor(words.trim() || SAMPLE, (url, init) => fetch(url, init)); if (turn.current === mine) setBox(b); } catch (e) { if (turn.current === mine) setNo((e as Error).message); }
  };
  const open = () => { turn.current++; setLocked(false); setBox(null); setNo(''); requestAnimationFrame(() => field.current?.focus({ preventScroll: true })); };
  const look = async () => { const now = await here(); if (now && from && now !== from) setWas(from); if (now) setFrom(now); };
  const go = async (q: string) => {
    if (!q.trim() || busy || status?.online === false) return;
    if (!locked) void lock();
    requestAnimationFrame(() => reply.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    await ask(q);
  };
  const on = async () => { const q = more; setMore(''); if (q.trim() && !(await follow(q))) setMore((n) => n || q); };

  const off = status?.online === false, who = run?.node ?? run?.asking, paid = run?.paid;
  const { lead, is, why } = told({ vpn, locked }, mark?.city ?? null, who?.name ?? box?.name ?? null);
  return (
    <section className="pc" aria-label="Your question on a postcard">
      <div className="pc__turns">
        <button type="button" role="switch" aria-checked={vpn} onClick={() => setVpn(!vpn)}><i aria-hidden="true" />VPN</button>
        <button type="button" role="switch" aria-checked={locked} disabled={!!run} onClick={() => (locked ? open() : void lock())}><i aria-hidden="true" />Locked</button>
      </div>

      <div className="pc__card" data-vpn={vpn || undefined} data-locked={locked || undefined}>
        <div className="pc__says">
          {locked
            ? <p className="pc__box" aria-label="What leaves your browser: a locked box">{box?.box.slice(0, 1_600) ?? ''}</p>
            : <><label htmlFor="pc-q" className="sr">Your question</label><textarea ref={field} id="pc-q" maxLength={400} dir="auto" value={words} placeholder={SAMPLE} onChange={(e) => setWords(e.target.value)} /></>}
          <p className="pc__line"><span>signed in as</span><b>{locked ? 'nobody' : 'you'}</b></p>
        </div>
        <div className="pc__to">
          <svg className="pc__stamp" viewBox="0 0 60 70" aria-hidden="true"><rect width="60" height="70" fill="#1b6b4b" /><rect width="60" height="70" fill="none" stroke="#efe6d1" strokeWidth="5" strokeDasharray="0 7.2" strokeLinecap="round" /><g fill="none" stroke="#efe6d1" strokeWidth="1.3" transform="rotate(-24 30 36)"><ellipse cx="30" cy="36" rx="7" ry="3" /><ellipse cx="30" cy="36" rx="13" ry="5.5" /><ellipse cx="30" cy="36" rx="19" ry="8" /></g><circle cx="30" cy="36" r="2.4" fill="#efe6d1" /></svg>
          {mark && !locked && <p className="pc__mark"><b>{mark.city}</b><span>{mark.at}</span></p>}
          <p className="pc__line pc__from"><span>from</span><b>{from ?? 'your internet address'}</b>{vpn && <em>somewhere else</em>}</p>
          <p className="pc__line"><span>to</span><b>{locked ? 'one computer' : 'ChatGPT'}</b></p>
        </div>
      </div>

      <div className="pc__told" role="status">
        <h2><span className="lead">{lead}</span> {is}</h2>
        <p>{no || why}</p>
      </div>
      <div className="pc__go">
        <button type="button" className="pill" disabled={busy || off || !!run || !words.trim()} onClick={() => void go(words)}>{off ? 'Offline right now' : locked ? 'Ask it' : 'Lock it and ask'}</button>
        <p>{words.trim() || run ? 'Free, with no account.' : 'Write on the card first. Free, with no account.'}</p>
      </div>

      <div ref={reply} className="pc__reply" hidden={!run && !error}>
        {run && (
          <>
            {run.before.map((t, i) => <div key={i} className="pc__was"><h3>{t.q}</h3><p><Words text={t.a} /></p></div>)}
            <h3>{run.q}</h3>
            <p className="pc__a" aria-live="polite">{run.text ? <Words text={run.text} live={busy} /> : who ? `${who.name} opened it and is reading.` : 'Looking for a computer that is free.'}</p>
            {paid && <p className="pc__who"><Link href={`/address/${paid.provider.address}`}>{paid.provider.name}</Link>{paid.outside ? ', a computer we don\u2019t run,' : ', a computer we run,'} answered. It was told neither your address nor who you are.</p>}
          </>
        )}
        {error && <p className="pc__no" role="alert">{error} {missed && <button type="button" onClick={() => void ask(missed.q)}>Ask again</button>}{dry && !!status?.keys?.length && <Link href="/key">Go on now with a key</Link>}{held && <button type="button" onClick={() => void askRest()}>Ask without it</button>}</p>}
        {paid && (
          <form onSubmit={(e) => { e.preventDefault(); void on(); }}>
            <label htmlFor="pc-more" className="sr">Ask a follow-up</label>
            <input id="pc-more" value={more} maxLength={400} dir="auto" placeholder="Ask a follow-up" autoComplete="off" onChange={(e) => setMore(e.target.value)} />
            <button type="submit" className="pill" disabled={busy || !more.trim()}>Ask</button>
            <button type="button" className="pill pill--gray" disabled={busy} onClick={() => { clear(); setWords(''); open(); }}>New card</button>
          </form>
        )}
      </div>

      <p className="pc__look">{was && from ? <>This site saw you at {was} and now sees you at <b>{from}</b>. {mark && <>The postmark still says {mark.city}.</>}</> : <>The switch only draws it. Turn your own VPN on and <button type="button" onClick={() => void look()}>look again</button>: the address changes, the postmark doesn&rsquo;t.</>}</p>
    </section>
  );
}

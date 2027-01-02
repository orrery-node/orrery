'use client';

import { useState, type Ref } from 'react';
import Link from 'next/link';
import type { useAsk } from './useAsk';
import Words from './Words';
import './reply.css';

/** What came back to a question that was asked from a drawing of it, a postcard or a form: the answer, who gave it, a field to go
 * on with, and what to do when nobody answered. */
export default function Reply({ asked, at, again, onAgain }: { asked: ReturnType<typeof useAsk>; at: Ref<HTMLDivElement>; /** What a new one is called. */ again: string; onAgain: () => void }) {
  const { run, busy, error, missed, status, ask, follow, clear, dry, held, askRest } = asked, [more, setMore] = useState('');
  const on = async () => { const q = more; setMore(''); if (q.trim() && !(await follow(q))) setMore((n) => n || q); }, who = run?.node ?? run?.asking, paid = run?.paid;
  return (
    <div ref={at} className="pc__reply" hidden={!run && !error}>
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
          <button type="button" className="pill pill--gray" disabled={busy} onClick={() => { clear(); onAgain(); }}>{again}</button>
        </form>
      )}
    </div>
  );
}

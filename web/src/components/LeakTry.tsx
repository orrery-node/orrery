'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { hostOf, NOWHERE, SAMPLE, told, tryOne, WAYS, type Tried } from '@/lib/leak';
import { ruleFor } from '@/lib/onlyhere';
import { useAsk } from './useAsk';
import Reply from './Reply';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** One sentence, and eight real attempts of this page to send it to another company. What stands next to each is what the
 * browser said about it. Then the sentence can be asked, which goes to this site as a locked box. */
export default function LeakTry() {
  const asked = useAsk(), { run, busy, status, ask } = asked, reply = useRef<HTMLDivElement>(null);
  const [words, setWords] = useState(''), [to, setTo] = useState(''), [no, setNo] = useState(''), [now, setNow] = useState<string | null>(null), [came, setCame] = useState<Record<string, Tried>>({}), [sent, setSent] = useState<{ words: string; at: string } | null>(null);
  const went = told(came), over = !now && !!sent, off = status?.online === false, q = words.trim() || SAMPLE;

  const leak = async () => {
    const at = to.trim() ? hostOf(to, location.hostname) : NOWHERE;
    if (!at) return setNo('Write another site\u2019s name, like example.com.');
    setNo(''); setCame({}); setSent({ words: q, at });
    for (const way of WAYS) {
      setNow(way.id);
      const [t] = await Promise.all([tryOne(way, at, q), pause(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320)]);
      setCame((c) => ({ ...c, [way.id]: t }));
    }
    setNow(null);
  };
  const go = async () => {
    requestAnimationFrame(() => reply.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    await ask(q);
  };

  return (
    <section className="leak" aria-label="Try to leak it">
      <form className="leak__what" onSubmit={(e) => { e.preventDefault(); if (!now) void leak(); }}>
        <p><label htmlFor="leak-q">Something private</label><input id="leak-q" value={words} maxLength={300} dir="auto" autoComplete="off" placeholder={SAMPLE} disabled={!!now} onChange={(e) => { setWords(e.target.value); setSent(null); setCame({}); }} /></p>
        <p><label htmlFor="leak-to">Send it to</label><input id="leak-to" value={to} maxLength={253} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={NOWHERE} disabled={!!now} aria-describedby="leak-no" onChange={(e) => { setTo(e.target.value); setNo(''); setSent(null); setCame({}); }} /></p>
        <button type="submit" className="pill" disabled={!!now}>{over ? 'Try again' : 'Try to leak it'}</button>
      </form>
      <p id="leak-no" className="leak__no" role="alert">{no}</p>

      <ol className="leak__ways" data-over={over || undefined}>
        {WAYS.map((w) => {
          const t = came[w.id];
          return (
            <li key={w.id} data-now={now === w.id || undefined} data-came={t ? (t.refused ? 'refused' : 'quiet') : undefined}>
              <div><b>{w.name}</b><span>{w.is}</span></div>
              <p className="leak__words" aria-hidden="true"><span>{sent?.words ?? ''}</span></p>
              <p className="leak__said">{t ? (t.refused ? <>Refused<code>{ruleFor(t.refused)}</code></> : 'Your browser didn\u2019t say') : now === w.id ? 'Trying' : ''}</p>
            </li>
          );
        })}
      </ol>

      <div className="leak__told" role="status">
        {over
          ? went.quiet
            ? <><h2><span className="lead">{went.refused} of {WAYS.length} refused.</span> The rest it kept quiet about.</h2><p>Not every browser tells a page what it stopped. Its own console does: open it and try again.</p></>
            : <><h2><span className="lead">{WAYS.length} ways tried.</span> 0 got out.</h2><p>This page really tried. Your browser stopped every one before it left, because we tell it to talk to orrerynode.com and nobody else.</p></>
          : <><h2><span className="lead">Eight ways a page</span> can pass your words on.</h2><p>The address above belongs to nobody. Put in one you can watch, if you like.</p></>}
      </div>
      {over && (
        <div className="leak__go">
          <button type="button" className="pill" disabled={busy || off || !!run} onClick={() => void go()}>{off ? 'Offline right now' : 'Now ask it, locked'}</button>
          <p>One way is open, to this site. What goes through it is a box this site can&rsquo;t open. <Link href="/vault">We broke in to check</Link></p>
        </div>
      )}
      <Reply asked={asked} at={reply} again="Something else" onAgain={() => { setWords(''); setSent(null); setCame({}); }} />
    </section>
  );
}

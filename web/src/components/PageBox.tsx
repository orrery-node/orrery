'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NAME, SITE_URL } from '@/brand';
import { fromHost, heights, type Host } from '@/lib/onpage';
import { Arrow } from './parts';
import { useAsk } from './useAsk';
import Words from './Words';

const away = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** A question box on somebody else's website (public/private.js). It has that page's words beside the question, and that page
 * can't read what is asked here. */
export default function PageBox() {
  const { run, busy, error, status, elapsed, file, addWords, ask, follow, clear } = useAsk(null, null, null, true);
  const [host, setHost] = useState<Host | null>(null), [alone, setAlone] = useState(false), [own, setOwn] = useState(''), [next, setNext] = useState<string | null>(null), [was, setWas] = useState(false);
  const card = useRef<HTMLDivElement>(null), talk = useRef<HTMLDivElement>(null), newest = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), tall = useRef(heights());
  const paid = run?.paid, talking = !!paid || !!run?.before.length, off = status?.online === false, who = run?.node ?? run?.asking, open = !!run || !!error;
  /** The page's words are on their way to the box: a question asked now goes when they are here. */
  const reading = !run && !error && (busy || (!!host?.words.trim() && !file)), asking = !!run && busy;

  useEffect(() => {
    const stop = fromHost(setHost);
    if (!stop) setAlone(true);
    return () => stop?.();
  }, []);
  // The words of the page as it is now, for as long as nothing has been asked about it.
  const add = useCallback(() => { if (host?.words.trim()) addWords(host.page, host.words); }, [host]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!run) add(); }, [add, run === null]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (alone) return;
    if (open) { setWas(true); return tall.current.asked(); }
    const tell = () => { if (card.current) tall.current.before(card.current.getBoundingClientRect().height); }, watch = new ResizeObserver(tell);
    watch.observe(card.current!);
    return () => watch.disconnect();
  }, [open, alone]);
  // The newest question comes to the top of the box. Only the box is moved: the page around it would notice.
  useEffect(() => { if (asking && talk.current && newest.current) talk.current.scrollTop = newest.current.offsetTop; }, [run?.q, asking]);

  const send = async (q: string) => {
    if (!q.trim() || off || asking) return;
    if (reading) return setNext(q);
    setOwn('');
    (await (talking ? follow(q) : ask(q))) || setOwn((now) => now || q);
  };
  useEffect(() => { if (next !== null && !reading) { setNext(null); void send(next); } }, [next, reading]); // eslint-disable-line react-hooks/exhaustive-deps
  /** An offered question goes away as it is asked, and whoever pressed it with a key goes on from the answer. */
  const press = (q: string) => { void send(q); requestAnimationFrame(() => requestAnimationFrame(() => talk.current?.focus({ preventScroll: true }))); };
  const again = () => { clear(); requestAnimationFrame(() => field.current?.focus()); };
  const asks = !host?.words.trim() ? [] : host.asks.length ? host.asks : ['What does this page say, in short?'];

  return (
    <div className="pbox" ref={card} data-tone={host?.tone ?? 'dark'} data-open={open || undefined} data-tall={was || undefined}>
      {open && (
        <div className="pbox__run" ref={talk} tabIndex={-1} role="group" aria-label="Your question and the answer" aria-live="polite" aria-busy={busy}>
          {run?.before.map((t, i) => <div className="pbox__turn" key={i}><b dir="auto">{t.q}</b><p dir="auto"><Words text={t.a} /></p></div>)}
          {run && (
            <div className="pbox__now" ref={newest}>
              <b dir="auto">{run.q}</b>
              <p className="pbox__a" dir="auto"><Words text={run.text} live={busy} />{busy && <i aria-hidden="true" />}</p>
              <p className="pbox__who">
                {paid
                  ? <><a href={`${SITE_URL}/address/${paid.provider.address}`} {...away}>{paid.provider.name}</a>{paid.outside ? ', a computer orrerynode.com doesn\u2019t run,' : ''} answered in {(paid.totalMs / 1000).toFixed(1)} s{paid.cost !== null && <> and was paid ${paid.cost}</>}. It read your question{run.file ? ' and the parts of this page closest to it' : ''}, and not who asked. An AI can be wrong.</>
                  : who ? `Sealed in your browser. ${who.name} is reading it, ${(elapsed / 1000).toFixed(1)} s` : 'Finding the parts of this page that fit'}
              </p>
            </div>
          )}
          {error && <p className="pbox__error" role="alert">{error}</p>}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void send(own); }}>
        <label className="sr" htmlFor="pbox-q">{talking ? 'Ask a follow-up' : 'Ask about this page'}</label>
        <input ref={field} id="pbox-q" value={own} dir="auto" maxLength={400} autoComplete="off" enterKeyHint="send" placeholder={off ? 'Offline right now' : talking ? 'Ask a follow-up' : host?.words.trim() ? 'Ask about this page' : 'Ask anything'} onChange={(e) => setOwn(e.target.value)} />
        <button type="submit" className="pill" disabled={off || asking || !own.trim()}>Ask <Arrow /></button>
      </form>
      {!open && asks.length > 0 && <div className="pbox__asks">{asks.map((q) => <button key={q} type="button" dir="auto" disabled={off} onClick={() => press(q)}>{q}</button>)}</div>}
      <p className="pbox__foot">
        {open && !busy && <button type="button" onClick={again}>Ask something else</button>}
        <span>{host?.at && host.at !== window.location.host ? <>{host.at} can&apos;t read this.</> : 'Sealed in your browser.'} <a href={`${SITE_URL}/embed`} {...away}>Private AI by {NAME}</a></span>
      </p>
    </div>
  );
}

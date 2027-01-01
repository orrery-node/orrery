'use client';

import { useEffect, useRef, useState } from 'react';
import { NAME, SITE_URL } from '@/brand';
import { PASTED } from '@/lib/attach';
import { fromHost, heights, pressed, wordsNext, type Host } from '@/lib/onpage';
import { NO_NAME } from '@/lib/thispage';
import { Arrow } from './parts';
import { useAsk } from './useAsk';
import Words from './Words';

const away = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** A question box on somebody else's website (public/private.js). It has that page's words beside the question, and that page
 * can't read what is asked here. */
export default function PageBox() {
  const { run, busy, error, status, elapsed, file, addWords, removeFile, ask, follow, clear, held, askRest } = useAsk(null, null, null, true);
  const [host, setHost] = useState<Host | null>(null), [alone, setAlone] = useState(false), [own, setOwn] = useState(''), [next, setNext] = useState<string | null>(null), [was, setWas] = useState(false);
  const card = useRef<HTMLDivElement>(null), talk = useRef<HTMLDivElement>(null), newest = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), tall = useRef(heights()), had = useRef<Host | null>(null), byKey = useRef(false);
  const paid = run?.paid, talking = !!paid || !!run?.before.length, off = status?.online === false, who = run?.node ?? run?.asking, open = !!run || !!error;
  const about = !!host?.words.trim(), asking = !!run && busy;

  useEffect(() => {
    const stop = fromHost(setHost);
    if (!stop) setAlone(true);
    return () => stop?.();
  }, []);
  // The words of the page as it is now, for as long as nothing has been asked about it.
  const take = () => { had.current = host; addWords(host!.page === PASTED ? NO_NAME : host!.page, host!.words); };
  useEffect(() => {
    const does = wordsNext({ words: host?.words ?? null, same: had.current === host, file: !!file, run: !!run, error: !!error });
    if (does === 'take') take();
    if (does === 'drop') removeFile();
  }, [host, !run, !file, !error]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (alone) return;
    if (open) { setWas(true); return tall.current.asked(); }
    const tell = () => { if (card.current) tall.current.before(card.current.getBoundingClientRect().height); }, watch = new ResizeObserver(tell);
    watch.observe(card.current!);
    return () => watch.disconnect();
  }, [open, alone]);
  // The newest question comes to the top of the box. Only the box is moved: the page around it would notice.
  useEffect(() => { if (asking && talk.current && newest.current) talk.current.scrollTop = newest.current.offsetTop; }, [run?.q, asking]);

  const go = async (q: string) => {
    setOwn('');
    (await (talking ? follow(q) : ask(q))) || setOwn((now) => now || q);
  };
  const does = pressed({ off, run: !!run, busy, words: about, file: !!file });
  const send = (q: string) => {
    if (!q.trim() || does === 'nothing') return;
    if (does === 'ask') return void go(q);
    if (does === 'read and hold') take();
    setNext(q);
  };
  // What was held goes when the page's words are here, and not at all when they could not be read.
  useEffect(() => {
    if (next === null || does === 'hold') return;
    setNext(null);
    if (does === 'ask') void go(next);
  }, [next, does]); // eslint-disable-line react-hooks/exhaustive-deps
  /** An offered question goes away as it is asked, and whoever pressed it goes on from the answer. */
  const press = (q: string) => { byKey.current = true; send(q); };
  useEffect(() => { if (open && byKey.current) { byKey.current = false; talk.current?.focus({ preventScroll: true }); } }, [open]);
  const again = () => { clear(); requestAnimationFrame(() => field.current?.focus()); };
  const asks = !about ? [] : host!.asks.length ? host!.asks : ['What does this page say, in short?'];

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
          {error && <p className="pbox__error" role="alert">{error}{held && <> <button type="button" className="other" disabled={busy} onClick={() => void askRest()}>Ask without it</button></>}</p>}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); send(own); }}>
        <label className="sr" htmlFor="pbox-q">{talking ? 'Ask a follow-up' : 'Ask about this page'}</label>
        <input ref={field} id="pbox-q" value={own} dir="auto" maxLength={400} autoComplete="off" enterKeyHint="send" placeholder={off ? 'Offline right now' : talking ? 'Ask a follow-up' : about ? 'Ask about this page' : 'Ask anything'} onChange={(e) => setOwn(e.target.value)} />
        <button type="submit" className="pill" disabled={off || asking || next !== null || !own.trim()}>Ask <Arrow /></button>
      </form>
      {!open && asks.length > 0 && <div className="pbox__asks">{asks.map((q) => <button key={q} type="button" dir="auto" disabled={off || next !== null} onClick={() => press(q)}>{q}</button>)}</div>}
      <p className="pbox__foot">
        {open && !busy && <button type="button" onClick={again}>Ask something else</button>}
        <span role="status">{next !== null ? 'Reading the page first.' : host?.at && host.at !== window.location.host ? <>{host.at} can&apos;t read this.</> : 'Sealed in your browser.'} <a href={`${SITE_URL}/embed`} {...away}>Private AI by {NAME}</a></span>
      </p>
    </div>
  );
}

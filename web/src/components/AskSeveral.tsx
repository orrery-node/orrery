'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { fromAddress } from '@/lib/addressbar';
import type { LiveEvent, Paid } from '@/lib/live';
import { MOST } from '@/lib/sets';
import { askSeveral, type Choice } from '@/lib/several';
import SavePicture from './SavePicture';
import TryBox from './TryBox';
import { runOf, type Run } from './useAsk';
import Words from './Words';

const COUNT = ['none', 'one', 'two', 'three', 'four'], BACK = ['', 'the answer', 'both answers', 'all three answers', 'all four answers'];
/** Questions people answer differently, and would rather not ask under their own name. */
const TORN = ['Should I tell my friend I can\u2019t stand her fianc\u00e9?', 'Do I quit before I have a new job?', 'Is it too late to say sorry?'];

type Cell = { name: string; reading: boolean; both: boolean; text: string; paid: Paid | null; error: string | null };
const EMPTY: Cell = { name: '', reading: false, both: false, text: '', paid: null, error: null };

/** One question, sealed in this browser once for each model, and the answers side by side as they come in. */
export default function AskSeveral({ all, first }: { all: Choice[]; first: string[] }) {
  const [picked, setPicked] = useState(first);
  const [own, setOwn] = useState('');
  const [asked, setAsked] = useState<{ q: string; models: string[] } | null>(null);
  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  /** The one of them the talk goes on with, and whether that is what the page shows. */
  const [talk, setTalk] = useState<{ model: string; run: Run } | null>(null), [talking, setTalking] = useState(false);
  const top = useRef<HTMLDivElement>(null), talkTop = useRef<HTMLDivElement>(null), t0 = useRef(0);

  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setElapsed(Date.now() - t0.current), 100);
    return () => clearInterval(id);
  }, [busy]);

  // The computers these would go to have their models ready by the time somebody has typed.
  useEffect(() => { fetch(`/api/try?about=${first.map(encodeURIComponent).join(',')}`).catch(() => undefined); }, [first]);

  // Four answers fit a screen that begins with the question.
  useEffect(() => { if (asked) top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [asked]);

  // The one picked begins where the way back is.
  useEffect(() => { if (talking) talkTop.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, [talking]);

  // In the order the list has them, so taking one off and putting it back changes nothing.
  const toggle = (m: string) => setPicked((p) => (p.includes(m) ? p.filter((x) => x !== m) : p.length < MOST ? all.map((c) => c.model).filter((x) => x === m || p.includes(x)) : p));

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy || !picked.length) return;
    const models = picked, set = (m: string, to: (c: Cell) => Cell) => setCells((x) => ({ ...x, [m]: to(x[m] ?? EMPTY) }));
    setAsked({ q, models });
    setTalk(null);
    setCells(Object.fromEntries(models.map((m) => [m, EMPTY])));
    setError(null);
    setBusy(true);
    t0.current = Date.now();
    setElapsed(0);
    const how = await askSeveral(q, models, (m, e: LiveEvent) => {
      if (e.t === 'asking') set(m, () => ({ ...EMPTY, name: e.name }));
      else if (e.t === 'reading') set(m, (c) => ({ ...c, reading: true, both: !!e.both }));
      else if (e.t === 'node') set(m, (c) => ({ ...c, name: e.name, text: '' }));
      else if (e.t === 'text') set(m, (c) => ({ ...c, text: c.text + e.d }));
      else if (e.t === 'paid') set(m, (c) => ({ ...c, paid: e }));
    }, (url, init) => fetch(url, init));
    setBusy(false);
    const why = [...new Set(how.map((h) => h.error))];
    // The same for every one of them is about the question, not about a computer.
    if (why.length === 1 && why[0]) {
      setAsked(null);
      setError(why[0]);
      return;
    }
    for (const h of how) if (h.error) set(h.model, (c) => ({ ...c, error: h.error }));
  };

  // The question the page was opened with, from the address bar or in a link.
  useEffect(() => fromAddress((q, typed) => {
    setOwn(q);
    if (typed) void ask(q);
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const goOn = (model: string, text: string, paid: Paid) => {
    if (talk?.model !== model) setTalk({ model, run: runOf(asked!.q, { text, paid }, cells[model]?.both) });
    setTalking(true);
  };
  const over = () => {
    setTalking(false);
    setTalk(null);
    setAsked(null);
    setOwn('');
  };

  const paid = asked ? asked.models.flatMap((m) => cells[m]?.paid ?? []) : [], total = paid.reduce((n, p) => n + Math.round(Number(p.cost ?? 0) * 1e6), 0);
  const by = new Set(paid.map((p) => p.provider.address)).size;
  const said = asked ? asked.models.flatMap((m) => (cells[m]?.text.trim() && !cells[m].error ? [{ model: m, text: cells[m].text }] : [])) : [];

  return (
    <>
    {talk && (
      <div className="sev__talk" ref={talkTop} hidden={!talking}>
        <button type="button" className="other sev__back" onClick={() => setTalking(false)}>Back to {BACK[asked?.models.length ?? 0]}</button>
        <TryBox key={talk.model} start={talk.run} away={!talking} onAgain={over} />
      </div>
    )}
    <div className="ask sev" ref={top} hidden={talking}>
      {!asked && (
        <>
          <form className="ask__own" onSubmit={(e) => { e.preventDefault(); void ask(own || TORN[0]); }}>
            <label className="sr" htmlFor="sev-q">Your question</label>
            <input id="sev-q" value={own} maxLength={400} autoComplete="off" enterKeyHint="send" placeholder={TORN[0]} onChange={(e) => setOwn(e.target.value)} />
            <button className="pill" type="submit" disabled={busy || !picked.length}>{picked.length > 1 ? `Ask all ${COUNT[picked.length]}` : 'Ask'}</button>
          </form>
          {error && <p className="try__error" role="alert">{error}</p>}
          <ul className="sev__or">
            {TORN.slice(1).map((q) => <li key={q}><button type="button" onClick={() => void ask(q)} disabled={busy || !picked.length}>{q}</button></li>)}
          </ul>
          <fieldset className="sev__models">
            <legend>{picked.length === MOST ? 'Four at most. Take one off to try another.' : `${MOST - picked.length} more can join`}</legend>
            {all.map((c) => (
              <button key={c.model} type="button" aria-pressed={picked.includes(c.model)} disabled={!picked.includes(c.model) && picked.length >= MOST} onClick={() => toggle(c.model)}>
                <b>{c.model}</b>
                <span>{c.by}</span>
              </button>
            ))}
          </fieldset>
        </>
      )}

      {asked && (
        <article aria-live="polite" aria-busy={busy}>
          <h2 className="sev__q">{asked.q}</h2>
          <ol className="sev__grid">
            {asked.models.map((m) => {
              const c = cells[m] ?? EMPTY;
              return (
                <li key={m}>
                  <h3>{m}</h3>
                  <p className="sev__who">
                    {c.error ? 'No answer' : c.paid ? <>{c.paid.provider.name}, {(c.paid.totalMs / 1000).toFixed(1)} s</> : c.text ? <>{c.name} is answering</> : c.reading ? <>{c.name} is reading, {(elapsed / 1000).toFixed(1)} s</> : 'Sealing your question'}
                    {c.paid?.cost && <b className="num">${c.paid.cost}</b>}
                  </p>
                  <p className="sev__a">{c.error ? <span>{c.error}</span> : <Words text={c.text} live={busy && !c.paid} />}</p>
                  {!busy && c.paid && c.text.trim() && <button type="button" className="other" onClick={() => goOn(m, c.text, c.paid!)}>{talk?.model === m ? 'Back to this talk' : 'Go on with this one'}</button>}
                </li>
              );
            })}
          </ol>
          {!busy && (
            <div className="ask__paid">
              <p>
                This site paid <b className="num">${(total / 1e6).toFixed(6)}</b> for {paid.length === 1 ? 'one answer' : `${COUNT[paid.length]} answers`}, all of it to the {by === 1 ? 'computer' : `${COUNT[by]} computers`} that wrote {paid.length === 1 ? 'it' : 'them'}. Your browser sealed the question once for each model, so this site carried {COUNT[asked.models.length]} {asked.models.length === 1 ? 'box' : 'boxes'} it can&apos;t open. Every computer it went to has read the question, and none can see who asked.
              </p>
              <div className="cta">
                {said.length > 0 && <SavePicture question={asked.q} answers={said} />}
                <button type="button" className="pill pill--gray" onClick={over}>Ask something else</button>
                <Link href="/run" className="pill pill--gray">Put your model here</Link>
              </div>
              {said.length > 0 && <p className="ask__left">Your browser draws the picture, and this site never gets it. Your question is in it: whoever sees it can tell that you asked, the computers that answered included.</p>}
            </div>
          )}
        </article>
      )}
    </div>
    </>
  );
}

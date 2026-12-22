'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { eachLine, type LiveEvent, type Paid } from '@/lib/live';

const MODELS = ['gpt-oss-120b', 'llama-3.3-70b', 'deepseek-v3', 'qwen3-235b'];

const QUESTIONS = [
  'Why ask someone else\u2019s computer instead of a data center?',
  'Write a haiku about a GPU that never sleeps.',
  'Tell me something most people get wrong about AI.',
];

type Node = { name: string; address: string; outside: boolean };
type Run = { q: string; asking: Node | null; node: (Node & { sealed: 'enclave' | 'node' | null; ms: number }) | null; text: string; paid: Paid | null };
type Status = { online: boolean; providers?: number; spentToday?: string; cap?: string; newModels?: string[]; next?: { name: string; address: string; model: string } | null };

const short = (s: string, a = 4, b = 4) => `${s.slice(0, a)}\u2026${s.slice(-b)}`;
const Go = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
);

/** One press asks. The question goes to a node other people run when one is up, and what the page shows is what the
 * site's router says as it happens: which node took it, the words as they come in, what that node was paid. */
export default function TryBox() {
  const [own, setOwn] = useState('');
  const [model, setModel] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const t0 = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/try').then((r) => r.json()).then(setStatus).catch(() => setStatus({ online: false }));
  }, []);

  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setElapsed(Date.now() - t0.current), 100);
    return () => clearInterval(id);
  }, [busy]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setError(null);
    setRun({ q: q.trim(), asking: null, node: null, text: '', paid: null });
    t0.current = Date.now();
    setElapsed(0);
    box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    let settled = false;
    try {
      const r = await fetch('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: q, live: true, ...(model ? { model } : {}) }) });
      if (!r.ok || !r.body) {
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Something went wrong (${r.status}).`);
      }
      await eachLine(r.body, (line) => {
        const e = JSON.parse(line) as LiveEvent;
        if (e.t === 'asking') setRun((x) => x && { ...x, asking: { name: e.name, address: e.address, outside: e.outside }, node: null, text: '' });
        else if (e.t === 'node') setRun((x) => x && { ...x, node: { name: e.name, address: e.address, outside: e.outside, sealed: e.sealed, ms: e.ms }, text: '' });
        else if (e.t === 'text') setRun((x) => x && { ...x, text: x.text + e.d });
        else if (e.t === 'paid') {
          settled = true;
          setRun((x) => x && { ...x, paid: e });
          setStatus((s) => (s ? { ...s, spentToday: e.spentToday } : s));
        } else if (e.t === 'error') throw new Error(e.error);
      });
      if (!settled) throw new Error('The answer broke off. Press again.');
    } catch (e) {
      setError(e instanceof TypeError ? 'The request did not reach the site. Try again in a moment.' : (e as Error).message);
      setRun((x) => (x?.text ? x : null));
    } finally {
      setBusy(false);
    }
  }

  const again = () => {
    setRun(null);
    setError(null);
    fetch('/api/try').then((r) => r.json()).then(setStatus).catch(() => undefined);
    box.current?.scrollIntoView({ block: 'nearest' });
  };

  const off = status?.online === false;
  const next = model ? null : status?.next;
  const who = run?.node ?? run?.asking;

  return (
    <div className="ask" ref={box}>
      {!run && (
        <>
          <ul className="ask__qs">
            {QUESTIONS.map((q) => (
              <li key={q}>
                <button type="button" onClick={() => ask(q)} disabled={off || busy}>
                  <span>{q}</span>
                  <Go />
                </button>
              </li>
            ))}
          </ul>
          <form className="ask__own" onSubmit={(e) => { e.preventDefault(); ask(own); }}>
            <label className="sr" htmlFor="try-prompt">Your question</label>
            <input id="try-prompt" value={own} maxLength={400} autoComplete="off" placeholder="Or ask your own" onChange={(e) => setOwn(e.target.value)} />
            <button className="pill" type="submit" disabled={off || !own.trim()}>Ask</button>
          </form>
          <div className="ask__foot">
            <p>
              {off
                ? 'The demo is offline right now.'
                : next
                  ? <>Next to answer: <Link href={`/address/${next.address}`}>{next.name}</Link>, a computer we don&apos;t run</>
                  : model ? `The network answers with ${model}` : status ? 'The network picks who answers' : 'Reading the network\u2026'}
            </p>
            <details>
              <summary>Choose the model</summary>
              <div role="radiogroup" aria-label="Model">
                {[null, ...MODELS, ...(status?.newModels ?? [])].map((m) => (
                  <button key={m ?? 'any'} type="button" role="radio" aria-checked={model === m} onClick={() => setModel(m)}>{m ?? 'Any'}</button>
                ))}
              </div>
            </details>
          </div>
        </>
      )}

      {run && (
        <article className="ask__run" aria-live="polite" aria-busy={busy}>
          <h2>{run.q}</h2>
          <ol className="ask__way">
            <li className={run.node ? 'is-done' : 'is-now'}>
              <b>{run.node ? (run.node.sealed ? 'Sealed' : 'Sent') : 'Sending'}</b>
              <span>{who ? (run.node?.sealed === 'node' ? `to ${who.name}\u2019s own key` : `to ${who.name}`) : 'picking a computer'}</span>
            </li>
            <li className={run.paid ? 'is-done' : run.node ? 'is-now' : ''}>
              <b>{run.paid ? 'Answered' : 'Answering'}</b>
              <span>{run.paid ? `in ${(run.paid.totalMs / 1000).toFixed(1)} s` : run.node ? `${(elapsed / 1000).toFixed(1)} s` : 'waiting'}</span>
            </li>
            <li className={run.paid ? 'is-done is-paid' : ''}>
              <b>{run.paid ? 'Paid' : 'Payment'}</b>
              <span>{run.paid ? `$${run.paid.cost}` : 'after the answer'}</span>
            </li>
          </ol>
          <p className="ask__a">
            {run.text}
            {busy && <i aria-hidden="true" />}
          </p>
          {run.paid && (
            <div className="ask__paid">
              <p>
                <Link href={`/address/${run.paid.provider.address}`}>{run.paid.provider.name}</Link>
                {run.paid.outside ? ', a computer we don\u2019t run, ' : ' '}
                keeps all of it. The program took $0.
                {run.paid.channel && (
                  <> The money is locked for it on Solana in <a className="num" href={`https://solscan.io/account/${run.paid.channel.address}`} target="_blank" rel="noopener noreferrer">{short(run.paid.channel.address)}</a>, ${run.paid.channel.signed} signed to it so far.</>
                )}
              </p>
              <div className="cta">
                <button type="button" className="pill" onClick={again}>Ask another</button>
                <Link href="/run" className="pill pill--gray">Get paid like this</Link>
                {run.paid.card && <a className="ghost" href={`https://x.com/intent/post?url=${encodeURIComponent(`https://orrerynode.com/a/${run.paid.card}`)}`} target="_blank" rel="noopener noreferrer">Share this answer</a>}
              </div>
            </div>
          )}
        </article>
      )}

      {error && (
        <p className="try__error" role="alert">
          {error} {run && <button type="button" className="ask__retry" onClick={again}>Start over</button>}
        </p>
      )}
    </div>
  );
}

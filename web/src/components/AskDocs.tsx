'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import type { Lines } from '@/lib/asksealed';
import type { Fact } from '@/lib/itself';
import { Arrow } from './parts';
import ReadOn from './ReadOn';
import { useAsk } from './useAsk';
import Words from './Words';

const PAGES = {
  docs: { label: 'Ask the docs', asks: ['Why is my node idle?', 'How do I use it with Claude Code?', 'How do I get my deposit back?'] },
  run: { label: 'Ask about running a node', asks: ['Can my laptop run one?', 'Do I have to open a port?', 'What happens when my computer sleeps?'] },
};

/** A page answers for itself: the parts of it closest to the question are picked here and sealed in with it. */
export default function AskDocs({ on = 'docs' }: { on?: keyof typeof PAGES }) {
  const { label, asks: ASKS } = PAGES[on];
  const parts = useRef<Fact[] | null>(null), check = useRef<(answer: string) => string[]>(() => []);
  const lines = async (): Promise<Lines> => {
    const [{ AROUND, blocksOf, blocksWithin, docsFor, notInDocs, partsOf }, { FACTS }] = await Promise.all([import('@/lib/docsask'), import('@/lib/itself')]);
    const all = (parts.current ??= [...FACTS, ...partsOf(on === 'run' ? blocksWithin(document.querySelector('main')!, '/run') : blocksOf(document.querySelector('.d-body')!))]);
    check.current = (answer) => notInDocs(answer, all.map((f) => f.says).join('\n'));
    return { head: on === 'run' ? AROUND.run : AROUND.head, tail: AROUND.tail, pick: (q, before) => docsFor(all, q, before) };
  };
  const { run, busy, error, status, elapsed, ask, follow, clear } = useAsk(null, null, lines);
  const [own, setOwn] = useState('');
  const paid = run?.paid, stray = paid ? check.current(run!.text) : [], talking = !!paid || !!run?.before.length, off = status?.online === false, who = run?.node ?? run?.asking;

  const send = async (q: string) => {
    if (!q.trim() || busy) return;
    setOwn('');
    (await (talking ? follow(q) : ask(q))) || setOwn((now) => now || q);
  };

  return (
    <section className="d-ask" aria-label={label}>
      <form onSubmit={(e) => { e.preventDefault(); void send(own || (talking ? '' : ASKS[0]!)); }}>
        <label className="sr" htmlFor="docs-ask">{label}</label>
        <input id="docs-ask" value={own} maxLength={400} autoComplete="off" enterKeyHint="send" placeholder={talking ? 'Ask a follow-up' : ASKS[0]} onChange={(e) => setOwn(e.target.value)} />
        <button type="submit" className="pill" disabled={off || busy || (talking && !own.trim())}>Ask <Arrow /></button>
      </form>
      {!run && !error && (
        <div className="d-ask__more">
          {ASKS.slice(1).map((q) => <button key={q} type="button" disabled={off || busy} onClick={() => void send(q)}>{q}</button>)}
        </div>
      )}
      {(run || error) && (
        <div className="d-ask__run" aria-live="polite" aria-busy={busy}>
          {run?.before.map((t, i) => <div className="d-ask__turn" key={i}><b>{t.q}</b><p><Words text={t.a} /></p></div>)}
          {run && (
            <>
              <b>{run.q}</b>
              <p className="d-ask__a"><Words text={run.text} live={busy} />{busy && <i aria-hidden="true" />}</p>
              {stray.length > 0 && <p className="d-ask__stray">Not on this page, so don&apos;t run it before you have looked: {stray.map((t, i) => <span key={t}>{i > 0 && ', '}<code>{t}</code></span>)}</p>}
              {paid && <ReadOn pages={run.pages} />}
              <p className="d-ask__who">
                {paid
                  ? <>Written by <Link href={`/address/${paid.provider.address}`}>{paid.provider.name}</Link> from those parts of this page in {(paid.totalMs / 1000).toFixed(1)} s{paid.cost !== null && <>, for ${paid.cost}</>}. It can be wrong, and the page is what counts. Every command in it was looked up here.</>
                  : who ? `Sealed. ${who.name} is reading it, ${(elapsed / 1000).toFixed(1)} s` : 'Picking the parts of this page that fit'}
              </p>
            </>
          )}
          {error && <p className="d-ask__error" role="alert">{error}</p>}
          {!busy && <button type="button" className="d-ask__x" onClick={clear}>Close</button>}
        </div>
      )}
      <p className="d-ask__foot">{off ? 'The demo is offline right now, so nothing here can be asked.' : <>Your browser picks the parts of this page that fit and seals them in with the question. The computer that answers reads it. This site can&apos;t.</>}</p>
    </section>
  );
}

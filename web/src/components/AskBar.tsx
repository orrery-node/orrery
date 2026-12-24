'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Arrow } from './parts';
import { shareSealed } from '@/lib/live';
import { QUESTIONS } from '@/lib/questions';
import { useAsk } from './useAsk';
import Words from './Words';

const [FIRST, ...MORE] = QUESTIONS;

/** The first screen asks the network for real. An empty bar asks the question it shows, so one press is enough. The
 * question is sealed here, and the answer opens above the bar with who gave it and what they were paid. */
export default function AskBar() {
  const { run, busy, error, status, elapsed, ask, clear } = useAsk();
  const [own, setOwn] = useState('');
  const words = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const p = words.current;
    if (p && busy) p.scrollTop = p.scrollHeight;
  }, [run?.text, busy]);

  const off = status?.online === false;
  const next = status?.next;
  const who = run?.node ?? run?.asking;
  const paid = run?.paid;

  return (
    <div className="bar">
      {(run || error) && (
        <article className="bar__run" aria-live="polite" aria-busy={busy}>
          <button type="button" className="bar__x" onClick={clear} disabled={busy} aria-label="Close the answer">
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>
          </button>
          {run && (
            <>
              <h2>{run.q}</h2>
              <p className="bar__who">
                {paid
                  ? <>Answered by <Link href={`/address/${paid.provider.address}`}>{paid.provider.name}</Link> in {(paid.totalMs / 1000).toFixed(1)} s</>
                  : run.node
                    ? `Sealed to ${run.node.name}, answering, ${(elapsed / 1000).toFixed(1)} s`
                    : who ? `Sealing it to ${who.name}` : 'Picking a computer'}
              </p>
              <p className="bar__a" ref={words} tabIndex={0}>
                <Words text={run.text} live={busy} />
                {busy && <i aria-hidden="true" />}
              </p>
            </>
          )}
          {paid && (
            <div className="bar__paid">
              <p>
                {paid.cost === null
                  ? <>Its payment goes out with the next answer. </>
                  : <><b className="num">${paid.cost}</b> went to {paid.outside ? 'a computer we don\u2019t run' : `${paid.provider.name}, a node we run`}. </>}
                Only that computer could open your question, and it can&apos;t see who asked.
              </p>
              <Link href="/run" className="pill pill--gray">Get paid like this</Link>
              <a className="ghost" href={shareSealed(paid)} target="_blank" rel="noopener noreferrer">Share</a>
            </div>
          )}
          {error && <p className="bar__error" role="alert">{error}</p>}
        </article>
      )}
      {!run && !error && (
        <div className="bar__more">
          <p>Ask without your name on it</p>
          {MORE.map((q) => <button key={q} type="button" disabled={off || busy} onClick={() => void ask(q)}>{q}</button>)}
        </div>
      )}
      <form
        className="bar__form"
        action="/try"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(own.trim() || FIRST);
          setOwn('');
        }}
      >
        <label className="sr" htmlFor="bar-prompt">Ask the network</label>
        <input id="bar-prompt" value={own} maxLength={400} autoComplete="off" enterKeyHint="send" placeholder={FIRST} onChange={(e) => setOwn(e.target.value)} />
        <button type="submit" className="pill" disabled={off || busy}>
          Ask <Arrow />
        </button>
      </form>
      <p className="bar__foot">
        <span>
          {off
            ? 'The demo is offline right now.'
            : next
              ? <>Next to answer: <Link href={`/address/${next.address}`}>{next.name}</Link><span className="bar__tail">, a computer we don&apos;t run</span></>
              : 'A real answer, paid on Solana. No account.'}
        </span>
        <Link href="/try">Choose the model</Link>
        <span className="bar__sky">Sealed in this browser to the computer that answers, which reads it without seeing who asked. This site can&apos;t read it. <span>The sky replays a test run.</span></span>
      </p>
    </div>
  );
}

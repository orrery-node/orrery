'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import LookedUp from './LookedUp';
import { Arrow } from './parts';
import { SHARE_LEAVES_OUT, shareSealed } from '@/lib/live';
import { ABOUT_US, QUESTIONS } from '@/lib/questions';
import Also from './Also';
import { AddFile, FileName } from './Attach';
import { billOf, isLong, keysOf, labsOf, leaving, questionsFor, resumeOf, rhythmOf, statementOf } from '@/lib/attach';
import { staying } from '@/lib/veil';
import KeptBack, { WhatItRead } from './KeptBack';
import ReadOn from './ReadOn';
import { SaveAnswer } from './SavePicture';
import Asked from './Asked';
import MoveTalk from './MoveTalk';
import SaveTalk from './SaveTalk';
import SendAnswer from './SendAnswer';
import { Stays, useTalks } from './Talks';
import Vouched from './Vouched';
import OpenThere from './OpenThere';
import { useAsk } from './useAsk';
import Words from './Words';

const [FIRST, ...MORE] = QUESTIONS;

/** The first screen asks the network for real. An empty bar asks the question it shows, so one press is enough. The
 * question is sealed here, and the answer opens above the bar with who gave it and what they were paid. From then on the
 * bar asks that same computer, which heard the rest, until the conversation is closed. */
export default function AskBar() {
  const { run, busy, error, place, status, elapsed, file, over, addFile, addFiles, addMonths, turnAround, removeFile, keepBack, paste, ask, follow, other, alone, handOver, clear, dry, held, askRest } = useAsk();
  // What is asked here stays in this browser too, locked, for whoever set that up on /try, where the list is.
  const talks = useTalks(run, busy, async () => false);
  const [own, setOwn] = useState('');
  /** What stays here of the file is being gone through. */
  const [look, setLook] = useState(false);
  const words = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const p = words.current;
    if (p && busy) p.scrollTop = p.scrollHeight;
  }, [run?.text, busy]);

  const [aboutIt, ...moreAboutIt] = questionsFor(file), labs = !!file && !!labsOf(file), bill = !!file && !labs && !!billOf(file);
  const off = status?.online === false;
  const next = status?.next;
  const who = run?.node ?? run?.asking;
  const paid = run?.paid;
  const talking = !!paid || !!run?.before.length;

  /** Nobody types a question twice: one that got no answer is back in the field. */
  const first = async (q: string) => { (await ask(q)) || setOwn((now) => now || q); };
  const send = async () => {
    const q = own.trim();
    if (talking && !q) return;
    setOwn('');
    if (talking) (await follow(q)) || setOwn(q);
    else if (file) void ask(q || aboutIt);
    else void first(q || FIRST);
  };

  return (
    <div className="bar">
      {(run || error) && (
        <article className="bar__run" aria-live="polite" aria-busy={busy}>
          <button type="button" className="bar__x" onClick={() => { if (run) talks.fresh(); clear(); }} disabled={busy} aria-label="Close the answer">
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>
          </button>
          {run && (
            <>
              <div className="bar__talk" ref={words} tabIndex={0}>
              {run.before.map((t, i) => (
                <div className="bar__turn" key={i}>
                  <Asked q={t.q} as="h3" />
                  {t.file && <><FileName file={t.file} asked={t.q} /><WhatItRead file={t.file} asked={t.q} /></>}
                  <p><Words text={t.a} /></p>
                  <LookedUp answer={t.a} turns={run.before.slice(0, i + 1)} />
                  <Vouched by={run.vouched?.[run.also.length + i]} />
                  {i === 0 && <Also answers={run.also} asked={t} vouched={run.vouched} />}
                </div>
              ))}
              <Asked q={run.q} />
              {run.file && <><FileName file={run.file} asked={run.q} /><WhatItRead file={run.file} asked={run.q} /></>}
              <p className="bar__who">
                {run.opened
                  ? <span>Saved on {run.opened}. <Link href={`/address/${paid!.provider.address}`}>{paid!.provider.name}</Link> answered it</span>
                  : paid
                  ? <><span>Answered by <Link href={`/address/${paid.provider.address}`}>{paid.provider.name}</Link> in {(paid.totalMs / 1000).toFixed(1)} s</span>{!run.before.length && <button type="button" className="other" disabled={busy} onClick={() => void other()}>Ask another computer</button>}</>
                  : run.node
                    ? `Sealed to ${run.node.name}, answering, ${(elapsed / 1000).toFixed(1)} s`
                    : who ? (run.reading ? `Sealed. ${who.name} is reading it, ${(elapsed / 1000).toFixed(1)} s` : `Sealing it to ${who.name}`) : 'Picking a computer'}
              </p>
              <p className="bar__a">
                <Words text={run.text} live={busy} />
                {busy && <i aria-hidden="true" />}
              </p>
              {paid && <ReadOn pages={run.pages} />}
              {paid && <LookedUp answer={run.text} turns={[...run.before, run]} />}
              {run.opened && <Vouched by={run.vouched?.[run.also.length + run.before.length]} last />}
              {!run.before.length && <Also answers={run.also} asked={run} vouched={run.vouched} />}
              </div>
            </>
          )}
          {run?.opened && <Stays talks={talks} at="opened" />}
          {paid && !run?.opened && (
            <div className="bar__paid">
              <p>
                {paid.cost === null
                  ? <>Its payment goes out with the next answer. </>
                  : <><b className="num">${paid.cost}</b> went to {paid.outside ? 'a computer we don\u2019t run' : `${paid.provider.name}, a node we run`}. </>}
                {run?.also.length ? 'Each computer you asked opened its own copy, and none of them can see who asked.' : <>Only that computer could open your question{run?.file ? ' and the file' : ''}, and it can&apos;t see who asked.</>}
              </p>
              <Link href="/run" className="pill pill--gray">Get paid like this</Link>
              <a className="ghost" href={shareSealed(paid.outside)} title={SHARE_LEAVES_OUT} target="_blank" rel="noopener noreferrer">Share</a>
              <div className="saves"><SaveAnswer run={run!} /><SendAnswer run={run!} /><SaveTalk run={run!} /><MoveTalk run={run!} /></div>
              <Stays talks={talks} at="after" />
            </div>
          )}
          {error && <p className="bar__error" role="alert">{error}{place && <> <OpenThere place={place} className="other" /></>}{alone && <> <button type="button" className="other" disabled={busy} onClick={() => { setOwn(''); void handOver(); }}>Let another computer read the talk and go on</button></>}{dry && !!status?.keys?.length && <> <Link href="/key" className="other">Go on now with a key</Link></>}{held && <> <button type="button" className="other" disabled={busy} onClick={() => { setOwn(''); void askRest(); }}>Ask without it</button></>}</p>}
        </article>
      )}
      {!run && file && look && <article className="bar__run bar__kept"><KeptBack file={file} onChange={keepBack} onMonths={addMonths} onTurn={turnAround} open /></article>}
      {!run && (!error || file) && (
        <div className="bar__more">
          {file ? <FileName file={file} onRemove={removeFile} /> : <p>Free to ask, no account</p>}
          {!file && <div className="bar__qs">{[ABOUT_US, ...MORE].map((q) => <button key={q} type="button" disabled={off || busy} onClick={() => void first(q)}>{q}</button>)}</div>}
          {file && <button type="button" aria-expanded={look} onClick={() => setLook(!look)}>{look ? 'Done' : file.pair ? 'See what changed' : labs ? 'See what is outside the range' : bill ? 'See what to ask about' : statementOf(file) ? 'See what goes out by itself' : resumeOf(file) ? 'See its gaps' : rhythmOf(file) ? 'See who writes first' : keysOf(file) ? 'See what its keys open' : 'See what it reads'}</button>}
          {file && !look && moreAboutIt.map((q) => <button key={q} type="button" disabled={off || busy} onClick={() => void first(q)}>{q}</button>)}
        </div>
      )}
      <form
        className="bar__form"
        data-over={over || undefined}
        action="/try"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label className="sr" htmlFor="bar-prompt">Ask the network</label>
        <input id="bar-prompt" value={own} maxLength={400} autoComplete="off" enterKeyHint="send" placeholder={talking ? 'Ask a follow-up' : file ? aboutIt : FIRST} onChange={(e) => setOwn(e.target.value)} onPaste={talking ? undefined : paste} />
        {!talking && <AddFile onFiles={addFiles} disabled={off || busy} />}
        <button type="submit" className="pill" disabled={off || busy || (talking && !own.trim())}>
          Ask <Arrow />
        </button>
      </form>
      {!run && <Stays talks={talks} at="before" />}
      <p className="bar__foot">
        <span>
          {off
            ? 'The demo is offline right now.'
            : talking && who
              ? <>Goes only to <Link href={`/address/${who.address}`}>{who.name}</Link>, which heard the rest</>
            : next
              ? <>Next to answer: <Link href={`/address/${next.address}`}>{next.name}</Link><span className="bar__tail">, a computer we don&apos;t run</span></>
              : 'A real answer, paid on Solana. No account.'}
        </span>
        <span className="bar__ways">
          {!talking && !file && <span>Or bring <Link href="/contract">a contract</Link>, <Link href="/statement">a bank statement</Link>, <Link href="/blood-test">a blood test</Link>, <Link href="/chat">a chat</Link>, <Link href="/resume">your résumé</Link> or <Link href="/history">all you told ChatGPT</Link></span>}
          {!talking && <Link href="/try">Pick a model</Link>}
          <Link href="/app" className="onphone">Keep it on your phone</Link>
        </span>
        <span className="bar__sky">Sealed in this browser to the computer that answers, which reads it without seeing who asked. This site can&apos;t read it. <span>{!file ? 'The sky replays a test run.' : labs ? 'Only the tests and their numbers go.' : bill ? 'Only its charges go.' : `${staying(file.hidden).length ? `Names and numbers found in ${file.photo ? 'your photo go no further' : 'the file stay here'}.` : 'No names or numbers were found in the file.'}${isLong(leaving(file)) && !statementOf(file) ? ' The parts closest to your question go along.' : ''}`}</span></span>
      </p>
    </div>
  );
}

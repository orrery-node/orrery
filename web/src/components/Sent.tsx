'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ANSWER, answerIn, SHOWN, standsAs, type Stands } from '@/lib/answerlink';
import type { Talk } from '@/lib/talk';
import type { Vouch } from '@/lib/signedtalk';
import { SIGNED_TALK } from '@/data/signed';
import Vouched from './Vouched';
import Words from './Words';

type Came = { talk: Talk; vouched: Vouch[] };
/** What stands over it, and why the words aren't there when they aren't (lib/answerlink). */
const HEAD: Record<Stands, { lead: string; is: string; why?: string }> = {
  whole: { lead: 'Somebody sent you an answer.', is: 'Not a word was changed.' },
  part: { lead: 'Somebody sent you an answer.', is: 'Not a word was changed, but this isn\u2019t all of it.' },
  apart: { lead: 'Somebody sent you answers.', is: 'Not a word was changed, but they may be from different talks.' },
  question: { lead: 'The question was changed.', is: 'So this isn\u2019t shown.', why: 'A computer signed the answer in this link, and it was asked something else. Ask whoever sent it for the link they got.' },
  changed: { lead: 'Somebody changed the answer.', is: 'So it isn\u2019t shown.', why: 'The words in this link are not the ones the computer signed. Ask whoever sent it for the link they got.' },
  unsigned: { lead: 'Nobody signed this.', is: 'So it isn\u2019t shown.', why: 'Anybody could have written what is in this link.' },
  unread: { lead: 'The signature can\u2019t be checked', is: 'just now.', why: 'This page could not look up whose key it is. Load it again in a moment.' },
  unseen: { lead: 'There is something in this', is: 'that doesn\u2019t show.', why: 'The words have characters in them that nobody can see, or that turn the text around. What you read would not be all there is, so nothing is shown.' },
  unlisted: { lead: 'It was signed with a key', is: 'that isn\u2019t listed on Solana.', why: 'Nobody can say which computer that is, so the words aren\u2019t shown.' },
};

function Opened({ came }: { came: Came }) {
  const { turns } = came.talk, as = standsAs(came.vouched, turns), { lead, is, why } = HEAD[as], shown = SHOWN.has(as);
  return (
    <>
      <h1><span className="lead">{lead}</span> {is}</h1>
      {shown ? (
        <article className="sent" aria-label="What was sent to you">
          {turns.map((t, i) => (
            <section key={i}>
              <p className="sent__who">{came.vouched[i]?.less ? 'Somebody also asked' : i ? 'Then they asked' : 'Somebody asked'}</p>
              <h2>{t.q}</h2>
              <p className="sent__who">An AI model answered</p>
              <p className="sent__a"><Words text={t.a} /></p>
              <Vouched by={came.vouched[i]} last={i === turns.length - 1} />
            </section>
          ))}
        </article>
      ) : <p className="d-lead">{why}</p>}
      <div className="sent__go">
        {shown && <button type="button" className="pill" onClick={() => location.assign(`/try${location.hash}`)}>Ask a follow-up</button>}
        <Link href="/try" className={shown ? 'pill pill--gray' : 'pill'}>Ask your own question</Link>
        <p>Free, with no account. A question goes sealed to a computer that isn&apos;t told who asks.</p>
      </div>
    </>
  );
}

/** What stands on top of /answer: what somebody sent, for whoever opened their link, and what such a link is for everybody
 * else. The words stay in this browser. This site is asked for one thing, the key of the computer that answered. */
export default function Sent({ children }: { children: ReactNode }) {
  const [came, setCame] = useState<Came | 'cut' | 'reading' | null>(null), turn = useRef(0);
  const look = useCallback(async () => {
    const mine = ++turn.current;
    if (!location.hash.startsWith(ANSWER)) return setCame(null);
    setCame('reading');
    let now: Came | 'cut' = 'cut';
    try {
      const [talk, { vouchedFor }] = await Promise.all([answerIn(location.hash), import('@/lib/signedby')]);
      if (talk) now = { talk, vouched: await vouchedFor(talk) };
    } catch { /* it is no talk */ }
    if (turn.current === mine) { setCame(now); scrollTo(0, 0); }
  }, []);
  useEffect(() => {
    const now = () => void look();
    now();
    window.addEventListener('hashchange', now);
    return () => window.removeEventListener('hashchange', now);
  }, [look]);
  const example = async () => {
    const [{ talkOf }, { answerLink }] = await Promise.all([import('@/lib/talk'), import('@/lib/answerlink')]), link = await answerLink(talkOf(SIGNED_TALK)!, location.origin);
    if (link) location.hash = new URL(link).hash;
  };
  if (came === 'reading') return <><h1><span className="lead">Somebody sent you an answer.</span> Checking who signed it.</h1></>;
  if (came === 'cut') {
    return (
      <>
        <h1><span className="lead">This link can&apos;t be opened.</span> Part of it may be missing.</h1>
        <p className="d-lead">Ask whoever sent it to copy the whole link and send it once more.</p>
      </>
    );
  }
  return came ? <Opened came={came} /> : (
    <>
      {children}
      <div className="sent__go">
        <Link href="/try" className="pill">Ask something</Link>
        <button type="button" className="pill pill--gray" onClick={() => void example()}>Open one like it</button>
      </div>
    </>
  );
}

'use client';

import { useState } from 'react';
import { allOf, canLink } from '@/lib/answerlink';
import type { Run } from './useAsk';

/** Hands an answer to somebody else as a link, with the signature of the computer that gave it. Nothing is left with this
 * site: the words are in the link. */
export default function SendAnswer({ run }: { run: Run }) {
  /** The answer it was copied up to: with the next one the link is behind. */
  const [sent, setSent] = useState<{ upTo: string; copied?: true; link?: string } | null>(null), [trouble, setTrouble] = useState<string | null>(null), [making, setMaking] = useState(false);
  const all = [...run.before, { q: run.q, a: run.text, file: run.file, signed: run.signed }];
  if (!canLink(all)) return null;
  const send = async () => {
    if (making) return;
    setTrouble(null);
    setMaking(true);
    try {
      const [{ dayOf }, { talkOfRun }, { toSave }, { answerLink }] = await Promise.all([import('@/lib/talk'), import('@/lib/talkrun'), import('@/lib/signedby'), import('@/lib/answerlink')]);
      const talk = await toSave(talkOfRun(run, dayOf(new Date()))), link = canLink(talk.turns) ? await answerLink(talk, location.origin) : null;
      if (!link) return setTrouble('This one is too long for a link. Save the talk, and send the file.');
      if (matchMedia('(pointer: coarse)').matches && navigator.share) {
        const went = await navigator.share({ url: link }).then(() => 'yes', (e: Error) => (e.name === 'AbortError' ? 'closed' : 'refused'));
        if (went === 'yes') setSent({ upTo: run.text });
        if (went !== 'refused') return;
      }
      // A browser that may not copy gets the link to copy by hand.
      const copied = await navigator.clipboard.writeText(link).then(() => true, () => false);
      setSent({ upTo: run.text, ...(copied ? { copied } : { link }) });
    } catch {
      setTrouble('This browser can\u2019t make the link. Save the talk, and send the file.');
    } finally {
      setMaking(false);
    }
  };
  const now = sent?.upTo === run.text ? sent : null;
  return (
    <div className="sev__save sent__send">
      <button type="button" className="pill pill--gray" disabled={making} onClick={() => void send()}>{all.length > 1 ? `Send ${allOf(all.length)} answers as a link` : 'Send it as a link'}</button>
      <span className="sev__saved" role="status">
        {trouble ?? (now && <>{now.link ? <input className="sent__link" readOnly value={now.link} aria-label="The link" onFocus={(e) => e.target.select()} /> : now.copied && 'Copied. '}{all.length > 1 ? `This talk is in the link, ${allOf(all.length)} questions and answers` : 'Your question and the answer are in the link'}, and this site never gets them.</>)}
      </span>
    </div>
  );
}

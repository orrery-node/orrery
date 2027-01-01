'use client';

import { useState } from 'react';
import { canLink } from '@/lib/answerlink';
import type { Run } from './useAsk';

/** Hands an answer to somebody else as a link, with the signature of the computer that gave it. Nothing is left with this
 * site: the words are in the link. */
export default function SendAnswer({ run }: { run: Run }) {
  /** The answer it was copied up to: with the next one the link is behind. */
  const [sent, setSent] = useState<{ upTo: string; names: boolean; copied?: true; link?: string } | null>(null), [trouble, setTrouble] = useState<string | null>(null);
  if (!canLink([...run.before, run])) return null;
  const send = async () => {
    setTrouble(null);
    try {
      const [{ dayOf }, { talkOfRun }, { toSave }, { answerLink }] = await Promise.all([import('@/lib/talk'), import('@/lib/talkrun'), import('@/lib/signedby'), import('@/lib/answerlink')]);
      const talk = await toSave(talkOfRun(run, dayOf(new Date()))), link = canLink(talk.turns) ? await answerLink(talk, location.origin) : null;
      if (!link) return setTrouble('This one is too long for a link. Save the talk, and send the file.');
      const names = !!talk.names;
      if (matchMedia('(pointer: coarse)').matches && navigator.share) {
        const gone = await navigator.share({ url: link }).then(() => true, (e: Error) => { if (e.name !== 'AbortError') throw e; return false; });
        if (gone) setSent({ upTo: run.text, names });
      } else {
        // A browser that may not copy gets the link to copy by hand.
        const copied = await navigator.clipboard.writeText(link).then(() => true, () => false);
        setSent({ upTo: run.text, names, ...(copied ? { copied } : { link }) });
      }
    } catch {
      setTrouble('This browser can\u2019t make the link. Save the talk, and send the file.');
    }
  };
  const now = sent?.upTo === run.text ? sent : null;
  return (
    <div className="sev__save sent__send">
      <button type="button" className="pill pill--gray" onClick={() => void send()}>Send it as a link</button>
      <span className="sev__saved" role="status">
        {trouble ?? (now && <>{now.link ? <input className="sent__link" readOnly value={now.link} aria-label="The link" onFocus={(e) => e.target.select()} /> : now.copied && 'Copied. '}Your question and the answer are in the link{now.names && ', the real names too'}, and this site never gets them.</>)}
      </span>
    </div>
  );
}

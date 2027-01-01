'use client';

import { holdCard, holdFont, holdPost, paintHold } from '@/lib/holdcard';
import type { Step, TierNode } from '@/lib/holding';
import { pngOf, useShared } from './useShared';

/** What a holding gets, as a picture to post, made here in the browser. It shows the step that was reached and not the amount. */
export default function ShareHolding({ steps, nodes, amount, supply, ticker }: { steps: Step[]; nodes: TierNode[]; amount: number; supply: number; ticker: string }) {
  const card = holdCard(steps, nodes, amount, supply, ticker);
  const { is, share } = useShared(async () => {
    const sans = getComputedStyle(document.body).fontFamily, canvas = document.createElement('canvas');
    await document.fonts.load(holdFont(56, sans));
    canvas.width = card!.width;
    canvas.height = card!.height;
    paintHold(canvas.getContext('2d')!, card!, sans);
    return pngOf(canvas);
  }, 'my-orey.png');
  if (!card) return null;
  const post = `https://x.com/intent/post?${new URLSearchParams({ text: holdPost(steps, nodes, amount, supply, ticker) })}`;
  return (
    <div className="hold__show">
      <button type="button" className="pill" disabled={is === 'making'} onClick={() => void share()}>Show what yours gets you</button>
      <p role="status">
        {is === 'copied' && <>Copied. It shows the step you reached and not the number you typed. <a href={post} target="_blank" rel="noopener noreferrer">Paste it into a post on X</a></>}
        {is === 'saved' && <>Saved. It shows the step you reached and not the number you typed. <a href={post} target="_blank" rel="noopener noreferrer">Attach it to a post on X</a></>}
        {is === 'failed' && <>This browser can&rsquo;t draw it. A screenshot works too.</>}
      </p>
    </div>
  );
}

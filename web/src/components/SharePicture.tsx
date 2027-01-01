'use client';

import type { Drawn } from '@/lib/draw';
import { cardOf, LETTER, paintCard } from '@/lib/drawcard';
import { pngOf, useShared } from './useShared';

/** The post opened beside it. What was asked for is not in it. */
const POST = `https://x.com/intent/post?${new URLSearchParams({ text: 'Left is the picture I asked for. Right is what the site that carried it was handed.\n\nPrivate AI on Solana, no account: orrerynode.com/draw\n\n@OrreryNode' })}`;

/** The picture, turning halfway into what this site was handed for it, made here in the browser. */
export default function SharePicture({ of }: { of: Drawn & { url: string; box: string } }) {
  const { is, share } = useShared(async () => {
    const img = new Image();
    img.src = of.url;
    const sans = getComputedStyle(document.body).fontFamily, mono = getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace';
    await Promise.all([img.decode(), document.fonts.load(`500 ${LETTER}px ${mono}`), document.fonts.load(`500 24px ${sans}`)]);
    const canvas = document.createElement('canvas'), on = canvas.getContext('2d')!;
    on.font = `500 ${LETTER}px ${mono}`;
    const card = cardOf({ width: img.naturalWidth, height: img.naturalHeight, box: of.box, model: of.model }, on.measureText('A').width);
    canvas.width = card.width;
    canvas.height = card.height;
    const small = Object.assign(document.createElement('canvas'), { width: card.cols, height: card.rows });
    paintCard(on, small.getContext('2d')!, card, img, sans, mono);
    return pngOf(canvas);
  }, 'orrery-picture.png');
  return (
    <>
      <button type="button" className="pill" disabled={is === 'making'} onClick={() => void share()}>Share it</button>
      <p className="drw__shared" role="status">
        {is === 'copied' && <>Copied, half picture and half what this site saw. Your words aren&rsquo;t on it, and only the computer that drew it would know it again. <a href={POST} target="_blank" rel="noopener noreferrer">Paste it into a post on X</a></>}
        {is === 'saved' && <>Saved, half picture and half what this site saw. Your words aren&rsquo;t on it, and only the computer that drew it would know it again. <a href={POST} target="_blank" rel="noopener noreferrer">Attach it to a post on X</a></>}
        {is === 'failed' && <>This browser can&rsquo;t put the two together. Save it, or take a screenshot.</>}
      </p>
    </>
  );
}

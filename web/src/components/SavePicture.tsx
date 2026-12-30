'use client';

import { askedOf } from '@/lib/notes';
import { useState } from 'react';
import { NAME } from '@/brand';
import { shareSealed } from '@/lib/live';
import { FONT, names, onePicture, paint, picture, type Answer } from '@/lib/picture';
import type { Run } from './useAsk';

/** The post opened beside a saved picture. It says nothing of the question: the picture does, for whoever attaches it. */
const POST = `https://x.com/intent/post?${new URLSearchParams({ text: 'I put one question to several AI models at once on @OrreryNode. No account.\n\norrerynode.com/models' })}`;

/** Draws the question and its answers into a picture, here in the browser. A phone offers it to its other apps; a computer
 * saves it. */
export default function SavePicture({ question, answers, where = 'Asked with no account at orrerynode.com/models', post = POST }: { question: string; answers: Answer[]; where?: string; post?: string }) {
  const [is, setIs] = useState<'saved' | 'failed' | null>(null);
  const save = async () => {
    try {
      const canvas = document.createElement('canvas'), on = canvas.getContext('2d')!, family = getComputedStyle(document.body).fontFamily;
      const p = picture(question, answers, (text, size, weight) => {
        on.font = FONT(size, weight, family);
        return on.measureText(text).width;
      }, where, NAME);
      canvas.width = p.width;
      canvas.height = p.height;
      paint(on, p, family);
      const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
      if (!png) throw new Error('no picture');
      const file = new File([png], 'answers.png', { type: 'image/png' });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] }).catch((e: Error) => { if (e.name !== 'AbortError') throw e; });
        return;
      }
      const url = URL.createObjectURL(png);
      Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setIs('saved');
    } catch {
      setIs('failed');
    }
  };
  return (
    <div className="sev__save">
      <button type="button" className="pill" onClick={() => void save()}>Save as a picture</button>
      <span className="sev__saved" role="status">
        {is === 'saved' && <>Saved. <a href={post} target="_blank" rel="noopener noreferrer">Post it on X</a></>}
        {is === 'failed' && <>This browser can&apos;t draw it. A screenshot works too.</>}
      </span>
    </div>
  );
}

/** The same for the answer on /try and on the first screen. Names that stayed in the browser stay out of the picture too,
 * until whoever asked puts them in. */
export function SaveAnswer({ run }: { run: Run }) {
  const [real, setReal] = useState(false), paid = run.paid!, hidden = (run.file ?? run.before.find((t) => t.file)?.file)?.hidden;
  return (
    <div className="save1">
      <SavePicture key={String(real)} {...onePicture(askedOf(run.q).q, { model: paid.model, text: run.text }, hidden, real)} post={shareSealed(paid.outside)} />
      {names(askedOf(run.q).q, run.text, hidden).length > 0 && <label><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} />With the real names in it</label>}
    </div>
  );
}

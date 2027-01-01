'use client';

import { useState } from 'react';

/** Hands a picture made in this tab to whoever wants to post it. A phone offers it to its other apps; a computer copies it, ready to
 * paste, or saves it where copying is refused. */
export function useShared(make: () => Promise<Blob>, name: string) {
  const [is, setIs] = useState<'making' | 'copied' | 'saved' | 'failed' | null>(null);
  const save = (png: Blob) => {
    const url = URL.createObjectURL(png);
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setIs('saved');
  };
  const share = async () => {
    setIs('making');
    const png = make();
    try {
      if (matchMedia('(pointer: coarse)').matches) {
        const file = new File([await png], name, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] }).catch((e: Error) => { if (e.name !== 'AbortError') throw e; });
          return setIs(null);
        }
        return save(await png);
      }
      // The promise goes in as it is: a browser that asks for the copy inside the press itself refuses one that comes later.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(() => setIs('copied'), async () => save(await png));
    } catch {
      setIs('failed');
    }
  };
  return { is, share };
}

export async function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!png) throw new Error('no picture');
  return png;
}

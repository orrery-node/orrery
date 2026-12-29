'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import type { Run } from './useAsk';

/** Keeps the talk as a file on the computer it was had on: this site has nothing to keep. A phone offers it to its other
 * apps, where "Save to Files" is; a computer saves it. */
export default function SaveTalk({ run }: { run: Run }) {
  /** The answer it was saved up to: with the next one the file is behind. */
  const [saved, setSaved] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const save = async () => {
    try {
      const [{ dayOf, talkName, talkText }, { talkOfRun }, { toSave }] = await Promise.all([import('@/lib/talk'), import('@/lib/talkrun'), import('@/lib/signedby')]), now = new Date(), file = new File([talkText(await toSave(talkOfRun(run, dayOf(now))))], talkName(now), { type: 'text/plain' });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        const gone = await navigator.share({ files: [file] }).then(() => true, (e: Error) => { if (e.name !== 'AbortError') throw e; return false; });
        if (!gone) return;
      } else {
        const url = URL.createObjectURL(file);
        Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      setFailed(false);
      setSaved(run.text);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="sev__save">
      <button type="button" className="pill pill--gray" onClick={() => void save()}>Save the talk</button>
      <span className="sev__saved" role="status">
        {failed ? 'This browser can\u2019t save it. Copying the words works too.' : saved === run.text && <>Saved. Open it here another day and it goes on.{run.signed && <> Whoever you give it to can <Link href="/signed">see that nobody changed it</Link>.</>}</>}
      </span>
    </div>
  );
}

/** The way back in, for whoever has such a file. */
export function OpenTalk({ onFile, disabled }: { onFile: (f: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="ask__open" disabled={disabled} onClick={() => input.current?.click()}>Open a saved talk</button>
      <input ref={input} type="file" accept=".txt,text/plain" hidden aria-label="The saved talk" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    </>
  );
}

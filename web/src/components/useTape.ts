'use client';

import { useEffect, useRef, useState } from 'react';
import { alone } from '@/lib/aloud';
import { MOST_SECONDS, records, tape, writeDown, type Taped, type Tape } from '@/lib/hear';

const WHY: Record<Exclude<Taped['why'], 'done' | 'long'>, string> = {
  refused: 'This page may not use the microphone. Your browser\u2019s settings for this site can change that.',
  'no-mic': 'No microphone was found.',
  failed: 'Your browser could not record that. You can press the microphone again, or type it.',
};

/** Somebody has said yes to a computer of the network hearing them. It holds for as long as the page is open. */
let agreed = false;
export const hasAgreed = () => agreed;

/** A question said out loud, recorded here and written down by a computer of the network (lib/hear). The words go into the
 * field as they come. `end` says what became of it, and which words are in the field now. */
export function useTape(value: string, set: (v: string) => void, most: number, end: (says: string | null, heard: string) => void) {
  const [can, setCan] = useState(false), [at, setAt] = useState<'idle' | 'opening' | 'taping' | 'writing'>('idle'), [by, setBy] = useState('');
  const on = useRef<Tape | null>(null), sent = useRef<AbortController | null>(null), away = useRef(false);
  /** The microphone goes off, and nothing of it is kept. What is being written down already goes on. */
  const drop = () => on.current?.drop();
  useEffect(() => {
    away.current = false;
    setCan(records(window));
    return () => { away.current = true; drop(); sent.current?.abort(); };
  }, []);

  const start = () => {
    agreed = true;
    const before = value.trim(), whole = (line: string) => (before && line ? `${before} ${line}` : line || before);
    const over = (says: string | null, heard = '') => { if (away.current) return; setAt('idle'); end(says, heard); };
    setBy('');
    setAt('opening');
    const t = tape(window, {
      open: () => setAt('taping'),
      end: async (got) => {
        free();
        on.current = null;
        if (!('samples' in got)) return over(WHY[got.why]);
        const go = sent.current = new AbortController();
        setAt('writing');
        try {
          const { text, had } = await writeDown(got.samples, (e) => { if (!go.signal.aborted) { setBy(e.name); set(whole(e.text).slice(0, most)); } }, (url, init) => fetch(url, init), go.signal);
          go.signal.throwIfAborted();
          const all = whole(text), now = all.slice(0, most);
          set(now);
          over(`${had.join(' and ')} heard you and wrote this down.${got.why === 'long' ? ` ${MOST_SECONDS} seconds is as long as one recording gets.` : ''}${all.length > most ? ` A question has room for ${most} letters.` : ''} Read it through, then press Ask.`, now);
        } catch (e) {
          if (go.signal.aborted) return over(null);
          set(before);
          over((e as Error).message);
        }
      },
    });
    const free = alone(() => on.current?.drop());
    on.current = { stop: t.stop, drop: () => { on.current = null; free(); t.drop(); if (!away.current) setAt('idle'); } };
  };
  return { can, at, by, start, stop: () => on.current?.stop(), drop, /** Somebody types or asks: no words from here come any more. */ typed: () => { drop(); sent.current?.abort(); } };
}

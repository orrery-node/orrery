'use client';

import { useEffect, useRef, useState } from 'react';
import { alone } from '@/lib/aloud';
import { MOST_SECONDS, records, tape, writeDown, type Taped, type Tape } from '@/lib/hear';
import type { Listener } from '@/lib/passon';

const WHY: Record<Exclude<Taped['why'], 'done' | 'long'>, string> = {
  refused: 'This page may not use the microphone. Your browser\u2019s settings for this site can change that.',
  'no-mic': 'No microphone was found.',
  failed: 'Your browser could not record that. You can press the microphone again, or type it.',
  cut: 'The microphone went off by itself, so nothing was sent.',
};

/** The computer somebody has said yes to. It holds for that one, and for as long as the page is open. */
let agreed = '';
const PRESSED = 'pressed';

/** A question said out loud, recorded here and written down by a computer of the network (lib/hear). The words go into the
 * field as they come. `given` is who can listen, as the page knew it when it was opened. `end` says what became of it, and
 * which words are in the field now. */
export function useTape(value: string, set: (v: string) => void, most: number, given: Listener | undefined, end: (says: string | null, heard: string) => void) {
  const [can, setCan] = useState(false), [at, setAt] = useState<'idle' | 'opening' | 'taping' | 'writing'>('idle'), [now, setNow] = useState<Listener | null | undefined>(), [by, setBy] = useState('');
  const on = useRef<Tape | null>(null), sent = useRef<AbortController | null>(null), away = useRef(false), far = now === undefined ? given ?? null : now;
  /** The microphone goes off, and nothing of it is kept. What is being written down already goes on. */
  const drop = () => on.current?.drop();
  useEffect(() => {
    away.current = false;
    setCan(records(window));
    return () => { away.current = true; drop(); sent.current?.abort(); };
  }, []);
  useEffect(() => setNow(undefined), [given]);
  /** Whoever was named could not do it: who can now? Nobody hears anything before a yes to that one. */
  const again = () => void fetch('/api/try?still=1').then((r) => r.json()).then((s: { hears?: Listener }) => { if (!away.current) setNow(s.hears ?? null); }, () => undefined);

  const start = () => {
    if (!far) return;
    const to = far, before = value.trim(), whole = (line: string) => (before && line ? `${before} ${line}` : line || before);
    agreed = to.address;
    const over = (says: string | null, heard = '') => { if (away.current) return; setAt('idle'); end(says, heard); };
    setBy('');
    setAt('opening');
    const t = tape(window, {
      open: () => setAt('taping'),
      end: async (got) => {
        free();
        on.current = null;
        if (!('samples' in got)) return over(WHY[got.why]);
        const go = sent.current = new AbortController(), had: string[] = [];
        setAt('writing');
        try {
          const { text, cut } = await writeDown(got.samples, to, (line) => { if (!go.signal.aborted) { setBy(to.name); set(whole(line).slice(0, most)); } }, (url, init) => fetch(url, init), go.signal, had);
          go.signal.throwIfAborted();
          const all = whole(text), now = all.slice(0, most);
          set(now);
          if (!text) return over(`${to.name} heard ${cut ? 'you and did not get to writing it down' : 'no words in that'}. You can press the microphone again.`);
          over(`${to.name} heard you and wrote ${cut ? 'the beginning of it' : 'this'} down.${got.why === 'long' ? ` ${MOST_SECONDS} seconds is as long as one recording gets.` : ''}${all.length > most ? ` A question has room for ${most} letters.` : ''} Read it through, then press Ask.`, now);
        } catch (e) {
          // It may have come as far as that computer, and then it says so.
          const heard = had.length ? ` ${to.name} may have heard you.` : '';
          if (!go.signal.aborted || go.signal.reason === PRESSED) set(before);
          if (go.signal.aborted) return over(heard ? `That was stopped.${heard}` : null);
          again();
          over(`${e instanceof TypeError ? 'The connection broke off.' : (e as Error).message}${heard}`);
        }
      },
    });
    const free = alone(() => on.current?.drop());
    on.current = { stop: t.stop, drop: () => { on.current = null; free(); t.drop(); if (!away.current) setAt('idle'); } };
  };
  return {
    can, at, by, far, start, drop,
    /** Whether somebody has said yes to the computer that would listen now. */ agreed: () => !!far && agreed === far.address,
    stop: () => on.current?.stop(),
    /** Somebody has thought better of it while it is being written down. */ never: () => sent.current?.abort(PRESSED),
    /** Somebody types or asks: no words from here come any more. */ typed: () => { drop(); sent.current?.abort(); },
  };
}

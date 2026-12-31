'use client';

import { useEffect, useRef, useState } from 'react';
import { alone } from '@/lib/aloud';
import { MOST_SECONDS, QUIET, records, tape, writeDown, type Taped, type Tape } from '@/lib/hear';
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
/** A second tap on the way out of the first one doesn't throw away what was said. */
const TAP_MS = 1_000;

/** A question said out loud, recorded here and written down by a computer of the network (lib/hear). The words go into the
 * field as they come. `given` is who can listen, as the page knew it when it was opened. `end` says what became of it, and
 * which words are in the field now. */
export function useTape(value: string, set: (v: string) => void, most: number, given: Listener | undefined, end: (says: string | null, heard: string) => void) {
  const [can, setCan] = useState(false), [at, setAt] = useState<'idle' | 'opening' | 'taping' | 'writing'>('idle'), [now, setNow] = useState<Listener | null | undefined>(), [to, setTo] = useState('');
  const on = useRef<Tape | null>(null), sent = useRef<AbortController | null>(null), away = useRef(false), off = useRef(0), through = useRef(false), ever = useRef(false), far = now === undefined ? given ?? null : now;
  if (far) ever.current = true;
  /** The microphone goes off, and nothing of it is kept. Once somebody is through, what they said still goes its way. */
  const drop = () => { if (!through.current) on.current?.drop(); };
  useEffect(() => {
    away.current = false;
    setCan(records(window));
    return () => { away.current = true; on.current?.drop(); sent.current?.abort(); };
  }, []);
  useEffect(() => setNow(undefined), [given]);
  /** Who can listen now, asked when whoever was named could not do it. Throws when this site can't be asked. */
  const look = async (): Promise<Listener | null> => {
    const r = await fetch('/api/try?still=1', { signal: AbortSignal.timeout(8_000) });
    if (!r.ok) throw new Error(`${r.status}`);
    const { hears = null } = (await r.json()) as { hears?: Listener };
    if (!away.current) setNow(hears);
    return hears;
  };
  /** The microphone is off from here on, whether somebody pressed or the time was up. */
  const writing = () => { through.current = true; off.current = performance.now(); setAt('writing'); };

  const start = (by: Listener) => {
    const before = value.trim(), whole = (line: string) => (before && line ? `${before} ${line}` : line || before);
    agreed = by.address;
    through.current = false;
    const over = (says: string | null, heard = '') => { if (away.current) return; setAt('idle'); end(says, heard); };
    setTo(by.name);
    setAt('opening');
    const t = tape(window, {
      open: () => setAt('taping'),
      end: async (got) => {
        free();
        on.current = null;
        if (!('samples' in got)) return over(WHY[got.why]);
        const go = sent.current = new AbortController(), had: string[] = [];
        if (got.why === 'long') writing();
        try {
          const { text, cut } = await writeDown(got.samples, by, (line) => { if (!go.signal.aborted) set(whole(line).slice(0, most)); }, (url, init) => fetch(url, init), go.signal, had);
          go.signal.throwIfAborted();
          const all = whole(text), now = all.slice(0, most);
          set(now);
          if (!text) return over(`${by.name} heard ${cut ? 'you and did not get to writing it down' : 'no words in that'}. You can press the microphone again.`);
          over(`${by.name} heard you and wrote ${cut ? 'the beginning of it' : 'this'} down.${got.why === 'long' ? ` ${MOST_SECONDS} seconds is as long as one recording gets.` : ''}${all.length > most ? ` A question has room for ${most} letters.` : ''} Read it through, then press Ask.`, now);
        } catch (e) {
          // It may have come as far as that computer, and then it says so.
          const heard = had.length ? ` ${by.name} may have heard you.` : '', pressed = go.signal.reason === PRESSED;
          if (!go.signal.aborted || pressed) set(before);
          if (go.signal.aborted) return over(heard ? `That was stopped.${heard}` : pressed ? STOPPED : null);
          const line = e instanceof TypeError, why = line ? 'The connection broke off.' : (e as Error).message;
          if (!line && why !== QUIET) setNow(null);
          over(`${why}${heard}`);
        }
      },
    });
    const free = alone(drop);
    on.current = { stop: () => { writing(); t.stop(); }, drop: () => { on.current = null; free(); t.drop(); if (!away.current) setAt('idle'); } };
  };
  return {
    can, at, to, far, look, start, drop,
    /** There is somebody who listens, or there was a moment ago. */ ever: ever.current,
    /** Whether somebody has said yes to this computer. */ agreed: (l: Listener) => agreed === l.address,
    /** The next one is asked about again, whoever it is. */ forget: () => { agreed = ''; },
    stop: () => on.current?.stop(),
    /** Somebody has thought better of it while it is being written down. */
    never: () => {
      if (performance.now() - off.current < TAP_MS) return;
      if (!on.current) return sent.current?.abort(PRESSED);
      on.current.drop();
      end(STOPPED, '');
    },
    /** Somebody types or asks: no words from here come any more. */ typed: () => { on.current?.drop(); sent.current?.abort(); },
  };
}
const STOPPED = 'That was stopped, and nothing was sent.';

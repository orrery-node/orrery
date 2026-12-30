'use client';

import { useEffect, useRef, useState } from 'react';
import { earOf, getLanguage, hears, listen, nameOf, type Ended, type Hears } from '@/lib/aloud';

const SAYS: Record<Ended, string | null> = {
  done: null,
  quiet: null,
  nothing: 'Nothing was heard.',
  refused: 'This page may not use the microphone. Your browser\u2019s settings for this site can change that.',
  'no-mic': 'No microphone was found.',
  failed: 'Your browser stopped writing it down.',
};

/** What this browser can do, once somebody has pressed. Not before: a few browsers built on Chrome have the names for this and
 * nothing behind them, and there the question alone can bring the page down. */
let known: Hears | null = null;

/** A question said out loud goes into the field as it is written down, and waits there for a press. The button is there in a
 * browser that can be told to do that on the device itself, and in no other. */
export function useMic(value: string, set: (v: string) => void, { most = 400, off = false }: { most?: number; off?: boolean } = {}) {
  const [can, setCan] = useState(false), [lang, setLang] = useState(''), [at, setAt] = useState<'idle' | 'looking' | 'ask' | 'getting' | 'on'>('idle'), [says, setSays] = useState<string | null>(null), [heard, setHeard] = useState('');
  const stop = useRef<(() => void) | null>(null), mine = useRef(new Set<string>());

  useEffect(() => { setCan(!!earOf(window)); return () => stop.current?.(); }, []);

  const start = (h: Hears) => {
    const before = value.trim();
    // What this put into the field itself. Anything else in it was typed.
    mine.current = new Set([value]);
    setSays(null);
    setAt('on');
    stop.current = listen(window, h, {
      words: (line) => {
        const all = before ? `${before} ${line}` : line;
        mine.current.add(all.slice(0, most));
        set(all.slice(0, most));
        setHeard(all.slice(0, most));
        if (all.length > most) { stop.current?.(); setSays(`That is as long as a question gets here: ${most} letters.`); }
      },
      end: (why) => { stop.current = null; setAt('idle'); setSays(SAYS[why]); },
    });
  };
  const press = async () => {
    if (at === 'on') return stop.current?.();
    if (at === 'ask') return setAt('idle');
    if (at !== 'idle') return;
    setSays(null);
    if (!known) {
      setAt('looking');
      known = await hears(window, navigator.languages);
      setAt('idle');
    }
    if (!known) return setSays('Your browser can\u2019t write down your language on this device, so the microphone stays off.');
    setLang(nameOf(known.lang));
    if (known.here) start(known);
    else setAt('ask');
  };
  const get = async () => {
    setAt('getting');
    const ok = await getLanguage(window, known!);
    if (ok) known = await hears(window, navigator.languages);
    setAt('idle');
    // The microphone goes on with a press of its own and not by itself once a download is through.
    setSays(ok && known?.here ? `${lang} is on this device now. Press the microphone and speak.` : `Your browser didn\u2019t get ${lang}. You can try again later.`);
  };

  // Whoever types, asks or turns to another tab is not speaking to this page.
  useEffect(() => { if (at === 'on' && (off || !mine.current.has(value))) stop.current?.(); }, [at, off, value]);
  useEffect(() => {
    if (at !== 'on') return;
    const away = () => { if (document.hidden) stop.current?.(); };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, [at]);

  return {
    button: can && (
      <button type="button" className="att__add mic" aria-pressed={at === 'on'} aria-label={at === 'on' ? 'Stop listening' : 'Say it out loud'} title={at === 'on' ? 'Stop listening' : 'Say it out loud. This device writes it down, and your voice stays on it'} disabled={off || at === 'looking' || at === 'getting'} onClick={() => void press()}>
        {at === 'on'
          ? <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="8" height="8" rx="1.5" /></svg>
          : <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="7.5" y="2.5" width="5" height="9" rx="2.5" /><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" /></svg>}
      </button>
    ),
    line: can && (
      <div className="mic__says" role="status">
        {/* The field is one line. What was heard is shown whole, so that a wrong word is seen before it is asked. Whoever has the page read to them hears it from the field. */}
        {heard && heard === value && <p className="mic__heard" aria-hidden="true">{heard}</p>}
        {at === 'on' ? <p>Listening. This device writes it down, and your voice stays on it.</p>
          : at === 'getting' ? <p>Your browser is getting {lang}. That happens once.</p>
          : at === 'ask' ? (
            <>
              <p>Your browser can write down what you say on this device, so your voice never leaves it. For that it needs {lang}, once, from whoever makes your browser.</p>
              <div className="notes__do">
                <button type="button" className="pill" onClick={() => void get()}>Get {lang}</button>
                <button type="button" className="pill pill--gray" onClick={() => setAt('idle')}>Not now</button>
              </div>
            </>
          ) : says && <p>{says}</p>}
      </div>
    ),
  };
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { earOf, getLanguage, hears, listen, nameOf, type Ended, type Hears, type Listening } from '@/lib/aloud';

const OFF = 'The microphone is off. Read it through, then press Ask.';
const SAYS: Record<Ended, string> = {
  done: OFF,
  quiet: OFF,
  nothing: 'Nothing was heard, and the microphone is off.',
  refused: 'This page may not use the microphone. Your browser\u2019s settings for this site can change that.',
  'no-mic': 'No microphone was found.',
  failed: 'Your browser stopped writing it down. You can press the microphone again.',
};
const CANT = 'Your browser can\u2019t write down your language on this device, so the microphone stays off.';

/** What this browser can do, once somebody has pressed. Not before: a few browsers built on Chrome have the names for this and
 * nothing behind them, and there the question alone can bring the page down. */
let known: Hears | 'nothing' | null = null;

/** A question said out loud goes into the field as it is written down, and waits there for a press. The button is there in a
 * browser that has a way to do that on the device itself. Where it then turns out that it can't, the microphone never goes on. */
export function useMic(value: string, set: (v: string) => void, { most = 400, off = false }: { most?: number; off?: boolean } = {}) {
  const [can, setCan] = useState(false), [lang, setLang] = useState(''), [at, setAt] = useState<'idle' | 'looking' | 'ask' | 'getting' | 'opening' | 'on'>('idle'), [says, setSays] = useState<string | null>(null), [heard, setHeard] = useState('');
  const ear = useRef<Listening | null>(null), away = useRef(false), button = useRef<HTMLButtonElement>(null), blocked = useRef(off);
  blocked.current = off;

  useEffect(() => {
    away.current = false;
    setCan(!!earOf(window) && known !== 'nothing');
    return () => { away.current = true; ear.current?.drop(); };
  }, []);
  /** Whoever types, asks, goes elsewhere on the page or turns to another tab is not speaking to this field. */
  const typed = () => ear.current?.drop();
  useEffect(() => { if (off) { typed(); setHeard(''); setSays(null); setAt((x) => (x === 'ask' ? 'idle' : x)); } }, [off]);
  useEffect(() => {
    const hidden = () => { if (document.hidden) typed(); };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);

  const start = (h: Hears) => {
    const before = value.trim();
    setHeard('');
    setAt('opening');
    // A browser may end it before this has come back.
    let ended = false;
    const l = listen(window, h, {
      open: () => setAt('on'),
      words: (line) => {
        const all = before ? `${before} ${line}` : line;
        set(all.slice(0, most));
        setHeard(all.slice(0, most));
        if (all.length > most) { ear.current?.drop(); setSays(`That is as long as a question gets here: ${most} letters. The microphone is off.`); }
      },
      end: (why) => {
        ended = true;
        ear.current = null;
        // It said it could, and then it didn't: ask it again next time.
        if (why === 'failed') known = null;
        if (away.current) return;
        setAt('idle');
        setSays(SAYS[why]);
      },
    });
    ear.current = ended ? null : l;
  };
  const press = async () => {
    if (at === 'on' || at === 'opening') return ear.current?.stop();
    if (at === 'ask') return setAt('idle');
    if (at !== 'idle') return;
    setSays(null);
    if (!known) {
      setAt('looking');
      known = (await hears(window, navigator.languages)) ?? 'nothing';
      if (away.current) return;
      setAt('idle');
    }
    if (known === 'nothing') {
      setCan(false);
      setSays(CANT);
      return button.current?.form?.querySelector('input')?.focus();
    }
    // A moment has gone by. Somebody who has asked or left in the meantime is not speaking.
    if (blocked.current || document.hidden) return;
    setLang(nameOf(known.lang));
    if (known.here) start(known);
    else setAt('ask');
  };
  const get = async () => {
    setAt('getting');
    button.current?.focus();
    const ok = known !== 'nothing' && !!known && (await getLanguage(window, known)), now = ok ? await hears(window, navigator.languages) : null;
    if (now) known = now;
    if (away.current) return;
    setAt('idle');
    // The microphone goes on with a press of its own and not by itself once a download is through.
    setSays(now?.here ? `${lang} is on this device now. Press the microphone and speak.` : `Your browser didn\u2019t get ${lang}. You can try again later.`);
  };

  const on = at === 'on' || at === 'opening', waits = at === 'looking' || at === 'getting', shown = heard && heard === value ? heard : '';
  return {
    typed,
    button: can && (
      // While it looks or fetches it keeps the focus it was pressed with, so it isn't switched off.
      <button ref={button} type="button" className="att__add mic" data-on={on || undefined} aria-disabled={waits || undefined} aria-label={on ? 'Stop listening' : 'Say it out loud'} title={on ? 'Stop listening' : 'Say it out loud. Your browser writes it down on this device'} disabled={off} onClick={() => void press()}>
        {on
          ? <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="8" height="8" rx="1.5" /></svg>
          : <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="7.5" y="2.5" width="5" height="9" rx="2.5" /><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" /></svg>}
      </button>
    ),
    line: (can || says) && (
      <div className="mic__says">
        {/* The field is one line. What was heard is shown whole, so that a wrong word is seen before it is asked. */}
        {shown && <p className="mic__heard" aria-hidden="true">{shown}</p>}
        <div role="status">
          {at === 'opening' ? <p>One moment. Your browser may ask you for the microphone.</p>
            : at === 'on' ? <p>Listening for {lang}. Your browser writes it down on this device.</p>
            : at === 'getting' ? <p>Your browser is getting {lang}. That happens once.</p>
            : says && at === 'idle' ? <p>{shown && <span className="sr">Heard: {shown} </span>}{says}</p> : null}
        </div>
        {at === 'ask' && (
          <>
            <p>Your browser can write down what you say on this device, and your voice doesn&apos;t have to leave it. For that it needs {lang}, once, from whoever makes your browser.</p>
            <div className="notes__do">
              <button type="button" className="pill" autoFocus onClick={() => void get()}>Get {lang}</button>
              <button type="button" className="pill pill--gray" onClick={() => { setAt('idle'); button.current?.focus(); }}>Not now</button>
            </div>
          </>
        )}
      </div>
    ),
  };
}

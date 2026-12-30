'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { Listener } from '@/lib/passon';
import { earOf, getLanguage, hears, listen, nameOf, type Ended, type Hears, type Listening } from '@/lib/aloud';
import { MOST_SECONDS } from '@/lib/hear';
import { hasAgreed, useTape } from './useTape';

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
 * browser that has a way to do that on the device itself. Where it then turns out that it can't, or where there is none, as on
 * most phones, a computer of the network can listen (`far`): it gets a sealed recording once somebody has said yes to that,
 * and writes the words back into the field (useTape). Without one the microphone never goes on. */
export function useMic(value: string, set: (v: string) => void, { most = 400, off = false, far }: { most?: number; off?: boolean; far?: Listener } = {}) {
  const [can, setCan] = useState(false), [lang, setLang] = useState(''), [at, setAt] = useState<'idle' | 'looking' | 'ask' | 'getting' | 'opening' | 'on' | 'far'>('idle'), [says, setSays] = useState<string | null>(null), [heard, setHeard] = useState('');
  const ear = useRef<Listening | null>(null), away = useRef(false), button = useRef<HTMLButtonElement>(null), fetchIt = useRef<HTMLButtonElement>(null), blocked = useRef(off), changed = useRef(0), why = useId(), yes = useRef<HTMLButtonElement>(null);
  const tape = useTape(value, set, most, (says, words) => { setSays(says); setHeard(words); }), way = !!far && tape.can;
  blocked.current = off;

  useEffect(() => {
    away.current = false;
    setCan(!!earOf(window) && known !== 'nothing');
    return () => { away.current = true; ear.current?.drop(); };
  }, []);
  /** Whoever types, asks, goes elsewhere on the page or turns to another tab is not speaking to this field. */
  const gone = () => { changed.current++; ear.current?.drop(); tape.drop(); };
  const typed = () => { gone(); tape.typed(); };
  useEffect(() => { if (off) { typed(); setHeard(''); setSays(null); setAt((x) => (x === 'ask' || x === 'far' ? 'idle' : x)); } }, [off]);
  useEffect(() => {
    // What is being written down already may arrive while somebody looks at something else.
    const hidden = () => { if (document.hidden) gone(); };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);

  // The question whether to go on is where the keyboard is, unless somebody has gone on to something else.
  useEffect(() => { if (document.activeElement === button.current) (at === 'ask' ? fetchIt : at === 'far' ? yes : null)?.current?.focus(); }, [at]);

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
  const record = () => { setAt('idle'); setSays(null); setHeard(''); button.current?.focus(); tape.start(); };
  const press = async () => {
    if (tape.at === 'taping') return tape.stop();
    if (tape.at === 'opening') return tape.drop();
    if (tape.at !== 'idle') return;
    if (at === 'on' || at === 'opening') return ear.current?.stop();
    if (at === 'ask' || at === 'far') return setAt('idle');
    if (at !== 'idle') return;
    setSays(null);
    const other = () => (hasAgreed() ? record() : setAt('far'));
    if (!earOf(window)) return other();
    if (!known) {
      setAt('looking');
      const was = changed.current;
      try { known = (await hears(window, navigator.languages)) ?? 'nothing'; } catch { /* No answer this time. */ }
      if (away.current) return;
      setAt('idle');
      if (!known) return setSays(SAYS.failed);
      // A moment has gone by. Somebody who has typed, asked or left in the meantime is not speaking.
      if (known !== 'nothing' && (changed.current !== was || blocked.current || document.hidden)) return;
    }
    if (known === 'nothing') {
      setCan(false);
      return way ? other() : setSays(CANT);
    }
    setLang(nameOf(known.lang));
    if (known.here) start(known);
    else setAt('ask');
  };
  const get = async () => {
    setAt('getting');
    button.current?.focus();
    const ok = known !== 'nothing' && !!known && (await getLanguage(window, known)), now = ok ? await hears(window, navigator.languages).catch(() => null) : null;
    if (now) known = now;
    if (away.current) return;
    setAt('idle');
    // The microphone goes on with a press of its own and not by itself once a download is through.
    setSays(now?.here ? `${lang} is on this device now. Press the microphone and speak.` : `Your browser didn\u2019t get ${lang}. You can try again later.`);
  };

  const here = can && known !== 'nothing', on = at === 'on' || at === 'opening' || tape.at === 'opening' || tape.at === 'taping', waits = at === 'looking' || at === 'getting' || tape.at === 'writing', shown = heard && heard === value ? heard : '';
  return {
    typed,
    button: (here || way) && (
      // While it looks or fetches it keeps the focus it was pressed with, so it isn't switched off.
      <button ref={button} type="button" className="att__add mic" data-on={on || undefined} aria-disabled={waits || undefined} aria-label={on ? 'Stop listening' : 'Say it out loud'} title={on ? 'Stop listening' : here ? 'Say it out loud. Your browser writes it down on this device' : 'Say it out loud'} disabled={off} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={() => void press()}>
        {on
          ? <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="8" height="8" rx="1.5" /></svg>
          : <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="7.5" y="2.5" width="5" height="9" rx="2.5" /><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" /></svg>}
      </button>
    ),
    line: (can || way || says) && (
      <div className="mic__says">
        {/* The field is one line. What was heard is shown whole, so that a wrong word is seen before it is asked. */}
        {shown && <p className="mic__heard" aria-hidden="true">{shown}</p>}
        <div role="status">
          {at === 'opening' || tape.at === 'opening' ? <p>One moment. Your browser may ask you for the microphone.</p>
            : at === 'on' ? <p>Listening for {lang}. Your browser writes it down on this device.</p>
            : tape.at === 'taping' ? <p>Listening. Press the microphone again when you are through.<span className="mic__left" aria-hidden="true" style={{ animationDuration: `${MOST_SECONDS}s` }} /></p>
            : tape.at === 'writing' ? <p>{tape.by ? `${tape.by} is writing it down.` : 'The microphone is off. What you said is being locked.'}</p>
            : at === 'getting' ? <p>Your browser is getting {lang}. That happens once.</p>
            : says && at === 'idle' ? <p>{shown && <span className="sr">Heard: {shown} </span>}{says}</p> : null}
        </div>
        {at === 'ask' && (
          <>
            <p id={why}>Your browser can write down what you say on this device, and your voice doesn&apos;t have to leave it. For that it needs {lang}, once, from whoever makes your browser.</p>
            <div className="notes__do">
              <button ref={fetchIt} type="button" className="pill" aria-describedby={why} onClick={() => void get()}>Get {lang}</button>
              <button type="button" className="pill pill--gray" onClick={() => { setAt('idle'); button.current?.focus(); }}>Not now</button>
            </div>
          </>
        )}
        {at === 'far' && far && (
          <>
            <p id={why}>Your browser can&apos;t write down what you say by itself. {far.name}, a computer {far.outside ? 'somebody else runs' : 'we run'}, can. What you say goes there in a box only that computer opens, and it hears your voice. The words come back here for you to read, before anything is asked.</p>
            <div className="notes__do">
              <button ref={yes} type="button" className="pill" aria-describedby={why} onClick={record}>Start speaking</button>
              <button type="button" className="pill pill--gray" onClick={() => { setAt('idle'); button.current?.focus(); }}>Not now</button>
            </div>
          </>
        )}
      </div>
    ),
  };
}

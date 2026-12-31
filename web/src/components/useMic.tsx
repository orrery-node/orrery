'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { Listener } from '@/lib/passon';
import { earOf, getLanguage, hears, listen, nameOf, type Ended, type Hears, type Listening } from '@/lib/aloud';
import { MOST_SECONDS } from '@/lib/hear';
import { useTape } from './useTape';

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
const NOBODY = 'This page has nobody who can listen right now. You can type it, or try again later.', NO_LINE = 'This page could not find out who can listen. Check your connection, or type it.';

/** What this browser can do, once somebody has pressed. Not before: a few browsers built on Chrome have the names for this and
 * nothing behind them, and there the question alone can bring the page down. */
let known: Hears | 'nothing' | null = null;
/** It said it could and then it couldn't, so where a computer of the network can listen, that one is next. */
let gaveUp = false;

/** A question said out loud goes into the field as it is written down, and waits there for a press. The button is there in a
 * browser that has a way to do that on the device itself. Where it then turns out that it can't, or where there is none, as on
 * most phones, a computer of the network can listen (`far`): it gets a sealed recording once somebody has said yes to that,
 * and writes the words back into the field (useTape). It is also there for whoever would rather not get a language first.
 * Without one the microphone never goes on. */
export function useMic(value: string, set: (v: string) => void, { most = 400, off = false, far }: { most?: number; off?: boolean; far?: Listener } = {}) {
  const [can, setCan] = useState(false), [lang, setLang] = useState(''), [at, setAt] = useState<'idle' | 'looking' | 'finding' | 'ask' | 'getting' | 'opening' | 'on' | 'far'>('idle'), [says, setSays] = useState<string | null>(null), [heard, setHeard] = useState('');
  const ear = useRef<Listening | null>(null), away = useRef(false), button = useRef<HTMLButtonElement>(null), fetchIt = useRef<HTMLButtonElement>(null), blocked = useRef(off), changed = useRef(0), why = useId(), yes = useRef<HTMLButtonElement>(null), line = useRef<HTMLDivElement>(null), [who, setWho] = useState<Listener | null>(null);
  const tape = useTape(value, set, most, far, (says, words) => { setSays(says); setHeard(words); }), there = tape.can ? tape.far : null, way = (tape.can && tape.ever) || tape.at !== 'idle';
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

  // On a phone the field may be the last thing on the screen, and what comes under it would be out of sight.
  useEffect(() => { if (at !== 'idle' || tape.at !== 'idle') line.current?.scrollIntoView({ block: 'nearest' }); }, [at, tape.at]);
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
        if (why === 'failed') giveUp();
        if (away.current) return;
        setAt('idle');
        setSays(SAYS[why]);
      },
    });
    ear.current = ended ? null : l;
  };
  const record = (by: Listener) => { setAt('idle'); setSays(null); setHeard(''); button.current?.focus(); tape.start(by); };
  /** Somebody who has typed, asked or left since then is not speaking any more. */
  const left = (since: number) => changed.current !== since || blocked.current || document.hidden;
  /** From here on it is a computer of the network that would hear them, and whoever said yes to one before is asked again. */
  const giveUp = () => { known = null; gaveUp = true; tape.forget(); };
  /** The one this page knows of or, where that one could not do it, whoever can now. Nobody hears anything before a yes. */
  const other = async () => {
    let by = there;
    if (by && tape.agreed(by)) return record(by);
    if (!by) {
      setAt('finding');
      const was = changed.current;
      let lost = false;
      by = await tape.look().catch(() => { lost = true; return null; });
      if (away.current) return;
      setAt('idle');
      if (left(was)) return;
      if (!by) return setSays(lost ? NO_LINE : NOBODY);
    }
    // After a while of looking it doesn't go on by itself, a yes from before or not: nobody would know from when it listens.
    setWho(by);
    setAt('far');
  };
  const press = async () => {
    if (tape.at === 'taping') return tape.stop();
    if (tape.at === 'opening') return tape.drop();
    if (tape.at === 'writing') return tape.never();
    if (at === 'on' || at === 'opening') return ear.current?.stop();
    if (at === 'ask' || at === 'far') return setAt('idle');
    if (at !== 'idle') return;
    setSays(null);
    return earOf(window) && !(gaveUp && way) ? device() : other();
  };
  /** The browser itself, on this device. */
  const device = async () => {
    let late = false;
    if (!known) {
      setAt('looking');
      const was = changed.current;
      try { known = (await hears(window, navigator.languages)) ?? 'nothing'; } catch { /* No answer this time. */ }
      if (away.current) return;
      setAt('idle');
      late = left(was);
      if (!known) {
        if (late) return;
        if (!way) return setSays('Your browser didn\u2019t say whether it can write this down. You can press the microphone again.');
        giveUp();
        return other();
      }
    }
    if (known === 'nothing') {
      setCan(false);
      return !way ? setSays(CANT) : late ? undefined : other();
    }
    if (late) return;
    setLang(nameOf(known.lang));
    if (known.here) start(known);
    else setAt('ask');
  };
  const get = async () => {
    setAt('getting');
    button.current?.focus();
    const ok = known !== 'nothing' && !!known && (await getLanguage(window, known)), now = ok ? await hears(window, navigator.languages).catch(() => null) : null;
    if (now) known = now;
    if (now?.here) gaveUp = false; else { gaveUp = true; tape.forget(); }
    if (away.current) return;
    setAt('idle');
    // The microphone goes on with a press of its own and not by itself once a download is through.
    setSays(now?.here ? `${lang} is on this device now. Press the microphone and speak.` : `Your browser didn\u2019t get ${lang}. ${there ? `Press the microphone again, and ${there.name} can listen instead.` : 'You can try again later.'}`);
  };

  const here = can && known !== 'nothing' && !(gaveUp && way), writing = tape.at === 'writing', on = at === 'on' || at === 'opening' || tape.at === 'opening' || tape.at === 'taping', waits = at === 'looking' || at === 'finding' || at === 'getting', does = on ? 'Stop listening' : writing ? 'Stop writing it down' : 'Say it out loud', shown = heard && heard === value ? heard : '';
  return {
    typed,
    button: (here || way) && (
      // While it looks or fetches it keeps the focus it was pressed with, so it isn't switched off.
      <button ref={button} type="button" className="att__add mic" data-on={on || undefined} aria-disabled={waits || undefined} aria-label={does} title={!on && !writing && here ? `${does}. Your browser writes it down on this device` : does} disabled={off} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={() => void press()}>
        {on || writing
          ? <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="8" height="8" rx="1.5" /></svg>
          : <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="7.5" y="2.5" width="5" height="9" rx="2.5" /><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" /></svg>}
      </button>
    ),
    line: (can || way || says) && (
      <div ref={line} className="mic__says">
        {/* The field is one line. What was heard is shown whole, so that a wrong word is seen before it is asked. */}
        {shown && <p className="mic__heard" aria-hidden="true">{shown}</p>}
        <div role="status">
          {at === 'opening' || tape.at === 'opening' ? <p>One moment. Your browser may ask you for the microphone.</p>
            : at === 'on' ? <p>Listening for {lang}. Your browser writes it down on this device.</p>
            : tape.at === 'taping' ? <p>Listening. What you say goes to {tape.to}. Press the microphone again when you are through.<span className="mic__left" aria-hidden="true" style={{ animationDuration: `${MOST_SECONDS}s` }} /></p>
            : tape.at === 'writing' ? <p>The microphone is off. What you said is locked for {tape.to}, which writes it down. Press the button again to stop that.</p>
            : at === 'finding' ? <p>Looking for a computer that can listen.</p>
            : at === 'getting' ? <p>Your browser is getting {lang}. That happens once.</p>
            : says && at === 'idle' ? <p>{shown && <span className="sr">Heard: {shown} </span>}{says}</p> : null}
        </div>
        {at === 'ask' && (
          <>
            <p id={why}>Your browser can write down what you say on this device, and your voice doesn&apos;t have to leave it. For that it needs {lang}, once, from whoever makes your browser.</p>
            <div className="notes__do">
              <button ref={fetchIt} type="button" className="pill" aria-describedby={why} onClick={() => void get()}>Get {lang}</button>
              {way && <button type="button" className="pill pill--gray" onClick={() => { button.current?.focus(); tape.forget(); void other(); }}>Another way</button>}
              <button type="button" className="pill pill--gray" onClick={() => { setAt('idle'); button.current?.focus(); }}>Not now</button>
            </div>
          </>
        )}
        {at === 'far' && who && (
          <>
            <p id={why}>{who.name}, a computer {who.outside ? 'somebody else runs' : 'we run'}, can write down what you say. It goes to that computer and to no other of the network, in a box only that one opens, and it hears your voice.{who.outside ? '' : ' So does the host that runs the model for us, one that is listed as storing nothing.'} The words come back here for you to read, before anything is asked.</p>
            <div className="notes__do">
              <button ref={yes} type="button" className="pill" aria-describedby={why} onClick={() => record(who)}>Start speaking</button>
              {can && gaveUp && <button type="button" className="pill pill--gray" onClick={() => { gaveUp = false; known = null; setAt('idle'); button.current?.focus(); void device(); }}>Try my browser again</button>}
              <button type="button" className="pill pill--gray" onClick={() => { setAt('idle'); button.current?.focus(); }}>Not now</button>
            </div>
          </>
        )}
      </div>
    ),
  };
}

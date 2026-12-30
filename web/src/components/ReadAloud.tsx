'use client';

import { useEffect, useRef, useState } from 'react';
import { nameOf, readOut, tellsVoices, toReadIn, toSay, voiceFor } from '@/lib/aloud';

/** Reads an answer out with a voice the browser says is on this device. Where there is none for the language, there is no button. */
export default function ReadAloud({ text, asked, away = false }: { text: string; /** The question it answers. */ asked: string; /** What it stands in is out of sight. */ away?: boolean }) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null), [on, setOn] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    const speech = window.speechSynthesis as SpeechSynthesis | undefined, lang = toReadIn(toSay(text).join(' '), asked, navigator.languages);
    setVoice(null);
    if (!speech || !lang) return;
    // Once there is one it stays: a list that is empty for a moment must not take the stop button away.
    const find = () => { const all = speech.getVoices(), v = tellsVoices(navigator.userAgent, all) ? voiceFor(all, lang, navigator.languages) : null; if (v) setVoice(v); };
    find();
    // Some browsers have the list only a moment later.
    speech.addEventListener?.('voiceschanged', find);
    return () => speech.removeEventListener?.('voiceschanged', find);
  }, [text, asked]);
  // A page that is gone, or an answer nobody sees any more, doesn't go on talking.
  useEffect(() => {
    const quiet = () => stop.current?.();
    if (away) quiet();
    window.addEventListener('pagehide', quiet);
    return () => { window.removeEventListener('pagehide', quiet); quiet(); };
  }, [text, away]);

  if (!voice) return null;
  const lang = nameOf(voice.lang), press = () => {
    if (on) return stop.current?.();
    setOn(true);
    let ended = false;
    const s = readOut(window.speechSynthesis, (line) => {
      const u = new SpeechSynthesisUtterance(line);
      u.voice = voice;
      u.lang = voice.lang;
      return u;
    }, toSay(text, lang === 'English' ? 'There is code here.' : ''), () => { ended = true; stop.current = null; setOn(false); });
    stop.current = ended ? null : s;
  };
  // The answer around it is read to whoever has the page read to them. This one must not talk into its own reading.
  return (
    <div className="aloud" aria-live="off">
      <button type="button" className="other" title={`A voice on this device reads it in ${lang}`} onClick={press}>
        {on ? 'Stop reading' : 'Read it out loud'}
      </button>
    </div>
  );
}

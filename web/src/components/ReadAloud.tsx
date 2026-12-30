'use client';

import { useEffect, useRef, useState } from 'react';
import { nameOf, readOut, toSay, voiceFor, writtenIn } from '@/lib/aloud';

/** Reads an answer out with a voice this device has of its own. Where there is none for the language, there is no button. */
export default function ReadAloud({ text }: { text: string }) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null), [on, setOn] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    const speech = window.speechSynthesis as SpeechSynthesis | undefined, lang = writtenIn(text);
    setVoice(null);
    if (!speech || !lang) return;
    const find = () => setVoice(voiceFor(speech.getVoices(), lang, navigator.languages));
    find();
    // Some browsers have the list only a moment later.
    speech.addEventListener?.('voiceschanged', find);
    return () => speech.removeEventListener?.('voiceschanged', find);
  }, [text]);
  // A page that is gone doesn't go on talking.
  useEffect(() => {
    const quiet = () => stop.current?.();
    window.addEventListener('pagehide', quiet);
    return () => { window.removeEventListener('pagehide', quiet); quiet(); };
  }, [text]);

  if (!voice) return null;
  const press = () => {
    if (on) return stop.current?.();
    setOn(true);
    stop.current = readOut(window.speechSynthesis, (line) => {
      const u = new SpeechSynthesisUtterance(line);
      u.voice = voice;
      u.lang = voice.lang.replace('_', '-');
      return u;
    }, toSay(text), () => { stop.current = null; setOn(false); });
  };
  return (
    <button type="button" className="other aloud" aria-pressed={on} title={`A voice on this device reads it in ${nameOf(voice.lang.replace('_', '-'))}`} onClick={press}>
      {on ? 'Stop reading' : 'Read it out loud'}
    </button>
  );
}

'use client';

import { useEffect, useState } from 'react';
import AllowCard from './AllowCard';

type Ai = { ask(question: string, o?: { on?(e: { t: string; d?: string }): void }): Promise<{ answer: string }>; left(): number };
type AppFile = { connect(o: { answers: number }): Promise<Ai>; left(): number };

const NOTE = ['Call with Dana. She wants to leave her job in March and start the bakery. Savings last eight months, less if the oven is new.', 'Her sister could put in $15,000 but wants a third of it. The bank wants to see a lease first, and the landlord wants an answer by Friday.', 'She has told nobody at work.'];
const QUESTION = `These are my notes from a call. Say in two short sentences what Dana has to decide first, and why.\n\n${NOTE.join('\n')}`;

/** An app nobody has to install: it asks for answers with the same file and the same two lines anybody's app does. */
export default function AppTry() {
  const [app, setApp] = useState<AppFile | null>(null), [left, setLeft] = useState(0), [words, setWords] = useState(''), [busy, setBusy] = useState(false), [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    const at = '/app.js';
    import(/* webpackIgnore: true */ /* turbopackIgnore: true */ at).then((m: AppFile) => { setApp(m); setLeft(m.left()); }, () => setSaid('The file did not load. Reload the page.'));
  }, []);
  const go = async () => {
    if (!app || busy) return;
    setSaid(null);
    setBusy(true);
    try {
      const ai = await app.connect({ answers: 5 });
      setLeft(ai.left());
      setWords('');
      const { answer } = await ai.ask(QUESTION, { on: (e) => { if (e.t === 'text') setWords((w) => w + (e.d ?? '')); } });
      setWords(answer);
    } catch (e) {
      setSaid((e as Error).message);
    } finally {
      setLeft(app.left());
      setBusy(false);
    }
  };
  return (
    <article className="appt" lang="en">
      <h2>Pocket Notes</h2>
      <p className="appt__from">An app we made up. The button is real.</p>
      {NOTE.map((l) => <p key={l}>{l}</p>)}
      <div className="appt__go">
        <button type="button" disabled={!app || busy} onClick={() => void go()}>{busy ? 'Asking\u2026' : 'What does she have to decide first?'}</button>
        {left > 0 && <span>{left} answer{left === 1 ? '' : 's'} left</span>}
      </div>
      {words && <p className="appt__said" aria-live="polite">{words}</p>}
      {said && <p className="appt__no" role="alert">{said}</p>}
    </article>
  );
}

/** The window as people see it, to try without a key. Nothing is given. */
export function AllowLook() {
  const [n, setN] = useState(20), [gone, setGone] = useState(false);
  return (
    <div className="allk">
      <AllowCard as="h3" at="notes.example" asked={20} total={250} left={214} n={n} onPick={setN} gone={gone}>
        {gone ? <button type="button" className="alw__plain" onClick={() => setGone(false)}>Show it again</button> : (
          <div className="alw__go">
            <button type="button" className="pill" onClick={() => setGone(true)}>Give {n} answers</button>
            <button type="button" className="pill pill--gray" onClick={() => setN(5)}>No</button>
          </div>
        )}
      </AllowCard>
    </div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import MoveIt from './MoveIt';
import { fitting, joined, MOST_NOTES, NOTE_CHARS, notesText, tidy, type Note } from '@/lib/notes';

/** Which notes go with the question that is being typed. One press leaves a line out, and another takes it along again. */
export function Along({ fit, out, more, onTurn, onOpen }: { fit: Note[]; /** Left out of this question. */ out: string[]; /** How many have nothing to do with it. */ more: number; onTurn: (t: string) => void; onOpen: () => void }) {
  const go = fit.filter((n) => !out.includes(n.t)).length;
  return (
    <>
    {/* Said to somebody who can't see the lines, before they press Ask, and only when their number changes. */}
    <p className="sr" role="status" id="along-says">{go ? `${go === 1 ? '1 of your notes goes' : `${go} of your notes go`} along. After the Ask button you can leave out what should stay.` : fit.length ? 'None of your notes goes along.' : ''}</p>
    {fit.length > 0 && <div className="along along--now" id="along">
      <span>Goes along, sealed:</span>
      {fit.map((n) => <button key={n.t} type="button" aria-pressed={!out.includes(n.t)} onClick={() => onTurn(n.t)}>{n.t}</button>)}
      {more > 0 && <button type="button" className="along__rest" onClick={onOpen}>{more === 1 ? '1 note stays' : `${more} notes stay`} here</button>}
    </div>}
    </>
  );
}

/** What an AI should know, written down once. `came` are notes out of a link, which somebody else may have made. */
export default function Notes({ notes, came, onKeep, onCame, onClose, kept }: { notes: Note[]; came: Note[] | null; /** Changes what is kept, which another tab can have added to since. */ onKeep: (change: (n: Note[]) => Note[]) => void; onCame: (take: boolean) => void; onClose: () => void; /** Whether this browser keeps anything. */ kept: boolean }) {
  const title = useRef<HTMLHeadingElement>(null), [now, setNow] = useState(''), [flagged, setFlagged] = useState<Record<string, string>>({});
  // A name or a number in a line would say who asks, to the computer that answers. Found here, when there is something to look at.
  const shown = came ?? notes;
  useEffect(() => {
    if (!shown.length) return;
    let on = true;
    void import('@/lib/findprivate').then(({ findPrivate }) => { if (on) setFlagged(Object.fromEntries(shown.flatMap((n) => { const h = findPrivate(n.t)[0]; return h ? [[n.t, h.show]] : []; }))); }, () => undefined);
    return () => { on = false; };
  }, [shown]);
  // The button that opened this is gone, and so is a line that was taken out: whoever goes by the keyboard goes on from here.
  const here = () => title.current?.focus({ preventScroll: true });
  useEffect(here, [!came]);
  const every = notes.filter((n) => n.every), warned = (t: string) => flagged[t] && <small>&ldquo;{flagged[t]}&rdquo; would tell the computer that answers who you are. Leave it out if you can.</small>;
  const { fresh, room } = joined(notes, came ?? []);
  const [no, setNo] = useState(''), add = async () => {
    const { called, walletKeysIn } = await import('@/lib/walletkey'), [key] = walletKeysIn(now);
    if (key) return setNo(`That looks like ${called(key)}. It opens the wallet for whoever reads it, so it was not kept here.`);
    setNo('');
    onKeep((n) => joined(n, tidy([{ t: now }])).all);
    setNow('');
  };
  return (
    <section className="notes" aria-label="Your notes">
      {came ? (
        <>
          <h3 ref={title} tabIndex={-1}>{came.length === 1 ? 'A note' : `${came.length} notes`} came over by that link</h3>
          <ul>{came.map((n) => <li key={n.t}><p>{n.t}{warned(n.t)}</p>{n.every && <span>Every time</span>}{!fresh.includes(n) ? <span>Here already</span> : fresh.indexOf(n) >= room && <span>No room</span>}</li>)}</ul>
          <p>Keep them only if you sent them yourself. What stands here goes along with your questions.{fresh.length > room && ` This browser keeps ${MOST_NOTES} lines, so ${room ? `the first ${room} of them are` : 'none of them is'} kept. They are all still on the device they came from.`}</p>
          <div className="notes__do">
            <button type="button" className="pill" onClick={() => onCame(true)}>Keep them</button>
            <button type="button" className="pill pill--gray" onClick={() => onCame(false)}>Throw them away</button>
          </div>
        </>
      ) : (
        <>
          <div className="notes__head"><h3 ref={title} tabIndex={-1}>What should it know about you?</h3><button type="button" className="ask__open" onClick={onClose}>Close</button></div>
          <p>Write it down once, a line for each thing. It stays in this browser. A question takes along only the lines that have to do with it, and you see which.</p>
          {notes.length > 0 && (
            <ul>
              {notes.map((n) => (
                <li key={n.t}>
                  <p>{n.t}{warned(n.t)}</p>
                  <label><input type="checkbox" checked={!!n.every} onChange={(e) => { const on = e.target.checked; onKeep((all) => all.map((x) => (x.t === n.t ? { t: n.t, ...(on ? { every: true as const } : {}) } : x))); }} />Every time</label>
                  <button type="button" className="ask__open" aria-label={`Remove: ${n.t}`} onClick={() => { onKeep((all) => all.filter((x) => x.t !== n.t)); here(); }}>Remove</button>
                </li>
              ))}
            </ul>
          )}
          {notes.length < MOST_NOTES && (
            <form className="ask__own" onSubmit={(e) => { e.preventDefault(); void add(); }}>
              <label className="sr" htmlFor="note-new">Another line</label>
              <input id="note-new" value={now} maxLength={NOTE_CHARS} autoComplete="off" placeholder={notes.length ? 'Another line' : 'I rent an apartment in Texas'} onChange={(e) => setNow(e.target.value)} />
              <button className="pill" type="submit" disabled={!now.trim()}>Add</button>
            </form>
          )}
          {no && <p className="notes__no" role="alert">{no}</p>}
          {fitting(every, '').length < every.length && <p className="notes__no">One question has no room for all the lines marked Every time. It takes the first ones that fit.</p>}
          {!kept && <p className="notes__no">This browser keeps nothing for this site, so the notes are gone when you close the page.</p>}
          <p className="notes__fine">orrerynode.com never gets these lines: they leave inside the sealed question. The computer that answers reads the ones that go along, and is not told who you are. The same line in two questions can show it that one person asked both. A follow-up adds none.</p>
          {notes.length > 0 && <div className="notes__do"><MoveIt make={async () => notesText(notes)} upTo={JSON.stringify(notes)} label="Take them to another device" what="Your notes" there="Your notes open there." /></div>}
        </>
      )}
    </section>
  );
}

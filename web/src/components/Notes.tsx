'use client';

import { useEffect, useState } from 'react';
import MoveIt from './MoveIt';
import { MOST_NOTES, NOTE_CHARS, notesText, tidy, type Note } from '@/lib/notes';

/** Which notes go with the question that is being typed. One press leaves a line out, and another takes it along again. */
export function Along({ fit, out, more, onTurn, onOpen }: { fit: Note[]; /** Left out of this question. */ out: string[]; /** How many have nothing to do with it. */ more: number; onTurn: (t: string) => void; onOpen: () => void }) {
  if (!fit.length) return null;
  return (
    <div className="along along--now">
      <span>Goes along, sealed:</span>
      {fit.map((n) => <button key={n.t} type="button" aria-pressed={!out.includes(n.t)} onClick={() => onTurn(n.t)}>{n.t}</button>)}
      {more > 0 && <button type="button" className="along__rest" onClick={onOpen}>{more === 1 ? '1 note stays' : `${more} notes stay`} here</button>}
    </div>
  );
}

/** What an AI should know, written down once. `came` are notes out of a link, which somebody else may have made. */
export default function Notes({ notes, came, onKeep, onCame, onClose, kept }: { notes: Note[]; came: Note[] | null; onKeep: (n: Note[]) => void; onCame: (take: boolean) => void; onClose: () => void; /** Whether this browser keeps anything. */ kept: boolean }) {
  const [now, setNow] = useState(''), [flagged, setFlagged] = useState<Record<string, string>>({});
  // A name or a number in a line would say who asks, to the computer that answers. Found here, when there is something to look at.
  useEffect(() => {
    if (!notes.length) return;
    let on = true;
    void import('@/lib/findprivate').then(({ findPrivate }) => { if (on) setFlagged(Object.fromEntries(notes.flatMap((n) => { const h = findPrivate(n.t)[0]; return h ? [[n.t, h.show]] : []; }))); }, () => undefined);
    return () => { on = false; };
  }, [notes]);
  const add = () => { const more = tidy([...notes, { t: now }]); if (more.length > notes.length) onKeep(more); setNow(''); };
  return (
    <section className="notes" aria-label="Your notes">
      {came ? (
        <>
          <h3>{came.length === 1 ? 'A note' : `${came.length} notes`} came over by that link</h3>
          <ul>{came.map((n) => <li key={n.t}><p>{n.t}</p></li>)}</ul>
          <p>Keep them only if you sent them yourself. What stands here goes along with your questions.</p>
          <div className="notes__do">
            <button type="button" className="pill" onClick={() => onCame(true)}>Keep them</button>
            <button type="button" className="pill pill--gray" onClick={() => onCame(false)}>Throw them away</button>
          </div>
        </>
      ) : (
        <>
          <div className="notes__head"><h3>What should it know about you?</h3><button type="button" className="ask__open" onClick={onClose}>Close</button></div>
          <p>Write it down once, a line for each thing. It stays in this browser. A question takes along only the lines that have to do with it, and you see which.</p>
          {notes.length > 0 && (
            <ul>
              {notes.map((n) => (
                <li key={n.t}>
                  <p>{n.t}{flagged[n.t] && <small>&ldquo;{flagged[n.t]}&rdquo; would tell the computer that answers who you are. Leave it out if you can.</small>}</p>
                  <label><input type="checkbox" checked={!!n.every} onChange={(e) => onKeep(notes.map((x) => (x === n ? { t: n.t, ...(e.target.checked ? { every: true as const } : {}) } : x)))} />Every time</label>
                  <button type="button" className="ask__open" aria-label={`Remove: ${n.t}`} onClick={() => onKeep(notes.filter((x) => x !== n))}>Remove</button>
                </li>
              ))}
            </ul>
          )}
          {notes.length < MOST_NOTES && (
            <form className="ask__own" onSubmit={(e) => { e.preventDefault(); add(); }}>
              <label className="sr" htmlFor="note-new">Another line</label>
              <input id="note-new" value={now} maxLength={NOTE_CHARS} autoComplete="off" placeholder={notes.length ? 'Another line' : 'I rent an apartment in Texas'} onChange={(e) => setNow(e.target.value)} />
              <button className="pill" type="submit" disabled={!now.trim()}>Add</button>
            </form>
          )}
          {!kept && <p className="notes__no">This browser keeps nothing for this site, so the notes are gone when you close the page.</p>}
          <p className="notes__fine">orrerynode.com never gets these lines: they leave inside the sealed question. The computer that answers reads the ones that go along, and is not told who you are. The same line in two questions can show it that one person asked both.</p>
          {notes.length > 0 && <div className="notes__do"><MoveIt make={async () => notesText(notes)} upTo={JSON.stringify(notes)} label="Take them to another device" what="Your notes" there="Your notes open there." /></div>}
        </>
      )}
    </section>
  );
}

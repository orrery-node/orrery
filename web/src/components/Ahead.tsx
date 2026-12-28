'use client';

import { useMemo, useState } from 'react';
import { calendarOf, CALLED, dayWritten, titleOf, todayNo, until, type Due } from '@/lib/due';

const FEW = 6;

/** What is ahead in the papers of a folder, before anything is asked: the days they name, and those they only imply, with the
 * words each is from. Found and counted in this browser. */
export default function Ahead({ due, docs, called }: { due: readonly (Due & { doc: number })[]; docs: readonly { name: string; text: string }[]; called: (name: string) => string }) {
  const [open, setOpen] = useState<number | null>(null), [all, setAll] = useState(false), now = useMemo(() => todayNo(), []);
  if (!due.length) return null;
  const shown = all ? due : due.slice(0, FEW);
  const save = () => {
    const url = URL.createObjectURL(new Blob([calendarOf(due.map((d) => ({ ...d, title: titleOf(docs[d.doc].text) || called(docs[d.doc].name) })))], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dates.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <section className="ahead" aria-label="The dates coming up in these files">
      <div className="ahead__top">
        <h2>{due.length === 1 ? 'One date' : `${due.length} dates`} coming up in here</h2>
        <button type="button" className="att__try" onClick={save}>Put {due.length === 1 ? 'it' : 'them'} in your calendar</button>
      </div>
      <ol>
        {shown.map((d, i) => (
          <li key={i} data-near={d.no - now <= 14 || undefined}>
            <button type="button" aria-expanded={open === i} onClick={() => setOpen((o) => (o === i ? null : i))}>
              <time dateTime={new Date(d.no * 86_400_000).toISOString().slice(0, 10)}>{dayWritten(d.no)}</time>
              <span className="ahead__far">{until(d.no, now)}</span>
              <span className="ahead__what">{CALLED[d.kind]}</span>
              <span className="ahead__file">{called(docs[d.doc].name)}</span>
            </button>
            {open === i && <p>&ldquo;{d.say}&rdquo;{d.way && <span>{d.way.replace(/^[a-z]/, (c) => c.toUpperCase())}.</span>}</p>}
          </li>
        ))}
      </ol>
      {due.length > FEW && <button type="button" className="att__try" onClick={() => { setAll(!all); setOpen(null); }}>{all ? 'Only the nearest' : `All ${due.length}`}</button>}
      <p className="ahead__mind">Found and counted in this browser, with no AI. It can miss a day or take one the wrong way, so press it and read the line it is from.</p>
    </section>
  );
}

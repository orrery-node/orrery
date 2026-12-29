'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { attach, wentWith, type Attached } from '@/lib/attach';
import { checksOf, csvOf, fillRows, MOST_ROWS, named, noteOn, paidFor, rowFor, tabsOf, type Row } from '@/lib/rows';
import { asksFor, columnsIn } from '@/lib/table';
import { listOf, staying } from '@/lib/veil';

const START = 'vendor, invoice number, date, total', KINDS = '.pdf,.docx,.eml,.txt,.md,.csv,application/pdf,message/rfc822,text/plain,text/csv';
const COUNT = ['none', 'one', 'two', 'three', 'four', 'five'];
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** What finds names and numbers is loaded with the first file. Without it no file goes: nobody could say what is in it. */
const finder = () => import('@/lib/findprivate').catch(() => { throw new Error('Your browser could not load the part that finds names in a file. Reload the page and add them again.'); });
const columnsOf = (typed: string): string[] => { try { return columnsIn(typed, 'Your list'); } catch { return []; } };

/** The table itself: what came back, and under a value what to look at again. On a phone each file is a block of its own. */
export function Rows({ rows, columns, onRemove }: { rows: readonly (Pick<Row, 'is' | 'by' | 'cells' | 'why'> & { name: string; check: readonly string[] })[]; columns: readonly string[]; onRemove?: (name: string) => void }) {
  return (
    <div className="tbl">
      <table style={{ '--n': columns.length } as React.CSSProperties}>
        <thead>
          <tr><th scope="col">File</th>{columns.map((c) => <th key={c} scope="col">{cap(c)}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} data-is={r.is}>
              <th scope="row">
                <span title={r.name}>{r.name}</span>
                {onRemove && <button type="button" onClick={() => onRemove(r.name)} aria-label={`Take ${r.name} off`}><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m4.5 4.5 7 7M11.5 4.5l-7 7" /></svg></button>}
              </th>
              {r.is === 'done'
                ? columns.map((c, i) => {
                    const note = noteOn(c, r.check);
                    return <td key={c} data-k={cap(c)} data-look={note ? '' : undefined}>{r.cells[i] || <i>none found</i>}{note && <small>{note}</small>}</td>;
                  })
                : <td colSpan={Math.max(1, columns.length)} className="tbl__is">{r.is === 'asking' ? (r.by ? `Sealing it to ${r.by}` : 'Picking a computer') : r.is === 'reading' ? `${r.by} is reading it` : r.is === 'missed' ? r.why : ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Up to five files in, one table out. Each goes to the network as a question of its own. */
export default function TableBox() {
  const [rows, setRows] = useState<Row[]>([]);
  const [typed, setTyped] = useState(START);
  /** The columns the rows were asked for. */
  const [asked, setAsked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false), [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null), [note, setNote] = useState<string | null>(null), [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null), top = useRef<HTMLDivElement>(null);

  const add = async (fs: File[]) => {
    const room = MOST_ROWS - rows.length, coming = fs.slice(0, room);
    setError(null);
    setNote(fs.length > room ? `${cap(COUNT[MOST_ROWS]!)} go at a time here, because this site pays for each. The rest were left out.` : null);
    if (!coming.length) return;
    setBusy(true);
    const wrong: string[] = [], taken = rows.map((r) => r.file.name), more: Row[] = [];
    let again = (r: Row): Row => r;
    try {
      const { keepBack, whoIn } = await finder(), got: Attached[] = [];
      for (const f of coming) {
        try {
          const a = await attach(f.name, new Uint8Array(await f.arrayBuffer().catch(() => { throw new Error(`${f.name} could not be opened.`); })));
          const name = named(a.name, taken);
          taken.push(name);
          got.push({ ...a, name });
        } catch (e) { wrong.push((e as Error).message); }
      }
      // One of them may say who somebody is whom another only mentions, also one that was here before.
      const who = whoIn([...rows.map((r) => r.file), ...got].map((f) => f.text));
      for (const f of got) more.push(rowFor(keepBack(f, [], who)));
      again = (r) => (r.is === 'waits' ? rowFor(keepBack(r.file, r.file.hidden, who)) : r);
    } catch (e) { wrong.push((e as Error).message); }
    setRows((r) => [...r.map(again), ...more]);
    if (wrong.length) setError(wrong.join(' '));
    setBusy(false);
  };
  const sample = () => void import('@/lib/sampleinvoices').then((m) => m.sampleInvoices()).then(add, () => setError('They could not be loaded. Try again in a moment.'));

  // Anywhere on the page: a file let go beside the box would otherwise open in place of the page.
  const drop = useRef(add);
  useEffect(() => { drop.current = add; });
  const free = useRef(!busy);
  useEffect(() => { free.current = !busy; });
  useEffect(() => {
    const hold = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setOver(free.current); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const letGo = (e: DragEvent) => {
      setOver(false);
      const fs = [...(e.dataTransfer?.files ?? [])];
      if (!fs.length) return;
      e.preventDefault();
      if (free.current) void drop.current(fs);
    };
    window.addEventListener('dragover', hold);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', letGo);
    return () => { window.removeEventListener('dragover', hold); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', letGo); };
  }, []);

  const fill = async () => {
    if (busy || !rows.length) return;
    let columns: string[];
    try { columns = columnsIn(typed, 'Your list'); } catch (e) { return setError(`${(e as Error).message}.`); }
    // Other columns are another question, about every file. With the same ones, only what is missing is asked for.
    const same = asked?.join('\n') === columns.join('\n'), left = same ? rows.filter((r) => r.is !== 'done') : rows;
    if (!same) setRows((x) => x.map((r) => ({ ...rowFor(r.file), paid: r.paid })));
    setAsked(columns);
    setError(null);
    setNote(null);
    setBusy(true);
    top.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const stopped = await fillRows(left, columns, (name, to) => setRows((x) => x.map((r) => (r.file.name === name ? to(r) : r))), (url, init) => fetch(url, init), {
      again: (n, waitMs) => setNote(`${n === 1 ? 'One file' : `${cap(COUNT[n]!)} files`} got no answer. Asking once more${waitMs ? ` in ${waitMs / 1000} seconds` : ''}.`),
    }).catch((e: Error) => e.message);
    setNote(null);
    setError(stopped);
    setBusy(false);
  };
  const copy = () => void navigator.clipboard.writeText(tabsOf(rows, asked!)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); }, () => setError('This browser does not let a page copy. Save it as CSV instead.'));
  const save = () => {
    const url = URL.createObjectURL(new Blob([csvOf(rows, asked!)], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: 'table.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const live = columnsOf(typed), columns = asked && (busy || live.join('\n') === asked.join('\n') || !live.length) ? asked : live;
  const done = rows.filter((r) => r.is === 'done').length, same = asked?.join('\n') === live.join('\n'), whole = done > 0 && done === rows.length && same;
  const checks = checksOf(rows), look = rows.flatMap((r, i) => (r.is === 'done' && checks[i]!.length ? [r.file.name] : [])), paid = paidFor(rows);
  // Somebody all of them name is one name.
  const here = [...new Map(rows.flatMap((r) => staying(r.file.hidden)).map((h) => [`${h.kind} ${h.show.toLowerCase()}`, h])).values()], such = here.find((h) => h.kind === 'name') ?? here[0];

  return (
    <div className="ask tbox" ref={top}>
      {rows.length > 0 && <Rows rows={rows.map((r, i) => ({ ...r, name: r.file.name, check: checks[i]! }))} columns={columns} onRemove={busy ? undefined : (name) => setRows((x) => x.filter((r) => r.file.name !== name))} />}
      {whole && (
        <p className="tbox__said" role="status">
          {look.length ? <><b>Look at {andOf(look)} again.</b> Everything else with a digit in it is in the file it came from.</> : <><b>Every number, date and code is in the file it came from.</b> Your browser looked each one up.</>}
          {paid && <> This site paid ${paid.usd} {paid.computers === 1 ? 'to one computer' : `to ${COUNT[paid.computers] ?? paid.computers} computers, and ${paid.computers === 2 ? 'neither' : 'none'} of them read more than ${paid.most} of the ${paid.asked}`}.</>}
        </p>
      )}
      {done > 0 && !busy && (
        <div className="cta tbox__take">
          <button type="button" className="pill" onClick={copy}>{copied ? 'Copied' : 'Copy the table'}</button>
          <button type="button" className="pill pill--gray" onClick={save}>Save as CSV</button>
          <button type="button" className="pill pill--gray" onClick={() => { setRows([]); setAsked(null); setError(null); }}>Start over</button>
        </div>
      )}
      {rows.length < MOST_ROWS && !done && (
        <div className="att__mail" data-over={over || undefined}>
          <button type="button" className="att__drop" disabled={busy} onClick={() => input.current?.click()}>
            <b>{rows.length ? 'Add another' : 'Add your invoices'}</b>
            <span>{rows.length ? `Up to ${MOST_ROWS - rows.length} more` : 'Up to five at once: PDFs, Word files, saved emails or text'}</span>
          </button>
          <input ref={input} type="file" accept={KINDS} multiple hidden aria-label="The invoices" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void add(fs); }} />
          {!rows.length && <p className="att__none">Nothing at hand? Take <button type="button" className="att__try" disabled={busy} onClick={sample}>three invoices</button> we made up.</p>}
        </div>
      )}
      <form className="tbox__ask" onSubmit={(e) => { e.preventDefault(); void fill(); }}>
        <label htmlFor="tbox-columns">What to look for in each, with commas between</label>
        <div className="ask__own">
          <input id="tbox-columns" value={typed} maxLength={300} autoComplete="off" spellCheck={false} onChange={(e) => setTyped(e.target.value)} />
          <button className="pill" type="submit" disabled={busy || !rows.length || whole}>{busy && asked ? 'Filling it in' : whole ? 'Filled in' : done && same ? 'Ask about the rest' : done ? 'Fill it in again' : 'Fill in the table'}</button>
        </div>
      </form>
      {note && <p className="tbox__note" role="status">{note}</p>}
      {error && <p className="try__error" role="alert">{error} {error.includes('Your own router') && <Link href="#folder">How that works</Link>}</p>}
      {rows.length > 0 && (
        <div className="kept">
          <p>{here.length ? <><b>{cap(listOf(here))} {here.length === 1 ? 'stays' : 'stay'} in this browser.</b> The computers read stand-ins such as {such!.as}, and your browser puts the real ones back into the table. It can miss a name, so look before you send.</> : <><b>Your browser found no names or account numbers to keep back.</b> It can miss one, so look before you send.</>}</p>
          <details>
            <summary>See what they read</summary>
            <pre>{rows.map((r) => wentWith(r.file, asksFor('', columns.length ? columns : columnsIn(START)))).join('\n\n\u2014\n\n')}</pre>
          </details>
        </div>
      )}
    </div>
  );
}

/** "a", "a and b", "a, b and c" */
function andOf(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

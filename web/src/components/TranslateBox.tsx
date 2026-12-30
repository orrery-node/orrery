'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { attach, attachWords, PASTED, wentWith, type Attached } from '@/lib/attach';
import { LETTER, LETTER_NAME } from '@/data/letter';
import type { Paid } from '@/lib/live';
import { asksInto, ENGLISH, LANGUAGES, lookedAt, MOST_PARTS, readersOwn, type To } from '@/lib/translate';
import { fillPaper, paperFrom, partOf, type Heard, type Paper } from '@/lib/translated';
import { listOf, pieces, staying } from '@/lib/veil';

const KINDS = '.pdf,.docx,.eml,.txt,.md,application/pdf,message/rfc822,text/plain';
/** This site pays for so many in ten minutes. */
const AT_ONCE = 5;
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** What finds names is loaded with the paper. Without it nothing goes: nobody could say what is in it. */
const finder = () => import('@/lib/findprivate').catch(() => { throw new Error('Your browser could not load the part that finds names. Reload the page and add the paper again.'); });

/** A paper and its translation side by side, paragraph by paragraph. Opens with a letter in German that is made up. */
export default function TranslateBox() {
  const [paper, setPaper] = useState<Paper | null>(null), [sample, setSample] = useState(true);
  const [to, setTo] = useState<To>(ENGLISH), [made, setMade] = useState<To>(ENGLISH);
  const [said, setSaid] = useState<ReadonlyMap<number, string>>(new Map()), [parts, setParts] = useState<Record<number, Heard>>({}), [paid, setPaid] = useState<Paid[]>([]);
  const [words, setWords] = useState(''), [busy, setBusy] = useState(false), [over, setOver] = useState(false), [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null), own = useRef<To>(ENGLISH), chose = useRef(false);

  const empty = () => { setSaid(new Map()); setParts({}); setPaid([]); setNote(null); setError(null); };
  const take = async (f: Attached, made_up = false) => {
    const { keepBack } = await finder();
    empty();
    setPaper(paperFrom(keepBack(f)));
    setSample(made_up);
    setWords('');
    if (!chose.current) setTo(made_up && own.current.code === 'de' ? ENGLISH : own.current);
  };
  useEffect(() => {
    own.current = readersOwn(navigator.languages ?? []);
    void take({ name: LETTER_NAME, text: LETTER }, true).catch((e: Error) => setError(e.message));
    // Once, when the page opens.
  }, []);

  const add = async (f: File) => {
    try { await take(await attach(f.name, new Uint8Array(await f.arrayBuffer().catch(() => { throw new Error(`${f.name} could not be opened.`); })))); } catch (e) { setError((e as Error).message); }
  };
  const paste = (text: string) => { try { void take(attachWords(PASTED, text)).catch((e: Error) => setError(e.message)); } catch (e) { setError((e as Error).message); } };

  // Anywhere on the page: a file let go beside the box would otherwise open in place of the page.
  const drop = useRef(add), free = useRef(!busy);
  useEffect(() => { drop.current = add; free.current = !busy; });
  useEffect(() => {
    const hold = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setOver(free.current); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const letGo = (e: DragEvent) => {
      const f = e.dataTransfer?.files[0];
      setOver(false);
      if (!f) return;
      e.preventDefault();
      if (free.current) void drop.current(f);
    };
    window.addEventListener('dragover', hold);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', letGo);
    return () => { window.removeEventListener('dragover', hold); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', letGo); };
  }, []);

  const left = paper ? paper.paragraphs.length - (made.code === to.code ? said.size : 0) : 0, begun = said.size > 0 && made.code === to.code, whole = !!paper && !busy && begun && !left;
  const go = async () => {
    if (busy || !paper || !left) return;
    const have = begun ? said : new Map<number, string>();
    if (!begun) { setSaid(new Map()); setParts({}); }
    setMade(to);
    setError(null);
    setNote(null);
    setBusy(true);
    const stopped = await fillPaper(paper, to, have, {
      said: setSaid,
      on: (k, h) => setParts((x) => ({ ...x, [k]: h })),
      paid: (p) => setPaid((x) => [...x, p]),
    }, (url, init) => fetch(url, init), { again: (n, ms) => setNote(`${n === 1 ? 'One part is' : `${cap(COUNT[n] ?? String(n))} parts are`} missing something. Asking once more${ms ? ` in ${ms / 1000} seconds` : ''}.`) }).catch((e: Error) => e.message);
    setNote(null);
    setError(stopped);
    setBusy(false);
  };

  const here = staying(paper?.hidden), such = here.find((h) => h.kind === 'name') ?? here[0];
  const looks = useMemo(() => new Map(paper ? [...said].flatMap(([i, t]) => { const l = lookedAt(paper.paragraphs[i]!, t, made, paper.hidden); return l.length ? [[i, l] as const] : []; }) : []), [paper, said, made]);
  // A paragraph is looked at once the computer is done with it, and not while it is being written.
  const partBy = new Map(paper?.parts.flatMap((which, k) => which.map((i) => [i, k] as const)) ?? []), settled = (i: number) => !busy || parts[partBy.get(i)!]?.is === 'done';
  const text = paper ? paper.paragraphs.flatMap((_, i) => said.get(i) ?? []).join('\n\n') : '', cost = (paid.reduce((n, p) => n + Math.round(Number(p.cost ?? 0) * 1e6), 0) / 1e6).toFixed(6);
  const copy = () => void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); }, () => setError('This browser does not let a page copy. Save it as a file instead.'));
  const save = () => {
    const url = URL.createObjectURL(new Blob([`\ufeff${text}\n`], { type: 'text/plain;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `${paper!.name.replace(/\.[^.]*$/, '')} in ${made.name.replace(', ', ' ')}.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const count = paper?.paragraphs.join(' ').match(/\S+/g)?.length ?? 0, waits = paper ? paper.parts.length - AT_ONCE : 0;

  return (
    <div className="trl" data-over={over || undefined}>
      <div className="trl__top">
        {paper && (
          <p className="trl__have">
            <b>{paper.name}</b>
            <span>{count.toLocaleString('en-US')} words{sample && ', a letter we made up'}</span>
          </p>
        )}
        {paper && (
          <div className="trl__go">
            <label>
              <span className="sr">Translate it into</span>
              <select value={to.code} disabled={busy} onChange={(e) => { chose.current = true; setTo(LANGUAGES.find((l) => l.code === e.target.value)!); }}>
                {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </label>
            <button type="button" className={whole ? 'pill pill--gray' : 'pill'} disabled={busy || whole} onClick={() => void go()}>{busy ? 'Translating' : whole ? 'Translated' : begun ? 'Translate the rest' : 'Translate it'}</button>
          </div>
        )}
      </div>

      {error && <p className="trl__error" role="alert">{error}</p>}
      {note && <p className="trl__note" role="status">{note}</p>}
      {whole && (
        <p className="trl__said" role="status">
          {looks.size ? <><b>Look at {looks.size === 1 ? 'one paragraph' : `${COUNT[looks.size] ?? looks.size} paragraphs`} again.</b> {looks.size === 1 ? 'It is' : 'They are'} marked below. Every other number, date and name came through.</> : <><b>Every paragraph is there, with every number, date and name in it.</b> Your browser looked each one up. Whether a sentence says the same is more than it can tell.</>}
        </p>
      )}

      {paper ? (
        <ol className="trl__rows">
          {paper.paragraphs.map((p, i) => {
            const k = partBy.get(i)!, t = said.get(i), h = parts[k], first = paper.parts[k]![0] === i, look = settled(i) ? looks.get(i) : undefined;
            const firstOpen = paper.parts[k]!.find((n) => !said.has(n)) === i;
            return (
              <li key={i} data-look={look ? '' : undefined}>
                <p className="trl__from">{pieces(p, here).map((x, n) => (typeof x === 'string' ? <Fragment key={n}>{x}</Fragment> : <mark key={n} title={`Goes as ${x.as}`}>{x.words.find((w) => p.includes(w)) ?? x.show}</mark>))}</p>
                <div className="trl__to">
                  {t ? <p lang={made.code} dir="auto">{t}</p> : firstOpen && h ? <p className="trl__is">{h.is === 'asking' ? (h.by ? `Sealing it to ${h.by}` : 'Picking a computer') : h.is === 'reading' ? `${h.by} is reading it` : h.is === 'missed' ? h.why : ''}</p> : first && i === 0 && !busy && !begun ? <p className="trl__is">The {to.name.split(',')[0]} will stand here.</p> : null}
                  {look && <small>Look at this one again: {look.join('. ')}.</small>}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="trl__add">
          <button type="button" className="trl__drop" onClick={() => input.current?.click()}>
            <b>Add the paper</b>
            <span>Drop a PDF, a Word file, an email or text here, or choose one</span>
          </button>
          <div>
            <textarea value={words} aria-label="The words of the paper" placeholder="Or paste its words" onChange={(e) => setWords(e.target.value)} onPaste={(e) => { const p = e.clipboardData.getData('text/plain'); if (words.trim() || !p.trim()) return; e.preventDefault(); paste(p); }} />
            {words.trim() && <button type="button" className="pill pill--gray" onClick={() => paste(words)}>Use these words</button>}
          </div>
        </div>
      )}

      <div className="trl__foot">
        {paper && paper.more > 0 && <p>This page takes about {Math.round((MOST_PARTS * 1500) / 2500)} pages of a paper. The last {paper.more} paragraphs of yours are left out.</p>}
        {waits > 0 && !whole && <p>It goes in {paper!.parts.length} parts, and this site pays for {COUNT[AT_ONCE]} of them every ten minutes. Press once more for the rest.</p>}
        {paper && (
          <p>
            {here.length ? <><b>{cap(listOf(here))} {here.length === 1 ? 'stays' : 'stay'} in this browser.</b> The computer that translates reads stand-ins such as {such!.as}, and your browser puts the real ones back. It can miss one, so look before you send.</> : <><b>Your browser found no names or account numbers to keep back.</b> It can miss one, so look before you send.</>}
            {whole && paid.length > 0 && <> This site paid ${cost} for the translation.</>}
          </p>
        )}
        <div className="trl__acts">
          {begun && !busy && <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy the translation'}</button>}
          {begun && !busy && <button type="button" onClick={save}>Save it as text</button>}
          {paper && !busy && <button type="button" onClick={() => input.current?.click()}>{sample ? 'Add your paper' : 'Another paper'}</button>}
          {paper && !busy && <button type="button" onClick={() => { empty(); setPaper(null); }}>Paste words</button>}
          {!paper && <button type="button" onClick={() => void take({ name: LETTER_NAME, text: LETTER }, true)}>Show the letter</button>}
        </div>
        {paper && here.length > 0 && (
          <details>
            <summary>See what it reads</summary>
            <pre>{paper.parts.map((which) => wentWith(partOf(paper, which, to), asksInto(to))).join('\n\n')}</pre>
          </details>
        )}
      </div>
      <input ref={input} type="file" accept={KINDS} hidden aria-label="The paper" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void add(f); }} />
    </div>
  );
}

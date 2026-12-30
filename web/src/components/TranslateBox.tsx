'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { attachWords, PASTED, wentWith } from '@/lib/attach';
import { LETTER, LETTER_NAME } from '@/data/letter';
import type { Paid } from '@/lib/live';
import { openFile } from '@/lib/openfile';
import { asksInto, ENGLISH, LANGUAGES, lookedAt, MOST_PARTS, readersOwn, UNNUMBERED, type To } from '@/lib/translate';
import { fillPaper, paperFrom, partOf, textOf, type Heard, type Paper } from '@/lib/translated';
import { inOtherLetters, listOf, pieces, staying } from '@/lib/veil';
import { showPhoto } from './showPhoto';

/** `photo`: the computer that read it off one. */
type Read = { name: string; text: string; photo?: string };
const KINDS = '.pdf,.docx,.eml,.txt,.md,application/pdf,message/rfc822,text/plain,image/*';
const NOT_LATIN = 'It knows names in Latin letters only, and any other name goes along as it is written. Look before you send.';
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
  const [said, setSaid] = useState<ReadonlyMap<number, string>>(new Map()), [parts, setParts] = useState<Record<number, Heard>>({}), [paid, setPaid] = useState<Paid[]>([]), [bare, setBare] = useState<ReadonlySet<number>>(new Set());
  const [readBy, setReadBy] = useState<string | null>(null), [words, setWords] = useState(''), [busy, setBusy] = useState(false), [opening, setOpening] = useState(false), [over, setOver] = useState(false), [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null), own = useRef<To>(ENGLISH), chose = useRef(false), latest = useRef(0);

  const empty = () => { setSaid(new Map()); setParts({}); setPaid([]); setBare(new Set()); setNote(null); setError(null); };
  /** Opens a paper. Until it is there nothing is sent: what is on the page is the one before. */
  const take = async (reads: () => Read | Promise<Read>, made_up = false) => {
    const mine = ++latest.current;
    setOpening(true);
    try {
      const [f, { alsoFound }] = await Promise.all([reads(), finder()]);
      if (mine !== latest.current) return;
      const next = paperFrom(f, (text) => alsoFound(text, text, []));
      empty();
      setPaper(next);
      setReadBy(f.photo ?? null);
      setSample(made_up);
      setWords('');
      if (!chose.current) setTo(made_up && own.current.code === 'de' ? ENGLISH : own.current);
    } catch (e) {
      if (mine === latest.current) setError((e as Error).message);
    } finally {
      if (mine === latest.current) setOpening(false);
    }
  };
  const letter = () => void take(() => ({ name: LETTER_NAME, text: LETTER }), true);
  useEffect(() => {
    own.current = readersOwn(navigator.languages ?? []);
    letter();
    // Once, when the page opens.
  }, []);

  const add = (f: File) => take(() => openFile(f, showPhoto));
  const paste = (text: string) => void take(async () => attachWords(PASTED, text));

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
    if (busy || opening || !paper || !left) return;
    const have = begun ? said : new Map<number, string>();
    if (!begun) { setSaid(new Map()); setParts({}); setBare(new Set()); }
    setMade(to);
    setError(null);
    setNote(null);
    setBusy(true);
    const stopped = await fillPaper(paper, to, have, {
      said: setSaid,
      on: (k, h) => setParts((x) => ({ ...x, [k]: h })),
      paid: (p) => setPaid((x) => [...x, p]),
      bare: (i) => setBare((x) => new Set([...x, i])),
    }, (url, init) => fetch(url, init), { again: (n, ms) => setNote(`${n === 1 ? 'One part is' : `${cap(COUNT[n] ?? String(n))} parts are`} missing something. Asking once more${ms ? ` in ${ms / 1000} seconds` : ''}.`) }).catch((e: Error) => e.message);
    setNote(null);
    setError(stopped);
    setBusy(false);
  };

  const here = staying(paper?.hidden), such = here.find((h) => h.kind === 'name') ?? here[0];
  const looks = useMemo(() => new Map(paper ? [...said].flatMap(([i, t]) => { const l = [...(bare.has(i) ? [UNNUMBERED] : []), ...lookedAt(paper.paragraphs[i]!, t, made, paper.hidden)]; return l.length ? [[i, l] as const] : []; }) : []), [paper, said, made, bare]);
  // A paragraph is looked at once the computer is done with it, and not while it is being written.
  const partBy = new Map(paper?.parts.flatMap((which, k) => which.map((i) => [i, k] as const)) ?? []), settled = (i: number) => !busy || parts[partBy.get(i)!]?.is === 'done';
  const text = paper ? textOf(paper, said) : '', cost = (paid.reduce((n, p) => n + Math.round(Number(p.cost ?? 0) * 1e6), 0) / 1e6).toFixed(6);
  const copy = () => void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); }, () => setError('This browser does not let a page copy. Save it as a file instead.'));
  const save = () => {
    const url = URL.createObjectURL(new Blob([`\ufeff${text}\n`], { type: 'text/plain;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `${paper!.name.replace(/\.[^.]*$/, '')} in ${made.name.replace(', ', ' ')}.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const others = useMemo(() => !!paper && inOtherLetters(paper.paragraphs.join('\n')), [paper]);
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
            <button type="button" className={whole ? 'pill pill--gray' : 'pill'} disabled={busy || opening || whole} onClick={() => void go()}>{busy ? 'Translating' : opening ? 'Opening it' : whole ? 'Translated' : begun ? 'Translate the rest' : 'Translate it'}</button>
          </div>
        )}
      </div>

      {paper && readBy && <p className="trl__note">{readBy} read this off your photo, and saw what you left uncovered. It can misread a number, so compare it with the paper.</p>}
      {error && <p className="trl__error" role="alert">{error}</p>}
      {note && <p className="trl__note" role="status">{note}</p>}
      {whole && (
        <p className="trl__said" role="status">
          {looks.size ? <><b>Look at {looks.size === 1 ? 'one paragraph' : `${COUNT[looks.size] ?? looks.size} paragraphs`} again.</b> {looks.size === 1 ? 'It is' : 'They are'} marked below. Every other number, date and name came through.</> : <><b>{paper!.more ? 'Every paragraph this page took is there' : 'Every paragraph is there'}, with every number, date and name in it.</b> Your browser looked each one up. Whether a sentence says the same is more than it can tell.</>}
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
            <span>Drop a PDF, a Word file, a photo, an email or text here, or choose one</span>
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
            {here.length ? <><b>{readBy ? `From here on, ${listOf(here)}` : cap(listOf(here))} {here.length === 1 ? 'stays' : 'stay'} in this browser.</b> The computer that translates reads stand-ins such as {such!.as}, and your browser puts the real ones back. {others ? NOT_LATIN : 'It can miss one, so look before you send.'}</> : <><b>Your browser found no names or account numbers to keep back.</b> {others ? NOT_LATIN : 'It can miss one, so look before you send.'}</>}
            {whole && paid.length > 0 && <> This site paid ${cost} for the translation.</>}
          </p>
        )}
        <div className="trl__acts">
          {begun && !busy && <button type="button" onClick={copy}>{copied ? 'Copied' : left ? 'Copy it, the rest as it was' : 'Copy the translation'}</button>}
          {begun && !busy && <button type="button" onClick={save}>Save it as text</button>}
          {paper && !busy && <button type="button" onClick={() => input.current?.click()}>{sample ? 'Add your paper' : 'Another paper'}</button>}
          {paper && !busy && <button type="button" onClick={() => { latest.current++; setOpening(false); empty(); setPaper(null); }}>Paste words</button>}
          {!paper && <button type="button" onClick={letter}>Show the letter</button>}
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

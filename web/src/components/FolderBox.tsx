'use client';

import Link from 'next/link';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { askSealed, type Turn } from '@/lib/asksealed';
import type { Attached } from '@/lib/attach';
import { lengthOf } from '@/lib/closest';
import type { Who } from '@/lib/findprivate';
import { Folder, sourced, type Found, type Went } from '@/lib/folder';
import type { Paid } from '@/lib/live';
import { dropped, NONE, papersFrom, picked, type Named, type Papers } from '@/lib/papersin';
import { listOf, staying, type Hidden } from '@/lib/veil';
import Ahead from './Ahead';
import { LookedIn } from './LookedUp';
import PaperMap from './PaperMap';
import Words from './Words';

/** What goes along with one question: the larger box, less the question, the turns before it and what the model is told. */
const PARTS = 11_000;
const ASK = ['Which of these renew on their own, and by when do I have to say no?', 'What do I pay every month?', 'What is in here?'];
const finder = () => import('@/lib/findprivate').catch(() => { throw new Error('Your browser could not load the part that finds names in a file. Reload the page and add the folder again.'); });
const many = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const firstOf = (all: readonly string[], most: number) => `${all.slice(0, most).join(', ')}${all.length > most ? ` and ${all.length - most} more` : ''}`;

/** One question, what went with it and what came back. */
type One = { q: string; found: Found; by: string; reading: boolean; text: string; paid: Paid | null };

/** The name of a file without its folders, unless another one is called the same. */
const shortly = (name: string, all: readonly { name: string }[]): string => { const last = name.slice(name.lastIndexOf('/') + 1); return all.some((d) => d.name !== name && d.name.slice(d.name.lastIndexOf('/') + 1) === last) ? name : last; };

/** An answer with the files it speaks of in place of their numbers. A file is a button: it opens what of it was read. */
function Answer({ text, live, went, open, onOpen, called }: { text: string; live: boolean; went: readonly Went[]; open: number | null; onOpen: (n: number) => void; called: (name: string) => string }) {
  // A number that is not whole yet would be there for a moment and gone.
  const now = live ? text.replace(/\s*\[[^\]]{0,40}$/, '') : text;
  return sourced(now, went).map((s, i) => ('text' in s ? <Words key={i} text={s.text} live={live} /> : s.from.map((w) => <button key={`${i} ${w.n}`} type="button" className="fold__src" aria-expanded={open === w.n} onClick={() => onOpen(w.n)}>{called(w.name)}</button>)));
}

/** A folder in, questions about all of it. The browser reads and searches; the network gets the paragraphs that are lit. */
export default function FolderBox() {
  const [papers, setPapers] = useState<Papers>(NONE), [far, setFar] = useState<{ read: number; of: number } | null>(null);
  const [typed, setTyped] = useState(''), [peek, setPeek] = useState(''), [talk, setTalk] = useState<One[]>([]), [open, setOpen] = useState<{ at: number; n: number } | null>(null);
  const [busy, setBusy] = useState(false), [over, setOver] = useState(false), [error, setError] = useState<string | null>(null);
  const folder = useMemo(() => new Folder(papers.docs), [papers.docs]), sizes = useMemo(() => folder.sizes(), [folder]), due = useMemo(() => folder.due(), [folder]);
  const whole = useRef<HTMLInputElement>(null), some = useRef<HTMLInputElement>(null), end = useRef<HTMLDivElement>(null);
  /** One conversation: the numbers its files go under, and the names that stay here with what stands for them. */
  const numbers = useRef(new Map<number, number>()), kept = useRef<{ hidden: Hidden[]; seen: string }>({ hidden: [], seen: '' }), known = useRef(new Map<number, Went>()), whose = useRef<{ docs: Papers['docs']; who: Who } | null>(null);

  const add = async (coming: Promise<Named[]> | Named[]) => {
    setError(null);
    setFar({ read: 0, of: 0 });
    try {
      const files = await coming;
      const next = await papersFrom(files, papers, (read, of) => setFar({ read, of }));
      if (next.docs.length === papers.docs.length && !next.same) throw new Error(next.without.length ? `There are no words to read in it: ${firstOf(next.without.slice(papers.without.length), 3)}.` : 'There is nothing to read in it. PDF, Word, email, text and CSV files are read here.');
      setPapers(next);
      fresh();
    } catch (e) { setError((e as Error).message); }
    setFar(null);
  };
  const fresh = () => { setTalk([]); setOpen(null); setError(null); numbers.current.clear(); known.current.clear(); kept.current = { hidden: [], seen: '' }; };
  const sample = () => void add(import('@/lib/samplefolder').then((m) => m.sampleFolder()).catch(() => { throw new Error('They could not be loaded. Try again in a moment.'); }));

  const drop = useRef(add), free = useRef(true);
  useEffect(() => { drop.current = add; free.current = !busy && !far; });
  useEffect(() => {
    const hold = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setOver(free.current); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const letGo = (e: DragEvent) => {
      setOver(false);
      if (!e.dataTransfer?.items.length) return;
      e.preventDefault();
      if (free.current) void drop.current(dropped(e.dataTransfer.items));
    };
    window.addEventListener('dragover', hold);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', letGo);
    return () => { window.removeEventListener('dragover', hold); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', letGo); };
  }, []);

  const last = talk.at(-1), before = last?.q, typing = useDeferredValue(typed.trim() || peek);
  /** What would go, while the question is being typed or one of the page's own is looked at. */
  const would = useMemo(() => (typing.length > 2 && papers.docs.length ? folder.find(typing, PARTS, { before }) : null), [folder, typing, before, papers.docs.length]);
  const shown = would ?? last?.found ?? null;
  const lit = useMemo(() => new Map((shown?.went ?? []).map((w) => [w.doc, w.at.length ? w.at : [0]])), [shown]);
  const parts = sizes.reduce((n, s) => n + s, 0), going = [...lit.values()].reduce((n, p) => n + p.length, 0);

  const ask = async (q: string) => {
    if (busy || !q.trim() || !papers.docs.length) return;
    setBusy(true);
    setError(null);
    setTyped('');
    setPeek('');
    const found = folder.find(q, PARTS, { before, numbers: numbers.current });
    for (const w of found.went) known.current.set(w.n, w);
    const one: One = { q: q.trim(), found, by: '', reading: false, text: '', paid: null };
    const now = (to: Partial<One>) => setTalk((t) => [...t.slice(0, -1), { ...t.at(-1)!, ...to }]);
    setTalk((t) => [...t, one]);
    setOpen(null);
    try {
      const { alsoFound, whoIn } = await finder();
      if (whose.current?.docs !== papers.docs) whose.current = { docs: papers.docs, who: whoIn(papers.docs.map((d) => d.text)) };
      const { who } = whose.current;
      // What is in the files is known before the question is read: a firm they name in full may be one word in it.
      for (const words of [found.text, q]) { kept.current.seen += `\n${words}`; kept.current.hidden = alsoFound(words, kept.current.seen, kept.current.hidden, who); }
      const file: Attached = { name: 'folder', text: found.text, hidden: kept.current.hidden, folder: true };
      const turns: Turn[] = talk.map((t) => ({ q: t.q, a: t.text }));
      let text = '', paid = null as Paid | null;
      await askSealed(q.trim(), last?.paid?.model ?? null, (e) => {
        if (e.t === 'asking') { text = ''; now({ by: e.name, reading: false, text }); }
        else if (e.t === 'reading') now({ reading: true });
        else if (e.t === 'node') now({ by: e.name, reading: false });
        else if (e.t === 'text') now({ text: (text += e.d) });
        else if (e.t === 'paid') now({ paid: (paid = e) });
      }, (url, init) => fetch(url, init), last?.paid ? { node: last.paid.provider.address, turns } : undefined, file);
      if (!paid) throw new Error('The answer broke off. Ask again.');
    } catch (e) {
      setError(e instanceof TypeError ? 'The request did not reach the site. Try again in a moment.' : (e as Error).message);
      setTalk((t) => t.slice(0, -1));
      setTyped(q);
    }
    setBusy(false);
  };
  useEffect(() => { if (talk.length > 1) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [talk.length]);

  const files = papers.docs.length, words = useMemo(() => (files ? lengthOf(papers.docs.map((d) => d.text).join('\n')) : ''), [papers.docs, files]);
  const hid = staying(kept.current.hidden), called = (name: string) => shortly(name, papers.docs);
  return (
    <div className="ask fold">
      {!files ? (
        <div className="att__mail" data-over={over || undefined}>
          <button type="button" className="att__drop" disabled={!!far} onClick={() => whole.current?.click()}>
            <b>{far ? (far.of ? `Reading ${far.read.toLocaleString('en-US')} of ${far.of.toLocaleString('en-US')}` : 'Opening it') : 'Pick a folder'}</b>
            <span>{far ? 'In this browser, and nowhere else' : 'Or drop one here. Nothing is uploaded: your browser opens the files where they are'}</span>
          </button>
          <p className="att__none">
            <button type="button" className="att__try" disabled={!!far} onClick={() => some.current?.click()}>Pick single files</button> instead, or take <button type="button" className="att__try" disabled={!!far} onClick={sample}>a folder we made up</button>.
          </p>
        </div>
      ) : (
        <>
          <div className="fold__has">
            <p><b>{many(files, 'file')}, {words}.</b> {many(parts, 'paragraph')}, all of them in this browser{shown ? '' : ', and none has left it'}.</p>
            <button type="button" className="att__try" disabled={busy || !!far} onClick={() => whole.current?.click()}>{far ? 'Reading' : 'Add another folder'}</button>
            <button type="button" className="att__try" disabled={busy || !!far} onClick={() => { setPapers(NONE); setTyped(''); fresh(); }}>Close it</button>
          </div>
          <PaperMap sizes={sizes} lit={lit} label={`${many(parts, 'paragraph')} in ${many(files, 'file')}${going ? `, ${going} of which go with the question` : ''}`} />
          <p className="fold__goes" role="status">
            {shown
              ? <><b>{going} of {parts.toLocaleString('en-US')} {would ? 'would go' : 'went'}</b>{shown.heads ? ', the beginning of each file: ' : ' out of '}{firstOf(shown.went.map((w) => called(w.name)), 4)}.{shown.more ? ` ${many(shown.more, 'more file')} ${shown.more === 1 ? 'has' : 'have'} something close to it and did not fit.` : ''}</>
              : 'Each square is a paragraph. Type a question, and the ones that would go with it light up.'}
          </p>
        </>
      )}
      <input ref={whole} type="file" multiple hidden aria-label="The folder" {...{ webkitdirectory: '' }} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void add(picked(f)); }} />
      <input ref={some} type="file" multiple hidden aria-label="The files" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void add(picked(f)); }} />

      {talk.length > 0 && (
        <article className="ask__run" aria-live="polite" aria-busy={busy}>
          {talk.map((t, i) => {
            const live = busy && i === talk.length - 1, shownPart = open?.at === i ? t.found.went.find((w) => w.n === open.n) ?? known.current.get(open.n) : undefined;
            return (
              <section key={i} className="fold__one">
                <h2>{t.q}</h2>
                {live && !t.text && <p className="fold__way" role="status">{t.by ? (t.reading ? `${t.by} is reading ${many(t.found.parts, 'paragraph')}` : `Sealing it to ${t.by}`) : 'Picking a computer'}</p>}
                {t.text && <p className="ask__a"><Answer text={t.text} live={live} called={called} went={[...known.current.values()]} open={open?.at === i ? open.n : null} onOpen={(n) => setOpen((o) => (o?.at === i && o.n === n ? null : { at: i, n }))} />{live && <i aria-hidden="true" />}</p>}
                {shownPart && (
                  <blockquote className="fold__part">
                    <b>{shownPart.name}</b>
                    {shownPart.parts.map((p, k) => <p key={k}>{p}</p>)}
                  </blockquote>
                )}
                {t.paid && <LookedIn answer={t.text} docs={papers.docs} known={[...known.current.values()]} went={t.found.went} sent={t.found.text} asked={t.q} />}
                {t.paid && (
                  <p className="fold__paid">
                    <Link href={`/address/${t.paid.provider.address}`}>{t.paid.provider.name}</Link>{t.paid.outside ? ', a computer we don\u2019t run,' : ', a node we run,'} read {many(t.found.parts, 'paragraph')} and none of the names of your files. {t.paid.cost ? `This site paid it $${t.paid.cost}` : 'This site pays it'}, and carried a box it can&apos;t open.
                  </p>
                )}
              </section>
            );
          })}
          <div ref={end} />
        </article>
      )}

      {files > 0 && (
        <>
          {!talk.length && (
            <ul className="fold__try">
              {ASK.map((q) => <li key={q}><button type="button" disabled={busy} onPointerEnter={() => setPeek(q)} onPointerLeave={() => setPeek('')} onFocus={() => setPeek(q)} onBlur={() => setPeek('')} onClick={() => void ask(q)}>{q}</button></li>)}
            </ul>
          )}
          <form className="ask__own" data-over={over || undefined} onSubmit={(e) => { e.preventDefault(); void ask(typed); }}>
            <label className="sr" htmlFor="fold-q">Your question about the folder</label>
            <input id="fold-q" value={typed} maxLength={400} autoComplete="off" enterKeyHint="send" placeholder={talk.length ? 'Ask on' : 'Ask about all of them'} onChange={(e) => setTyped(e.target.value)} />
            <button className="pill" type="submit" disabled={busy || !typed.trim()}>{busy ? 'Asking' : 'Ask'}</button>
          </form>
          <div className="kept">
            <p>{hid.length ? <><b>{listOf(hid).replace(/^./, (c) => c.toUpperCase())} {hid.length === 1 ? 'stays' : 'stay'} in this browser.</b> The AI reads stand-ins such as {(hid.find((h) => h.kind === 'name') ?? hid[0]!).as}, and your browser puts the real ones back. It can miss a name.</> : <>Names, addresses and account numbers your browser finds in a paragraph stay here too. The AI reads stand-ins. It can miss a name, so look before you send.</>}</p>
            {would && <details><summary>See the paragraphs that would go</summary><pre>{would.text}</pre></details>}
            {(papers.without.length > 0 || papers.same > 0 || papers.other > 0) && <p>{[papers.without.length ? `Not read: ${firstOf(papers.without, 3)}.` : '', papers.same ? `${many(papers.same, 'file')} with the same words as another.` : '', papers.other ? `${many(papers.other, 'file')} of other kinds, not opened.` : ''].filter(Boolean).join(' ')}</p>}
            {talk.length > 0 && !busy && <p><button type="button" className="att__try" onClick={fresh}>Start over with a new question</button></p>}
          </div>
          {!talk.length && <Ahead key={files} due={due} docs={papers.docs} called={called} />}
        </>
      )}
      {error && <p className="try__error" role="alert">{error}</p>}
    </div>
  );
}

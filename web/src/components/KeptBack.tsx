'use client';

import { useMemo, useRef, useState } from 'react';
import { billOf, clausesOf, isAll, isLong, keysOf, keysOut, labsOf, leaving, noCharges, resumeOf, rhythmOf, statementOf, wentWith, type Attached } from '@/lib/attach';
import { BILL_QUESTIONS, STATEMENT_ABOUT, STATEMENT_QUESTIONS } from '@/lib/questions';
import { ITSELF, resumeText } from '@/lib/resume';
import { COUNTED, rhythmText } from '@/lib/rhythm';
import { rowsIn, statementText } from '@/lib/statement';
import { MoreMonths } from './Attach';
import Changes from './Changes';
import Charges from './Charges';
import Dates from './Dates';
import Beat from './Beat';
import GoesOut from './GoesOut';
import Results from './Results';
import Ring from './Ring';
import TheJob from './TheJob';
import { inOtherLetters, listOf, pieces, standIns, staying, type Hidden } from '@/lib/veil';

/** As much of a file as anybody goes through by eye. */
const MOST_SHOWN = 20_000;
const some = (text: string) => (text.length > MOST_SHOWN ? `${text.slice(0, text.lastIndexOf(' ', MOST_SHOWN))} \u2026` : text);
/** The one to speak of: a person before anything else. */
const example = (here: Hidden[]): Hidden | undefined => here.find((h) => h.kind === 'name') ?? here[0];
const stay = (here: Hidden[]) => (here.length === 1 ? 'stays' : 'stay');

/** What stays in this browser of a file somebody is about to ask about, and what the computer that answers reads in its
 * place. Everything found can be sent as it is after all, and a word that was missed can be kept back too. */
export default function KeptBack({ file, onChange, onOther, onMonths, onTurn, onJob, open }: { file: Attached; onChange: (hidden: Hidden[]) => void; /** Another version of the same contract. */ onOther?: (f: File) => void; /** More months of a statement. */ onMonths?: (f: File[]) => void; /** The two versions are the other way round. */ onTurn?: () => void; /** A job put beside a résumé, or taken away again. Whether it read like one. */ onJob?: (text: string | null) => Promise<boolean>; /** The text is what somebody pressed for. */ open?: boolean }) {
  const [own, setOwn] = useState(''), [missing, setMissing] = useState<string | null>(null);
  const hidden = file.hidden ?? [], here = staying(hidden), ring = keysOf(file), say = (ring && here.find((h) => h.kind === 'key')) || example(here), long = isLong(leaving(file));
  const others = useMemo(() => inOtherLetters(file.text), [file.text]);
  const clauses = clausesOf(file);
  const labs = labsOf(file), bill = labs ? null : billOf(file), statement = labs || bill ? null : statementOf(file), resume = labs || bill || statement ? null : resumeOf(file), sums = useMemo(() => noCharges(file), [file]), rhythm = rhythmOf(file);
  /** The lines of a statement in which nothing comes back yet. */
  const lines = useMemo(() => (statement || labs || bill || sums || resume || ring || file.chat || file.mail || file.page || file.twice || isAll(file) ? 0 : rowsIn(file.text).length), [file, statement, labs, bill, sums, resume, ring]);
  const shown = useMemo(() => pieces(some(statement ? [...STATEMENT_QUESTIONS.map((q, i) => `\u201c${q}\u201d takes along:\n${statementText(statement, STATEMENT_ABOUT[i])}`), `A question of your own takes along:\n${statementText(statement)}`, `and the lines closest to it:\n${file.text}`].join('\n\n') : resume ? resumeText(resume) + ITSELF + resume.body : rhythm ? rhythmText(rhythm) + COUNTED + file.text : keysOut(file).text), staying(keysOut(file).hidden)), [file, statement, resume, rhythm, ring]);

  /** A photo has been read by somebody's computer already, before anything could be kept back from it. */
  const read = file.photo && <p className="kept__photo"><b>{file.photo} read this off your photo, and saw what you left uncovered.</b> It can misread a number, so compare it with the paper.</p>;

  if (labs) return <>{read}<Results l={labs} photo={!!file.photo} stays={listOf(here)} goes={leaving(file).text} open={open} /></>;
  if (bill) return <>{read}<Charges b={bill} photo={!!file.photo} stays={listOf(here)} goes={[`\u201c${BILL_QUESTIONS[0]}\u201d and \u201c${BILL_QUESTIONS[1]}\u201d take along:\n${wentWith(file, BILL_QUESTIONS[0])}`, `\u201c${BILL_QUESTIONS[2]}\u201d takes along:\n${wentWith(file, BILL_QUESTIONS[2])}`, `A question of your own takes along:\n${leaving(file).text}`].join('\n\n')} open={open} /></>;

  const flip = (h: Hidden) => onChange(hidden.map((x) => {
    if (x !== h) return x;
    const { go, ...rest } = x;
    return go ? rest : { ...rest, go: true };
  }));
  const add = () => {
    const word = own.trim(), kind = /^\p{Lu}[\p{L}\p{M}'\u2019 .-]+$/u.test(word) ? ('name' as const) : ('word' as const);
    if (!word) return;
    const list = standIns([{ kind, show: word, words: [word] }], file.text, hidden);
    if (!pieces(file.text, list.slice(-1)).some((p) => typeof p !== 'string')) return setMissing(word);
    setMissing(null);
    setOwn('');
    onChange(list);
  };

  return (
    <div className="kept">
      {read}
      {file.pair && <Changes pair={file.pair} onTurn={onTurn} />}
      {statement && <GoesOut s={statement} between={file.between} more={onMonths && <MoreMonths onFiles={onMonths}>Add more months, or another account</MoreMonths>} />}
      {resume && <Dates r={resume} />}
      {rhythm && <Beat r={rhythm} />}
      {ring && <Ring key={file.name + file.text.length} keys={ring} text={file.text} />}
      {resume && <TheJob job={resume.job} worked={resume.worked} onJob={onJob} />}
      {lines > 0 && !clauses.length && (
        <div className="kept__found">
          <p><b>{lines} lines of a statement, and nothing in them comes back yet</b></p>
          <p>A monthly charge has to be there three times before your browser takes it for one that comes back. {onMonths && <MoreMonths onFiles={onMonths}>Add more months</MoreMonths>}</p>
        </div>
      )}
      {sums && (
        <div className="kept__found">
          <p><b>This bill says what it comes to, and not what for</b></p>
          <p>Ask the billing office for the itemized one, with every charge, its date and its code. Drop that here, and your browser goes through it line by line.</p>
        </div>
      )}
      <p>
        {say
          ? <><b>{file.photo ? `From here on, ${listOf(here)} ${stay(here)}` : `${listOf(here).replace(/^a/, 'A')} ${stay(here)}`} in this browser.</b> The computer that answers reads {say.as} {say.kind === 'key' && ring ? <>where {say.show.slice(1, -1)} stood.</> : <>instead of {say.show}, and the real {say.kind === 'name' ? 'name' : 'one'} goes back into its answer here.</>}</>
          : <><b>No names or numbers {hidden.length ? 'are kept back' : 'were found in it'}.</b> The computer that answers reads it as it is.</>}
        {others ? (file.chat ? ' In these letters your browser only knows who is speaking, and other names are still in it. Look before you ask.' : ' Your browser knows names in Latin letters only, and the others are still in it. Look before you ask.') : ' Your browser can miss a name, so look before you ask.'}{statement ? ' Each question below takes along what was found on it, and none of the lines. One you write takes all that was found and the lines closest to it.' : long && (rhythm ? ' It is long, so its end goes, and with a question of your own the lines closest to that.' : ' It sends the parts closest to your question.')} This site can&apos;t read any of it.
      </p>
      {file.mail && file.mail.length > 0 && (
        <div className="kept__found">
          <p><b>Your browser looked at the addresses in it</b></p>
          <ul>{file.mail.map((f) => <li key={f}>{f}</li>)}</ul>
        </div>
      )}
      {clauses.length > 0 && !file.pair && !resume && (
        <div className="kept__found kept__clauses">
          <p><b>Your browser picked out {clauses.length} lines people read too late</b></p>
          <dl>{clauses.map((c, i) => <div key={i}><dt>{c.k === clauses[i - 1]?.k ? <span className="sr">{c.k}</span> : c.k}</dt><dd>{c.at && <span className="num">{c.at}</span>}{c.say}</dd></div>)}</dl>
          <p>It looks for the words such lines are written with, so it can miss one.{onOther && <> Did they send another version? <OtherVersion onFile={onOther} /></>}</p>
        </div>
      )}
      <details open={open}>
        <summary>See what it reads</summary>
        <div className="kept__in">
          <div className="kept__who">
            {hidden.length > 0 && (
              <ul>
                {hidden.map((h) => (
                  <li key={h.as} data-go={h.go || undefined}>
                    <span><b>{h.as}</b>{h.show}</span>
                    {h.never ? <em>Never goes</em> : <button type="button" onClick={() => flip(h)} aria-label={h.go ? `Keep ${h.show} back` : `Send ${h.show} as it is`}>{h.go ? 'Keep back' : 'Send it'}</button>}
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={(e) => { e.preventDefault(); add(); }}>
              <label className="sr" htmlFor="kept-own">Another word to keep back</label>
              <input id="kept-own" value={own} maxLength={80} autoComplete="off" placeholder="Something it missed" onChange={(e) => { setOwn(e.target.value); setMissing(null); }} />
              <button type="submit" disabled={!own.trim()}>Keep back</button>
            </form>
            {missing && <p role="status">{`\u201c${missing}\u201d isn\u2019t in the text.`}</p>}
          </div>
          <pre>{shown.map((p, i) => (typeof p === 'string' ? p : <mark key={i} title={p.show}>{p.as}</mark>))}</pre>
        </div>
      </details>
    </div>
  );
}

function OtherVersion({ onFile }: { onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="att__try" onClick={() => input.current?.click()}>Add it and see what was changed</button>
      <input ref={input} type="file" accept=".pdf,.docx,.txt,.md,application/pdf,text/plain" hidden aria-label="The other version" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    </>
  );
}

/** After the answer: the words that went, just as that computer read them. */
export function WhatItRead({ file, asked }: { file: Attached; asked: string }) {
  const here = staying(file.hidden), sent = useMemo(() => some(wentWith(file, asked)), [file, asked]);
  const went = example(here.filter((h) => sent.includes(h.as)));
  return (
    <details className="kept__went">
      <summary>{went ? <>It read <b>{went.as}</b> where you see {went.show}</> : 'See what it read'}</summary>
      <pre>{sent}</pre>
    </details>
  );
}

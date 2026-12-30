'use client';

import { useMemo } from 'react';
import { lookedWords, lookUp } from '@/lib/amounts';
import { billOf, clausesOf, isAll, statementOf, wentWith, type Attached } from '@/lib/attach';
import { datedWords, lookUpDays, lookUpDaysOf } from '@/lib/days';
import { heldTo, type Doc, type Went } from '@/lib/folder';
import { lookUpQuotes, quotedWords, VERSIONS } from '@/lib/quotes';

/** Where a file's words are, as the sentences under an answer put it. */
export const placeOf = (f: Attached): string => (isAll(f) ? 'in your talks' : f.folder ? 'in your files' : f.page ? 'on the page' : f.chat ? 'in the chat' : f.mail ? 'in the email' : f.twice || clausesOf(f).length ? 'in the contract' : f.of ? 'on the statements' : billOf(f) ? 'on the bill' : statementOf(f) ? 'on the statement' : 'in the file');

/** What was looked up, as the sentences under an answer. */
function found(answer: string, text: string, went: string, asked: string, place: string, versions = false, held?: ReturnType<typeof heldTo>) {
  const looked = lookUp(answer, text, went, asked), days = held ? lookUpDaysOf(held.lines, held.files, asked) : lookUpDays(answer, text, went, asked), quoted = lookUpQuotes(answer, text, went);
  return [looked && lookedWords(looked, place, 'your browser'), quoted && quotedWords(quoted, versions ? VERSIONS : place), days && datedWords(days, place)] as const;
}
/** The same for an answer about a folder: in the whole of the files it names, and not in the parts alone. `known`: the files its
 * numbers stand for. `sent`: the parts that went. Once an answer is here, what it is about never changes. */
export function LookedIn({ answer, docs, known, went, sent, asked }: { answer: string; docs: readonly Doc[]; known: readonly Went[]; went: readonly Went[]; sent: string; asked: string }) {
  return <Said found={useMemo(() => {
    const held = heldTo(answer, known, went, (w) => docs[w.doc]!.text);
    return found(held.answer, held.files.join('\n\n'), sent, asked, 'in your files', false, held);
  }, [answer, sent])} />; // eslint-disable-line react-hooks/exhaustive-deps
}

/** Under an answer about a file: which of the amounts of money in it are not in that file, and how to get to them, and
 * whether what it puts in quotation marks is there word for word. The same for its dates, counted here from the ones the
 * file names. It is worked out here, from the answer and the file, and goes nowhere. `turns`: what was asked up to this answer, and those before it never change. */
export default function LookedUp({ answer, turns }: { answer: string; turns: readonly { q: string; file?: Attached | null }[] }) {
  return <Said found={useMemo(() => {
    const files = turns.flatMap((t) => (t.file ? [t.file] : []));
    if (!files.length) return [null, null, null];
    const text = files.flatMap((f) => [f.text, f.pair?.was.text ?? '', f.pair?.now.text ?? '']).join('\n'), went = turns.map((t) => (t.file ? wentWith(t.file, t.q) : '')).join('\n'), asked = turns.map((t) => t.q).join('\n');
    return found(answer, text, went, asked, files.length > 1 ? 'in what you added' : placeOf(files[0]), files.length === 1 && !!files[0].twice);
  }, [answer, turns.length])} />; // eslint-disable-line react-hooks/exhaustive-deps
}

function Said({ found: [sums, said, dated] }: { found: readonly [ReturnType<typeof found>[0], ReturnType<typeof found>[1], ReturnType<typeof found>[2]] }) {
  return (
    <>
      {said && (
        <div className="sums">
          {said.head && <p>{said.head}. Your browser compared {said.one ? 'it' : 'them'} with the file.</p>}
          {said.lines.length > 0 && (
            <ul>
              {said.lines.map((l) => (
                <li key={l.said}>
                  <q>{l.said}</q>
                  <span>{l.file ? <>There it says <q>{l.file.map((w, i) => <span key={i}>{i > 0 && ' '}{w.other ? <b>{w.say}</b> : w.say}</span>)}</q></> : l.says}</span>
                </li>
              ))}
              {said.more > 0 && <li>and {said.more} more</li>}
            </ul>
          )}
          {said.clauses && <p>{said.clauses}.</p>}
        </div>
      )}
      {dated && (
        <div className="sums">
          <p>{dated.head}{dated.lines.length ? '. Your browser counted for itself:' : '.'}</p>
          {dated.lines.length > 0 && (
            <ul>
              {dated.lines.map((l) => <li key={l.written}><b className="num">{l.written}</b> {l.says}</li>)}
              {dated.more > 0 && <li>and {dated.more} more</li>}
            </ul>
          )}
        </div>
      )}
      {sums && (
        <div className="sums">
          <p>{sums.head}. {sums.lines.length ? 'Your browser looked each one up:' : `Your browser looked ${sums.one ? 'it' : 'each one'} up, and can\u2019t tell whether it is the right one.`}</p>
          {sums.lines.length > 0 && (
            <ul>
              {sums.lines.map((l) => <li key={l.written}><b className="num">{l.written}</b> {l.says}</li>)}
              {sums.more > 0 && <li>and {sums.more} more</li>}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

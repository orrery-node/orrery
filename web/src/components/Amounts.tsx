'use client';

import { useMemo } from 'react';
import { lookedWords, lookUp } from '@/lib/amounts';
import { billOf, statementOf, wentWith, type Attached } from '@/lib/attach';

const placeOf = (f: Attached): string => (f.page ? 'on the page' : f.chat ? 'in the chat' : f.mail ? 'in the email' : f.twice ? 'in the contract' : f.of ? 'on the statements' : billOf(f) ? 'on the bill' : statementOf(f) ? 'on the statement' : 'in the file');

/** Under an answer about a file: which of the amounts of money in it are not in that file, and how to get to them. It is
 * worked out here, from the answer and the file, and goes nowhere. `turns`: what was asked up to this answer, and those
 * before it never change. */
export default function Amounts({ answer, turns }: { answer: string; turns: readonly { q: string; file?: Attached | null }[] }) {
  const said = useMemo(() => {
    const files = turns.flatMap((t) => (t.file ? [t.file] : []));
    if (!files.length) return null;
    const looked = lookUp(answer, files.flatMap((f) => [f.text, f.pair?.was.text ?? '', f.pair?.now.text ?? '']).join('\n'), turns.map((t) => (t.file ? wentWith(t.file, t.q) : '')).join('\n'), turns.map((t) => t.q).join('\n'));
    return looked && lookedWords(looked, files.length > 1 ? 'in what you added' : placeOf(files[0]), 'your browser');
  }, [answer, turns.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!said) return null;
  return (
    <div className="sums">
      <p>{said.head}. {said.lines.length ? 'Your browser looked each one up:' : `Your browser looked ${said.one ? 'it' : 'each one'} up, and can\u2019t tell whether it is the right one.`}</p>
      {said.lines.length > 0 && (
        <ul>
          {said.lines.map((l) => <li key={l.written}><b className="num">{l.written}</b> {l.says}</li>)}
          {said.more > 0 && <li>and {said.more} more</li>}
        </ul>
      )}
    </div>
  );
}

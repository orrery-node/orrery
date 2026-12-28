// An answer somebody already has, from whatever AI, held against the file it is about: every quote, clause number, amount
// of money and date in it, looked up by the same code that looks through the answers given here (lib/quotes, lib/amounts,
// lib/days). No model is asked, and nothing leaves the browser.
import { lookedWords, lookUp, moneyIn } from './amounts.ts';
import { datedWords, lookUpDays } from './days.ts';
import { lookUpQuotes, quotedWords } from './quotes.ts';

export type Kind = 'quote' | 'clause' | 'amount' | 'date';
/** One thing in an answer that a file can settle. `at`: where in the answer it stands, first to last letter, as often as it
 * does. `says`: what the browser found about it. `file`: the file's own words, and which of them the quote does not have. */
export type Held = { kind: Kind; said: string; at: [number, number][]; holds: boolean; says: string; file?: { say: string; other: boolean }[] };

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** Where some words stand in the answer, over line breaks and the marks of a quoted line. */
const places = (answer: string, said: string, once = false, before = '(?<![\\d.,$\u20ac\u00a3])', after = '(?![\\d]|[.,]\\d)'): [number, number][] => {
  const all = [...answer.matchAll(new RegExp(`${before}${said.split(/\s+/).map(escaped).join('[\\s>]+')}${after}`, 'gi'))].map((m): [number, number] => [m.index, m.index + m[0].length]);
  return once ? all.slice(0, 1) : all;
};

/** The one amount in the file somebody could have meant by an amount that isn't in it: the same digits in another order, or
 * all of them but one. None when there are several like that. */
function meant(written: string, inFile: ReturnType<typeof moneyIn>): string | null {
  const digits = (n: number): string => String(Math.round(n * 100)), said = moneyIn(written)[0], like = new Map<number, string>();
  if (!said) return null;
  const a = digits(said.n);
  if (a.length < 4) return null;
  for (const m of inFile) {
    const b = digits(m.n);
    if (b.length === a.length && b !== a && ([...a].sort().join('') === [...b].sort().join('') || [...a].filter((c, i) => c !== b[i]).length === 1)) like.set(m.n, m.written);
  }
  return like.size === 1 ? [...like.values()][0] : null;
}

/** Everything in an answer that can be looked up in the file, in the order the answer says it. `place`: "in the contract".
 * `sums`: what amounts are worked out from, which is the file unless the browser found something in it (lib/attach). */
export function hold(answer: string, file: string, place: string, sums = file, today = new Date()): Held[] {
  const quoted = lookUpQuotes(answer, file), money = lookUp(answer, file, sums, ''), dated = lookUpDays(answer, file, '', '', today), out: Held[] = [];
  for (const q of quoted?.quotes ?? []) {
    const line = quotedWords({ quotes: [q], clauses: [] }, place).lines[0];
    out.push({ kind: 'quote', said: q.said, at: places(answer, q.said, true, '', ''), holds: q.is === 'there', says: line?.says ?? `is ${place}, word for word`, ...(line?.file ? { file: line.file } : {}) });
  }
  for (const n of quoted?.clauses ?? []) out.push({ kind: 'clause', said: `Clause ${n}`, at: places(answer, n, false, '(?:(?:clause|section|paragraph|article)\\s+|(?<=(?:clauses|sections|paragraphs|articles|\u00a7|,|and|or|&|to|\u2013|-)\\s?))', '(?!\\d|\\.\\d)'), holds: false, says: `isn\u2019t ${place}` });
  // What stands inside a quote is settled with the quote.
  const inside = ([a, b]: [number, number]): boolean => out.some((h) => h.kind === 'quote' && h.at.some(([x, y]) => a >= x && b <= y));
  const add = (kind: Kind, said: string, holds: boolean, says: string): void => {
    const all = places(answer, said), at = all.filter((p) => !inside(p));
    if (at.length || !all.length) out.push({ kind, said, at, holds, says });
  };
  // Read once however many amounts are not in the file.
  let inFile: ReturnType<typeof moneyIn> | null = null;
  for (const a of money?.amounts ?? []) {
    const other = a.is === 'unknown' ? meant(a.written, (inFile ??= moneyIn(file))) : null;
    add('amount', a.written, a.is !== 'unknown', other ? `isn\u2019t ${place}. ${other} is` : a.is === 'found' ? 'can be worked out from what is there' : lookedWords({ amounts: [a] }, place, 'your browser').lines[0]?.says ?? `is ${place}`);
  }
  for (const d of dated?.days ?? []) add('date', d.written, !d.weekday && !(d.is === 'never' || d.is === 'unknown' || (typeof d.is === 'object' && d.is !== null && ('off' in d.is || !!d.is.late))), datedWords({ days: [d] }, place).lines[0]?.says ?? `is ${place}`);
  const first = (h: Held): number => h.at[0]?.[0] ?? answer.length;
  return out.sort((a, b) => first(a) - first(b));
}

/** The answer in pieces, each plain or one of the things above, to be drawn under the field somebody types in. */
export function pieces(answer: string, held: readonly Held[]): { text: string; held?: Held }[] {
  const at = held.flatMap((h) => h.at.map((p) => ({ p, h }))).sort((a, b) => a.p[0] - b.p[0] || b.p[1] - a.p[1]), out: { text: string; held?: Held }[] = [];
  let from = 0;
  for (const { p: [a, b], h } of at) {
    if (a < from) continue;
    if (a > from) out.push({ text: answer.slice(from, a) });
    out.push({ text: answer.slice(a, b), held: h });
    from = b;
  }
  if (from < answer.length) out.push({ text: answer.slice(from) });
  return out;
}

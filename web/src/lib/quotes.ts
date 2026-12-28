// What an answer about a file puts in quotation marks, and the clauses it names, looked up in that file by the computer of
// whoever asked. A model that explains a contract quotes it, and a line it remembers wrong reads exactly like one it got
// right. This finds the ones that are not there word for word and shows what is there instead. It says nothing about what
// a line means, and no model is asked.
import { pieces, signed, withoutPages } from './clauses.ts';
import { wordsBetween } from './versions.ts';

/** `is`: 'there' word for word, what the file says instead when it says nearly that, or 'nowhere'. */
export type Quote = { said: string; is: 'there' | 'nowhere' | { file: string } };
export type Quoted = { quotes: Quote[]; /** Clauses the answer names and the contract does not have. */ clauses: string[] };

/** Only the letters and the digits, so that line breaks and marks make no difference. 1.5 is not 15. */
const letters = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/(?<!\d)\.|\.(?!\d)|[^\p{L}\p{N}.]/gu, '');
type Word = { w: string; from: number; to: number };
const wordsOf = (s: string): Word[] => [...s.matchAll(/[\p{L}\p{N}]+(?:['\u2019][\p{L}]+)*/gu)].map((m) => ({ w: letters(m[0]), from: m.index, to: m.index + m[0].length }));

/** What stands in quotation marks, with the words before and after it on its line. Four words or more: fewer is a name or a
 * term. Lines that start with > are a quote as well. */
function quotesIn(answer: string): { said: string; before: string; after: string }[] {
  const out: { said: string; before: string; after: string; at: number }[] = [];
  // A straight mark opens in front of a word and closes behind one, so what stands between two quotes is none.
  for (const m of answer.matchAll(/(?:[\u201c\u201e\u00ab]|(?<![\p{L}\p{N}.,;:!?)])"(?=\S))([^"\u201c\u201d\u201e\u00ab\u00bb]{8,1200})(?:[\u201d\u201c\u00bb]|(?<=\S)"(?![\p{L}\p{N}]))/gu)) {
    const end = m.index + m[0].length;
    out.push({ said: m[1], before: answer.slice(Math.max(0, m.index - 90), m.index).split('\n').at(-1)!, after: answer.slice(end, end + 30).split('\n')[0], at: m.index });
  }
  for (const m of answer.matchAll(/(?:^|\n)((?:[ \t]*>[^\n]*(?:\n|$))+)/g)) {
    const said = m[1].replace(/^[ \t]*>[ \t]?/gm, '').trim();
    if (!/["\u201c\u00ab]/.test(said)) out.push({ said, before: answer.slice(0, m.index).trimEnd().split('\n').at(-1)!.slice(-90), after: '', at: m.index });
  }
  return out.filter((q) => wordsOf(q.said).length >= 4).sort((a, b) => a.at - b.at);
}
/** Said to be the file's own words, and not a reply somebody could send or a clause they could ask for instead. */
const CITED = /\b(?:says?|said|states?|stated|reads?|provides?|specifies|specified|stipulates?|requires?|according to|quot\w+|wording|clause|section|paragraph|article|term|line|the (?:contract|lease|agreement|offer|email|letter|message|file|document|page|policy))\b|\u00a7/i;
/** Right in front of the quote, whatever the rest of the sentence is about: "the contract says", and not "you could say". */
const SAYS = /\b(?:says|states|reads|provides|specifies|stipulates|requires)\b[^.?!]{0,24}$/i;
const DRAFT = /\b(?:write|reply|respond|send|ask|tell|could|should|might|would|try|example|e\.g\.|such as|like|instead|propose|suggest\w*|replace\w*|change(?:d)? to|add|draft|template|subject)\b/i;

/** The words of the file that come closest to a quote, or null when nothing there is much like it. */
function nearest(q: readonly Word[], text: string, words: readonly Word[]): string | null {
  const n = q.length;
  if (words.length < 2) return null;
  const want = new Map<string, number>(), have = new Map<string, number>();
  for (const { w } of q) want.set(w, (want.get(w) ?? 0) + 1);
  let same = 0, best = 0, at = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i].w, c = (have.get(w) ?? 0) + 1;
    have.set(w, c);
    if (c <= (want.get(w) ?? 0)) same++;
    if (i >= n) {
      const o = words[i - n].w, d = have.get(o)!;
      have.set(o, d - 1);
      if (d <= (want.get(o) ?? 0)) same--;
    }
    if (same > best) { best = same; at = Math.max(0, i - n + 1); }
  }
  const there = words.slice(at, at + n), pairs = new Set(there.slice(1).map((x, i) => `${there[i].w} ${x.w}`));
  const kept = q.slice(1).filter((x, i) => pairs.has(`${q[i].w} ${x.w}`)).length;
  if (best / n < 0.6 || kept / (n - 1) < 0.4) return null;
  // With a word left out or put in, the passage begins and ends a little elsewhere: where the quote does, if that is near.
  const end = (i: number, w: string): number => { for (let d = 0; d <= 6; d++) for (const k of [i + d, i - d]) if (words[k]?.w === w) return k; return i; };
  const a = end(at, q[0].w), b = end(at + there.length - 1, q.at(-1)!.w), s = text.slice(words[a < b ? a : at].from, (a < b ? words[b] : there.at(-1)!).to).replace(/\s+/g, ' ');
  return s.length <= 260 ? s : `${s.slice(0, s.lastIndexOf(' ', 260))} \u2026`;
}

/** The clauses an answer names, such as 4.2, and not a section of some law. */
function clausesNamed(answer: string): string[] {
  const out = new Set<string>();
  for (const m of answer.matchAll(/(?:\b(?:clauses?|sections?|paragraphs?|articles?)\s+|\u00a7{1,2}\s?)(\d{1,2}(?:\.\d{1,2}){0,3})(?![\d%])((?:\s?(?:,|and|or|&|to|\u2013|-)\s?\d{1,2}(?:\.\d{1,2}){1,3}(?!\d))*)/gi)) {
    const near = answer.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60);
    if (/\b(?:Act|Code|Law|Laws|Statutes?|GDPR|Regulations?|Directive|U\.?S\.?C|CFR|Constitution|Ordinance)\b/.test(near)) continue;
    out.add(m[1]);
    for (const x of m[2].matchAll(/\d{1,2}(?:\.\d{1,2}){1,3}/g)) out.add(x[0]);
  }
  return [...out];
}

/** The answer is JSON, and this is one of its fields. Only one that is called a quote is said to be the file's. */
const FIELD = /["\]]\s*:\s*$/, QUOTE_FIELD = /"[^"]*(?:quot|exact|verbatim|wording)[^"]*"\s*:\s*$/i;

/** Looks up every quote of an answer in the file, and in a contract every clause it names. Null when it has neither.
 * `went`: what the computer that answered read, where that is more than words of the file. Its words are no mistake. */
export function lookUpQuotes(answer: string, file: string, went = ''): Quoted | null {
  const all = quotesIn(answer), named = signed(file) ? clausesNamed(answer) : [];
  if (!all.length && !named.length) return null;
  // A sentence that a page's end broke in two has the page's number in it, and the answer leaves that out.
  const whole = withoutPages(file), flat = [letters(file), letters(whole)], sent = letters(went), quotes: Quote[] = [], seen = new Set<string>();
  let words: Word[] | null = null;
  for (const { said, before, after } of all) {
    const key = letters(said);
    if (seen.has(key)) continue;
    seen.add(key);
    // What was left out or put in by the answer is marked as such: the parts around it are looked for one after another.
    const parts = said.split(/\s*(?:\u2026|\.{3,}|\[[^\]]*\])\s*/).map(letters).filter((p) => p.length > 5);
    const isIn = (text: string): boolean => { let from = 0; return parts.length > 0 && parts.every((p) => { const i = text.indexOf(p, from); from = i + p.length; return i >= 0; }); };
    const shown = said.replace(/\s+/g, ' ').trim();
    if (flat.some(isIn)) { quotes.push({ said: shown, is: 'there' }); continue; }
    if (sent && isIn(sent)) continue;
    const like = nearest(wordsOf(said), whole, (words ??= wordsOf(whole)));
    if (like) quotes.push({ said: shown, is: { file: like } });
    else if (FIELD.test(before) ? QUOTE_FIELD.test(before) : SAYS.test(before) || (CITED.test(before) && !DRAFT.test(before)) || /^[\s,.]*[([]?\s*(?:in\s+)?(?:clause|section|paragraph|article|\u00a7)/i.test(after)) quotes.push({ said: shown, is: 'nowhere' });
  }
  // A contract that numbers its clauses, and does not have this one.
  const has = named.length ? new Set([...pieces(file)].map((p) => p.at).filter(Boolean)) : new Set<string>();
  const clauses = has.size < 3 ? [] : named.filter((n) => ![...has].some((h) => h === n || h.startsWith(`${n}.`)) && !new RegExp(`(?<![\\d.])${n.replaceAll('.', '\\.')}(?![\\d]|\\.\\d)\\s*(?:[.):]|\\s[A-Z])`).test(file));
  return quotes.length || clauses.length ? { quotes, clauses } : null;
}

const short = (s: string): string => (s.length <= 160 ? s : `${s.slice(0, s.lastIndexOf(' ', 160))} \u2026`);
/** The file's sentence, with the words in it that the quote does not have. */
function apart(said: string, file: string): { say: string; other: boolean }[] {
  const words = file.split(' '), out: { say: string; other: boolean }[] = [], bare = (s: string) => s.split(/\s+/).map((w) => letters(w) || w);
  let at = 0;
  for (const run of wordsBetween(bare(said), bare(file))) if (run.s !== '-') { const n = run.say.split(' ').length; out.push({ say: words.slice(at, at + n).join(' '), other: run.s === '+' }); at += n; }
  return out;
}
/** Two versions of a contract were looked through, and a quote may be from the older one. */
export const VERSIONS = 'in one of the two versions';
/** The words for it. `place`: where they were looked for, such as "in the contract". */
export function quotedWords({ quotes, clauses }: Quoted, place: string): { head: string; lines: { said: string; says: string; /** The file's own words, and which of them are other ones. */ file?: { say: string; other: boolean }[] }[]; more: number; one: boolean; clauses: string } {
  const none = place === VERSIONS ? 'in either version' : place;
  const n = quotes.length, away = quotes.filter((q) => q.is !== 'there');
  const head = !n ? '' : !away.length
    ? n === 1 ? `The one quote in this answer is ${place}, word for word` : `${n === 2 ? 'Both' : `All ${n}`} quotes in this answer are ${place}, word for word`
    : n === 1 ? `The quote in this answer isn\u2019t ${none} word for word` : away.length === n ? `None of the ${n} quotes in this answer is ${none} word for word` : `${away.length} of the ${n} quotes in this answer ${away.length === 1 ? 'isn\u2019t' : 'aren\u2019t'} ${none} word for word`;
  const order = [...away.filter((q) => q.is === 'nowhere'), ...away.filter((q) => q.is !== 'nowhere')];
  return {
    head, one: n === 1, more: Math.max(0, order.length - 4),
    lines: order.slice(0, 4).map(({ said, is }) => (typeof is === 'object' ? { said: short(said), says: `There it says \u201c${is.file}\u201d`, file: apart(said, is.file) } : { said: short(said), says: 'Nothing like it is there' })),
    clauses: clauses.length ? `The answer names ${clauses.length === 1 ? `clause ${clauses[0]}` : `clauses ${clauses.slice(0, -1).join(', ')} and ${clauses.at(-1)}`}, and there is no such clause ${none}` : '',
  };
}

/** The same as one line of text. */
export function quotedLine(q: Quoted, place: string): string {
  const { head, lines, more, clauses } = quotedWords(q, place);
  return [head, ...lines.map((l) => `\u201c${l.said}\u201d: ${l.says.replace(/^./, (c) => c.toLowerCase())}`), more ? `And ${more} more` : '', clauses].filter(Boolean).join('. ');
}

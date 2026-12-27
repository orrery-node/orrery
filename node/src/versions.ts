// Two versions of one contract: what was changed between them, clause by clause, found on the computer of whoever has both.
// Words are compared with words, so it needs no AI and sends nothing. A clause that was only given another number, or that
// another program broke into other lines, is not called a change.
import { NOW, pieces, signed } from './clauses.ts';

export type Words = { /** Taken out, put in, or in both. */ s: '-' | '+' | '='; say: string };
export type Change = { how: 'changed' | 'new' | 'gone'; /** The number the newer version gives it, or the older one's when it is gone. */ at: string; words: Words[] };
export type Compared = { changes: Change[]; /** Clauses that say the same words in both. */ same: number; /** Of those, how many have another number now. */ renumbered: number };

/** Lines that stand on every page say nothing about a clause, and neither does a page's own number. */
function plain(text: string): string {
  const lines = text.split('\n'), often = new Map<string, number>(), bare = (l: string) => l.trim().replace(/\d+/g, '#');
  for (const l of lines) if (l.trim()) often.set(bare(l), (often.get(bare(l)) ?? 0) + 1);
  return lines.filter((l) => {
    const t = l.trim();
    return !t || !(/^(?:page\s*)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?$/i.test(t) || (often.get(bare(l))! > 2 && t.length > 5 && t.length < 90 && /^[\p{Lu}(\u00a9]/u.test(t) && !/[.,;:]$/.test(t)));
  }).join('\n');
}

const split = (s: string): string[] => s.split(/\s+/).filter(Boolean);
/** A word as it is compared: a quotation mark or a dash of another shape is no other word. */
const word = (w: string): string => w.replace(/[\u2018\u2019\u201a\u2032]/g, "'").replace(/[\u201c\u201d\u201e\u2033]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-');
const letters = (ws: readonly string[]): string => ws.map(word).join('').replace(/-/g, '');

type Piece = { at: string; ws: string[]; key: string };
/** The clauses of a version. One that a page's end broke in two is put back together. */
function read(text: string): Piece[] {
  const out: Piece[] = [];
  for (const c of pieces(plain(text))) {
    const ws = split(c.text), last = out[out.length - 1];
    if (last && last.at === c.at && !/[.;:!?)"\u201d]$/.test(last.ws[last.ws.length - 1]!) && last.ws.length > 6) last.ws.push(...ws);
    else out.push({ at: c.at, ws, key: '' });
  }
  for (const p of out) p.key = letters(p.ws);
  return out.filter((p) => p.key);
}

/** How much of two clauses is the same words, from 0 to 1. */
function alike(a: readonly string[], b: readonly string[]): number {
  const left = new Map<string, number>();
  for (const w of a) left.set(word(w).toLowerCase(), (left.get(word(w).toLowerCase()) ?? 0) + 1);
  let both = 0;
  for (const w of b) { const k = word(w).toLowerCase(), n = left.get(k) ?? 0; if (n) { both += 1; left.set(k, n - 1); } }
  return (2 * both) / (a.length + b.length);
}

/** Longer than this against each other, two clauses are shown as one taken out and one put in. */
const MOST_CELLS = 4_000_000;
/** The words of one clause against the words of the other, the newer one's spelling kept where they are the same. */
export function wordsBetween(was: readonly string[], now: readonly string[]): Words[] {
  let from = 0, a = was.length, b = now.length;
  while (from < a && from < b && word(was[from]!) === word(now[from]!)) from += 1;
  while (a > from && b > from && word(was[a - 1]!) === word(now[b - 1]!)) { a -= 1; b -= 1; }
  const x = was.slice(from, a), y = now.slice(from, b), runs: { s: Words['s']; ws: string[] }[] = [];
  const put = (s: Words['s'], ws: readonly string[]) => { if (!ws.length) return; const last = runs[runs.length - 1]; if (last?.s === s) last.ws.push(...ws); else runs.push({ s, ws: [...ws] }); };
  put('=', now.slice(0, from));
  if ((x.length + 1) * (y.length + 1) > MOST_CELLS) { put('-', x); put('+', y); } else {
    const wide = y.length + 1, best = new Uint16Array((x.length + 1) * wide), kx = x.map(word), ky = y.map(word);
    for (let i = x.length - 1; i >= 0; i -= 1) for (let j = y.length - 1; j >= 0; j -= 1) best[i * wide + j] = kx[i] === ky[j] ? best[(i + 1) * wide + j + 1]! + 1 : Math.max(best[(i + 1) * wide + j]!, best[i * wide + j + 1]!);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && kx[i] === ky[j]) { put('=', [y[j]!]); i += 1; j += 1; }
      else if (j >= y.length || (i < x.length && best[(i + 1) * wide + j]! >= best[i * wide + j + 1]!)) { put('-', [x[i]!]); i += 1; }
      else { put('+', [y[j]!]); j += 1; }
    }
  }
  put('=', now.slice(b));
  return joined(runs);
}
/** A small word that happens to be in both between two changes is shown with them, and a word broken at a line's end is no
 * change at all. */
function joined(runs: { s: Words['s']; ws: string[] }[]): Words[] {
  const out: { was: string[]; now: string[]; same: boolean }[] = [];
  runs.forEach((r, i) => {
    const last = out[out.length - 1], small = r.s === '=' && r.ws.length === 1 && r.ws[0]!.length < 4 && i > 0 && i < runs.length - 1;
    if (r.s === '=' && !small) { out.push({ was: r.ws, now: r.ws, same: true }); return; }
    const to = last && !last.same ? last : (out.push({ was: [], now: [], same: false }), out[out.length - 1]!);
    if (r.s !== '+') to.was.push(...r.ws);
    if (r.s !== '-') to.now.push(...r.ws);
  });
  const said: Words[] = [];
  const say = (s: Words['s'], ws: string[]) => { if (!ws.length) return; const last = said[said.length - 1]; if (last?.s === s) last.say += ` ${ws.join(' ')}`; else said.push({ s, say: ws.join(' ') }); };
  for (const o of out) {
    if (o.same || letters(o.was) === letters(o.now)) say('=', o.now);
    else { say('-', o.was); say('+', o.now); }
  }
  return said;
}

/** What was changed from one version of a contract to the next, in the order the newer one has it. Null when the two are not
 * versions of one contract. */
export function compared(was: string, now: string): Compared | null {
  if (!signed(was) && !signed(now)) return null;
  const a = read(was), b = read(now), takes = new Map<string, number[]>(), pair = new Map<number, number>();
  a.forEach((p, i) => { const l = takes.get(p.key); if (l) l.push(i); else takes.set(p.key, [i]); });
  b.forEach((p, j) => {
    const l = takes.get(p.key);
    if (!l?.length) return;
    // Of two that say the same, the one with the same number.
    const own = l.findIndex((i) => a[i]!.at === p.at);
    pair.set(j, l.splice(Math.max(own, 0), 1)[0]!);
  });
  const same = pair.size, renumbered = [...pair].filter(([j, i]) => a[i]!.at && b[j]!.at && a[i]!.at !== b[j]!.at).length;
  const used = new Set(pair.values()), left = a.flatMap((_, i) => (used.has(i) ? [] : [i])), open = b.flatMap((_, j) => (pair.has(j) ? [] : [j]));
  const near: { i: number; j: number; n: number }[] = [], many = left.length * open.length > 40_000;
  for (const i of left) for (const j of open) {
    const p = a[i]!.ws, q = b[j]!.ws, numbered = !!a[i]!.at && a[i]!.at === b[j]!.at, least = numbered ? 0.35 : 0.55;
    // Far too short or too long for the other, or far away in a very long pair: not worth counting the words.
    if ((2 * Math.min(p.length, q.length)) / (p.length + q.length) < least || (many && !numbered && Math.abs(i / a.length - j / b.length) > 0.05)) continue;
    const n = alike(p, q);
    if (n >= least) near.push({ i, j, n: n + (numbered ? 0.2 : 0) });
  }
  for (const { i, j } of near.sort((p, q) => q.n - p.n)) if (!pair.has(j) && !used.has(i)) { pair.set(j, i); used.add(i); }
  // Two contracts of the same sort share headings and a line or two; two versions of one share a good part of it.
  const least = Math.min(a.length, b.length);
  if (pair.size < 3 || pair.size / least < 0.4 || (same / least < 0.1 && pair.size / least < 0.7)) return null;

  const changes: Change[] = [], after = new Map<number, number[]>(), at = new Map([...pair].map(([j, i]) => [i, j]));
  // What is gone is shown where it stood: after the clause before it.
  for (const i of a.keys()) if (!used.has(i)) {
    let k = i - 1;
    while (k >= 0 && !at.has(k)) k -= 1;
    const j = k < 0 ? -1 : at.get(k)!;
    after.set(j, [...(after.get(j) ?? []), i]);
  }
  const gone = (j: number) => { for (const i of after.get(j) ?? []) changes.push({ how: 'gone', at: a[i]!.at, words: [{ s: '-', say: a[i]!.ws.join(' ') }] }); };
  gone(-1);
  let only = 0;
  b.forEach((p, j) => {
    const i = pair.get(j);
    if (i === undefined) changes.push({ how: 'new', at: p.at, words: [{ s: '+', say: p.ws.join(' ') }] });
    else if (a[i]!.key !== p.key) {
      const words = wordsBetween(a[i]!.ws, p.ws);
      if (words.some((w) => w.s !== '=')) changes.push({ how: 'changed', at: p.at, words }); else only += 1;
    }
    gone(j);
  });
  return { changes, same: same + only, renumbered };
}

/** Kept on either side of a change when it is shown. */
const BESIDE = 9;
/** The last words before a change, from where their sentence starts when that is among them. */
const before = (ws: string[]): string => { const near = ws.slice(-BESIDE), end = near.slice(0, -2).findLastIndex((w) => /[.;]$/.test(w)); return near.slice(end + 1).join(' '); };
/** A clause as it is shown: the words around each change, and the rest of a long one left out. */
export function shownWords(words: readonly Words[]): Words[] {
  return words.map((w, i) => {
    if (w.s !== '=') return w;
    const ws = split(w.say), first = i === 0, last = i === words.length - 1;
    if (ws.length <= BESIDE * (first || last ? 1 : 2) + 4) return w;
    return { s: '=', say: first ? `\u2026 ${before(ws)}` : last ? `${ws.slice(0, BESIDE).join(' ')} \u2026` : `${ws.slice(0, BESIDE).join(' ')} \u2026 ${before(ws)}` };
  });
}

const MOST_TOLD = 5_000;
/** How the text of a contract with its changes on top begins. */
export const TWICE = 'This contract was sent a second time';
/** A clause as one of the two versions has it. */
export const without = (words: readonly Words[], s: '-' | '+'): string => words.filter((w) => w.s !== s).map((w) => w.say).join(' ');
/** The same changes for the computer that answers, with the newer version under them. */
export function told(c: Compared, now: string): string {
  if (!c.changes.length) return `${TWICE}, and every clause says the same words as before.${NOW}${now}`;
  const lines = c.changes.map((x) => {
    const n = `- ${x.at ? `Clause ${x.at}` : 'A clause'}`, w = shownWords(x.words);
    return x.how === 'gone' ? `${n} was taken out. It said: ${w[0]!.say}` : x.how === 'new' ? `${n} is new. It says: ${w[0]!.say}` : `${n} was changed.\n  Before: ${without(w, '+')}\n  Now: ${without(w, '-')}`;
  });
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  let n = 0, size = 0;
  while (n < lines.length && size + bytes(lines[n]!) < MOST_TOLD) { size += bytes(lines[n]!); n += 1; }
  return `${TWICE} with changes. ${c.changes.length === 1 ? 'One clause is' : `${c.changes.length} clauses are`} different from the version before:\n${lines.slice(0, n).join('\n')}${n < lines.length ? `${n ? '\n' : ''}${n ? 'And ' : ''}${lines.length - n} ${n ? 'more' : 'that are too long to put here'}.` : ''}${NOW}${now}`;
}

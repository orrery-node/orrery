// The amounts of money in an answer about a file, looked up in that file by the computer of whoever asked. A model that
// writes a letter about a bill adds things up on the way, and nothing in the letter says which sums are its own. This finds
// the ones that are not in the file and says how to get to them, when there is one way to. It can't tell whether an amount
// that is there is the right one. No model is asked, and nothing leaves the computer.
import { numberOf, numbersIn } from './table.ts';

/** `is`: null when it is in the file itself, otherwise what it is instead. */
export type Amount = { written: string; is: null | 'found' | 'asked' | 'unknown' | { sum: string; rounded?: true } };
export type Looked = { amounts: Amount[] };

const NUM = String.raw`\d+(?:[.,'\u2019\u00a0\u202f]\d+)*`, CODE = '(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|JPY|CNY|INR|BRL|MXN|SEK|NOK|DKK|PLN|CZK|SGD|HKD|KRW)', WORD = '(?:dollars?|euros?)';
// $5 million and $20k are said and not written: no file has them in those digits.
const SAID = String.raw`(?!\s?(?:k|m|bn|b|thousand|million|billion|trillion)\b)`;
const MONEY = new RegExp(
  String.raw`(?:(?:\b(?:US|A|C|NZ|HK|S|R))?\p{Sc}\s?|\b${CODE}\s)(${NUM})(?![\d%])${SAID}|(?<![\d.,])(\d{1,3}(?: \d{3})+(?:[.,]\d{1,2})?|${NUM})(?![\d%])\s?(?:\p{Sc}(?!\s?\d)|${CODE}\b|${WORD}\b)`,
  'giu');
type Money = { written: string; number: string; n: number; end: number };
/** Every amount of money a text names, in the order it names them. */
export const moneyIn = (text: string): Money[] => [...text.matchAll(MONEY)].flatMap((m) => {
  const number = m[1] ?? m[2], n = numberOf(number);
  return n > 0 && Number.isFinite(n) ? [{ written: m[0].trim(), number, n, end: m.index + m[0].length }] : [];
});

const cents = (n: number): number => Math.round(n * 100);
/** An amount in the way another one is written: €1.204,50 beside $1,204.50. */
function like(m: Money, c: number): string {
  const comma = /,\d{1,2}$/.test(m.number) || /\.\d{3}(?:\D|$)/.test(m.number), [whole, part] = [Math.floor(c / 100), String(c % 100).padStart(2, '0')];
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, comma ? '.' : ',');
  return m.written.replace(m.number, () => (part === '00' && !/[.,]\d{1,2}$/.test(m.number) ? grouped : `${grouped}${comma ? ',' : '.'}${part}`));
}
/** Said a little rounder than it stands there: $19 for $18.99, and $9,600 for $9,606.00. */
function rounds(n: number, there: Iterable<number>): boolean {
  if (!Number.isInteger(n) || n < 10) return false;
  const near = Math.min(Math.max(0.5, 0.5 * 10 ** /0*$/.exec(String(n))![0].length), n / 100);
  for (const t of there) if (Math.abs(t - n) <= Math.max(0.5, near)) return true;
  return false;
}
const TIMES = 12, ROW = 20, MOST = 400;
/** Every amount two others come to, or one several times, by the kind of sum it is. */
type Ways = { times: { c: number; x: number; a: number }[]; pairs: { c: number; a: number; b: number; less: boolean }[] };
function waysFrom(from: readonly number[]): Ways {
  const times = from.flatMap((a) => Array.from({ length: TIMES - 1 }, (_, k) => ({ c: a * (k + 2), x: k + 2, a }))), pairs: Ways['pairs'] = [];
  if (from.length <= MOST) for (const [k, p] of from.entries()) for (const q of from.slice(k + 1)) {
    const a = Math.max(p, q), b = Math.min(p, q);
    pairs.push({ c: a + b, a, b, less: false }, { c: a - b, a, b, less: true });
  }
  return { times, pairs };
}
const TOTAL = /\b(?:totals?|totall?ing|together|in all|altogether|combined|sum|both|adds?|added|adding|plus|overall|(?:come|comes|came|coming) to)\b/i;
const CHANGE = /\b(?:more|less|difference|rose|risen|raised?|increased?|up|jump(?:ed)?|extra|higher|lower|saves?|saving|dropped|cheaper|gap|fell|down|remaining|left|minus)\b/i;
const EACH = /\b(?:twice|double|triple|two|three|four|five|six|seven|eight|nine|ten|twelve|each|times|per|days?|nights?|months?|weeks?|years?)\b/i;
/** Whether so many sums come to so many amounts like this one that it says nothing when one of them comes to it: $96 less
 * $46 is $50, and so is a late fee that has nothing to do with either. */
function common(want: number, sums: readonly { c: number }[], most = 0.04): boolean {
  // Less than a cent: $0.0004 is the price of an answer, and no sum of a file.
  if (want < 1) return true;
  let step = 1;
  while (want % (step * 10) === 0) step *= 10;
  const near = new Set<number>();
  for (const { c } of sums) if (c % step === 0 && c * 2 >= want && c <= want * 2) near.add(c);
  return near.size / ((1.5 * want) / step) > most;
}
const SPELLED = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], TENS: Record<string, number> = { fifteen: 15, twenty: 20, 'twenty-five': 25, thirty: 30, forty: 40, fifty: 50 };
const count = (w: string): number => TENS[w.toLowerCase()] ?? (SPELLED.indexOf(w.toLowerCase()) + 1 || numberOf(w));
const COUNT = String.raw`(?:\d+(?:[.,]\d+)?|${[...Object.keys(TENS).sort((a, b) => b.length - a.length), ...SPELLED].join('|')})`;
const PERCENT = new RegExp(String.raw`(?<![\d.,\w])(${COUNT})\s?(?:%|per\s?cent\b)`, 'gi');
const PARTS: [RegExp, number, number, string][] = [[/\bhalf\b/i, 1, 2, 'half'], [/\b(?:a|one) third\b/i, 1, 3, 'a third'], [/\btwo[ -]thirds\b/i, 2, 3, 'two thirds'], [/\b(?:a|one) (?:quarter|fourth)\b/i, 1, 4, 'a quarter'], [/\bthree[ -](?:quarters|fourths)\b/i, 3, 4, 'three quarters']];
const OF = new RegExp(String.raw`(?<![\d/.,$-])(\d{1,3})\s?/\s?(\d{1,3})(?![\d/])|\b(${COUNT}) (?:out )?of (?:the |all |its )?(${COUNT})\b(?!\s?%)`, 'gi');
/** "One twenty-fourth for each month": a share of which only the size is named. */
const NTHS: Record<string, number> = { fifth: 5, sixth: 6, eighth: 8, tenth: 10, twelfth: 12, eighteenth: 18, twentieth: 20, 'twenty-fourth': 24, thirtieth: 30, 'thirty-sixth': 36, 'forty-eighth': 48, sixtieth: 60 };
const NTH = new RegExp(String.raw`\b(?:one|an?)[ -](${Object.keys(NTHS).sort((a, b) => b.length - a.length).join('|')})\b|(?<![\d/.,$-])1\s?/\s?(\d{1,2})(?![\d/])`, 'gi');
const nthsIn = (text: string): number[] => [...new Set([...text.matchAll(NTH)].map((m) => (m[1] ? NTHS[m[1].toLowerCase()] : Number(m[2]))))].filter((n) => n > 1 && n <= 60).slice(0, 3);
type Part = { c: number; say: string };
/** What an amount comes to as a share of another one: the percentage, the fraction or the number of months, people or days
 * has to be named, here in the words around it. */
function partsOf(words: string, percents: readonly number[], nths: readonly number[], from: readonly number[], one: (c: number) => string): Part[] {
  const out: Part[] = [], put = (x: number, say: string): void => { out.push({ c: Math.round(x), say }); };
  const shares: { k: number; n: number; say: string }[] = PARTS.flatMap(([re, k, n, say]) => (re.test(words) ? [{ k, n, say }] : []));
  for (const m of words.matchAll(OF)) { const k = count(m[1] ?? m[3]), n = count(m[2] ?? m[4]); if (k > 0 && k < n && n <= 366 && Number.isInteger(k) && Number.isInteger(n)) shares.push({ k, n, say: `${k}/${n}` }); }
  const month = /\b(?:month|monthly)\b/i.test(words), day = /\b(?:a|per|each|every) day\b|\bdaily\b/i.test(words), split = /\b(?:each|apiece|split|share[ds]?|divided?|equal|per (?:person|head|guest))\b/i.test(words);
  const ways = new Set([...(month ? [12] : []), ...(day ? [30, 365] : []), ...(split ? [...words.matchAll(new RegExp(String.raw`(?<![\d.,$\w])${COUNT}(?![\d.,%\w])`, 'gi'))].map((m) => count(m[0])).filter((n) => Number.isInteger(n) && n > 1 && n <= 60) : [])]);
  for (const a of from) {
    for (const p of percents) { put((a * p) / 100, `${p}% of ${one(a)}`); put(a + (a * p) / 100, `${one(a)} plus ${p}%`); if (p < 100) put(a - (a * p) / 100, `${one(a)} less ${p}%`); }
    for (const { k, n, say } of shares) { put((a * k) / n, `${say} of ${one(a)}`); if (k * 2 !== n) put((a * (n - k)) / n, `${n - k}/${n} of ${one(a)}`); }
    for (const n of nths) for (let k = 1; k < n; k++) put((a * k) / n, `${k}/${n} of ${one(a)}`);
    for (const n of ways) put(a / n, `${one(a)} \u00f7 ${n}`);
  }
  return out;
}
const percentsIn = (text: string): number[] => [...new Set([...text.matchAll(PERCENT)].map((m) => count(m[1])))].filter((p) => p > 0 && p < 1_000).slice(0, 12);
/** The one share an amount is, to the cent, or to the dollar when it is written without cents. */
function shareOf(m: Money, parts: readonly Part[]): { sum: string; rounded?: true } | null {
  const want = cents(m.n), exact = parts.filter((p) => p.c === want), near = exact.length || /[.,]\d{1,2}$/.test(m.number) ? exact : parts.filter((p) => p.c >= 1_000 && Math.round(p.c / 100) * 100 === want), one = new Set(near.map((p) => p.say));
  // To the dollar, a day of any charge comes close to something.
  if (!exact.length && common(want, parts.map((p) => ({ c: Math.round(p.c / 100) * 100 })), 0.1)) return null;
  return one.size === 1 ? { sum: near[0].say, ...(exact.length ? {} : { rounded: true as const }) } : null;
}

/** The one way to get to an amount from what the model had, or null when there is none, more than one, or it says nothing. */
function wayTo(m: Money, i: number, all: readonly Money[], ways: Ways, monthly: readonly number[], beside: string): { sum: string; rounded?: true } | null {
  const want = cents(m.n), one = (c: number) => like(m, c);
  if (monthly.length) {
    const c = monthly.find((x) => x * 12 === want) ?? (Number.isInteger(m.n) ? monthly.find((x) => Math.round((x * 12) / 100) === m.n) : undefined);
    if (c) return { sum: `12 \u00d7 ${one(c)}`, ...(c * 12 === want ? {} : { rounded: true as const }) };
  }
  const times = ways.times.filter((w) => w.c === want);
  if (times.length > 1) return null;
  if (times.length && (TOTAL.test(beside) || EACH.test(beside) || !common(want, ways.times))) return { sum: `${times[0].x} \u00d7 ${one(times[0].a)}` };
  const pairs = ways.pairs.filter((w) => w.c === want);
  if (pairs.length > 1) return null;
  if (pairs.length && ((pairs[0].less ? CHANGE : TOTAL).test(beside) || !common(want, ways.pairs))) return { sum: `${one(pairs[0].a)} ${pairs[0].less ? '\u2212' : '+'} ${one(pairs[0].b)}` };
  // The amounts right before it or right after it, added up: a list with its total.
  if (TOTAL.test(beside) || want % 100) for (const side of ['before', 'after'] as const) {
    const row = side === 'before' ? all.slice(Math.max(0, i - ROW), i).reverse() : all.slice(i + 1, i + 1 + ROW);
    let sum = 0;
    for (const [k, r] of row.entries()) if ((sum += cents(r.n)) === want && k > 0) return { sum: `the ${k + 1} amounts ${side} it, added up` };
  }
  return null;
}

/** The sentence an amount stands in, on its own line, and not much more of it. */
function sentence(text: string, m: Money): string {
  const from = m.end - m.written.length, a = text.slice(Math.max(0, from - 140), from).split('\n').at(-1)!, b = text.slice(m.end, m.end + 100).split('\n')[0];
  return `${a.split(/(?<=[a-z)\d][.!?]) +(?=[A-Z])/).at(-1)} ${m.written} ${b.split(/(?<=[a-z)\d][.!?]) +(?=[A-Z])|(?<=^[.!?]) /)[0]}`;
}

/** Looks up every amount of money in an answer. `file`: all the words of the file. `went`: what the model was given of it,
 * with what was found and added up here on top. `asked`: the person's own words. Null when the answer names no amount. */
export function lookUp(answer: string, file: string, went: string, asked: string): Looked | null {
  const all = moneyIn(answer);
  if (!all.length) return null;
  const inFile = new Set(numbersIn(file)), said = new Set(numbersIn(asked));
  // What can be added up is money: signed as such, or written with its cents.
  const from = [...new Set([...moneyIn(went).map((m) => m.n), ...[...went.matchAll(/(?<![\d.,])\d[\d,.'\u2019]*[.,]\d\d(?![\d.,]*\d)/g)].map((m) => numberOf(m[0]))].map(cents))].filter((c) => c > 0), found = new Set(from.map((c) => c / 100));
  const amounts: Amount[] = [], seen = new Set<number>(), known: number[] = [];
  let ways: Ways | null = null, listed: [number[], number[]] | null = null;
  // As a share of something: by what is named beside it, or by a percentage or a fraction named anywhere, if that is no chance.
  const share = (m: Money): { sum: string; rounded?: true } | null => {
    if (cents(m.n) < 1) return null;
    const near = sentence(answer, m), have = [...new Set([...from, ...known])].slice(0, MOST), one = (c: number) => like(m, c);
    const beside = shareOf(m, partsOf(near, percentsIn(near), nthsIn(near), have, one));
    if (beside) return beside;
    const [percents, nths] = (listed ??= [percentsIn(`${answer}\n${file}`), nthsIn(`${answer}\n${file}`)]), parts = partsOf('', percents, nths, have, one);
    return common(cents(m.n), parts, 0.02) ? null : shareOf(m, parts);
  };
  for (const [i, m] of all.entries()) {
    if (seen.has(m.n)) continue;
    seen.add(m.n);
    // The words around it, and no line but its own.
    const beside = `${answer.slice(Math.max(0, m.end - m.written.length - 48), m.end - m.written.length).split('\n').at(-1)} ${answer.slice(m.end, m.end + 32).split('\n')[0]}`, yearly = /\b(?:year|yearly|annual|annually|12 months|twelve months)\b/i.test(beside);
    const is = inFile.has(m.n) ? null : found.has(m.n) ? 'found' : said.has(m.n) ? 'asked' : wayTo(m, i, all, (ways ??= waysFrom(from)), yearly ? [...known, ...from] : [], beside) ?? share(m) ?? (rounds(m.n, inFile) ? null : rounds(m.n, found) ? 'found' : 'unknown');
    if (is !== 'unknown') known.push(cents(m.n));
    amounts.push({ written: m.written, is });
  }
  return { amounts };
}

/** The words for it. `place`: where they were looked for, such as "in the file". `who`: what did the looking. */
export function lookedWords({ amounts }: Looked, place: string, who: string): { head: string; lines: { written: string; says: string }[]; more: number; one: boolean } {
  const away = amounts.filter((a) => a.is !== null), n = amounts.length;
  const say = ({ is }: Amount): string => (is === null ? `is ${place}` : is === 'found' ? `was worked out by ${who} before you asked` : is === 'asked' ? 'is from your question' : is === 'unknown' ? 'could not be found or worked out. Check it before you use it' : `is ${is.sum}${is.rounded ? ', rounded' : ''}`);
  // What nobody could trace comes first: that is the one to look at.
  const order = [...away.filter((a) => a.is === 'unknown'), ...away.filter((a) => a.is !== 'unknown')];
  const head = !away.length
    ? n === 1 ? `The one amount in this answer is ${place}` : `${n === 2 ? 'Both' : `All ${n}`} amounts in this answer are ${place}`
    : n === 1 ? `The one amount in this answer isn\u2019t ${place}` : away.length === n ? `None of the ${n} amounts in this answer is ${place}` : `${away.length} of the ${n} amounts in this answer ${away.length === 1 ? 'isn\u2019t' : 'aren\u2019t'} ${place}`;
  return { head, lines: order.slice(0, 6).map((a) => ({ written: a.written, says: say(a) })), more: Math.max(0, order.length - 6), one: n === 1 };
}
/** The same as one line of text. */
export function lookedLine(looked: Looked, place: string, who: string): string {
  const { head, lines, more, one } = lookedWords(looked, place, who);
  return `${head}.${lines.length ? ` ${lines.map((l) => `${l.written} ${l.says}`).join('. ')}${more ? `. And ${more} more` : ''}` : ` Whether ${one ? 'it is the right one' : 'they are the right ones'}, ${who} can\u2019t tell`}`;
}

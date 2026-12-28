// The dates in an answer about a file, looked up in that file by the computer of whoever asked. "By when do I have to tell
// them?" is answered with a date no contract names: the model counted sixty days back from an end it worked out itself, and
// models count badly. This finds the dates that are not in the file and counts for itself: from the dates the file and the
// question name, by the days, weeks, months and years they name. It also knows on which weekday a day falls. No model is
// asked, and nothing leaves the computer. English dates, and dates in numbers.
import { dayStands, orderIn } from './table.ts';

/** `is`: null when it is in the file, 'found' when this computer had it ready, 'never' when the calendar has no such day,
 * and otherwise how to get to it. `off`: a count beside it that comes to another day. */
export type Day = { written: string; is: null | 'asked' | 'found' | 'today' | 'never' | 'unknown' | { way: string; /** It is a day too late when the term ends the day before. */ late?: true } | { off: string }; /** The weekday it falls on, when the answer names another one. */ weekday?: { is: string; said: string } };
export type Dated = { days: Day[] };

const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\b\\.?', ON = `(?:(${WEEK.join('|')}),?\\s+(?:the\\s+)?)?`, TH = '(?:st|nd|rd|th)?', THEN = `(?:\\s?[(,]\\s?(?:which is\\s)?(?:an?\\s)?(${WEEK.join('|')})\\b(?!,?\\s+(?:the\\s+)?(?:\\d|${MONTH.replace('(', '(?:')})))?`;
const FIRST = new RegExp(`\\b${ON}${MONTH}\\s+(\\d{1,2})${TH}(?!\\d|[.:]\\d|\\s?%)(?:,?\\s+(\\d{4})(?!\\d))?${THEN}`, 'g'), SECOND = new RegExp(`(?<![\\d$.,/-])${ON}(\\d{1,2})${TH}\\s+(?:of\\s+)?${MONTH}(?:,?\\s+(\\d{4})(?!\\d))?${THEN}`, 'g');
const ISO = /(?<!\d)(\d{4})-(\d\d)-(\d\d)(?!\d)/g, NUMBERS = /(?<![\d/.-])(\d{1,2})\/(\d{1,2})\/(\d{4})(?![\d/-])/g;

type Date3 = { y: number | null; m: number; d: number };
type Named = Date3 & { written: string; how: 'month' | 'day' | 'iso' | 'numbers'; at: number; end: number; weekday?: string; /** The same numbers the other way round. */ or?: Date3 };
const monthOf = (s: string): number => NAMES.findIndex((n) => n.startsWith(s.slice(0, 3))) + 1;
/** Every day a text names, in the order it names them. A month alone is none. */
export function daysIn(text: string): Named[] {
  const all: (Named & { way: number })[] = [], put = (x: Named, way = 0): void => { all.push({ ...x, way }); };
  for (const m of text.matchAll(FIRST)) put({ y: m[4] ? Number(m[4]) : null, m: monthOf(m[2]), d: Number(m[3]), written: bare(m[0]), how: 'month', at: m.index, end: m.index + m[0].length, weekday: m[1] ?? m[5] });
  for (const m of text.matchAll(SECOND)) put({ y: m[4] ? Number(m[4]) : null, m: monthOf(m[3]), d: Number(m[2]), written: bare(m[0]), how: 'day', at: m.index, end: m.index + m[0].length, weekday: m[1] ?? m[5] }, 1);
  for (const m of text.matchAll(ISO)) put({ y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), written: m[0], how: 'iso', at: m.index, end: m.index + m[0].length });
  for (const m of text.matchAll(NUMBERS)) {
    const y = Number(m[3]), [a, b] = [Number(m[1]), Number(m[2])], us = { y, m: a, d: b }, other = { y, m: b, d: a };
    put({ ...(a > 12 ? other : us), written: m[0], how: 'numbers', at: m.index, end: m.index + m[0].length, ...(a <= 12 && b <= 12 && a !== b ? { or: other } : {}) });
  }
  // Where two of them reach over the same words, "March 3" goes before "3 April".
  const out: typeof all = [];
  for (const x of all.sort((a, b) => a.at - b.at || a.way - b.way)) {
    const last = out.at(-1);
    if (!last || x.at >= last.end) out.push(x);
    else if (x.way < last.way) out[out.length - 1] = x;
  }
  return out.filter((x) => x.m >= 1 && x.m <= 12 && x.d >= 1 && x.d <= 31).map(({ way: _, ...x }) => x);
}
const bare = (s: string): string => s.replace(new RegExp(`^(?:${WEEK.join('|')}),?\\s+(?:the\\s+)?|\\s?[(,]\\s?(?:which is\\s)?(?:an?\\s)?(?:${WEEK.join('|')})$`, 'g'), '').trim();

const DAY = 86_400_000;
/** Days since 1970, or null for a day the calendar does not have. */
export const dayNo = ({ y, m, d }: Date3): number | null => { const t = new Date(Date.UTC(y!, m - 1, d)); return t.getUTCMonth() === m - 1 ? t.getTime() / DAY : null; };
export const dateOf = (n: number): { y: number; m: number; d: number } => { const t = new Date(n * DAY); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
/** So many months later. The 31st of a month that has none is its last day. */
function months(n: number, k: number): number {
  const { y, m, d } = dateOf(n), to = Date.UTC(y, m - 1 + k, 1), last = new Date(Date.UTC(y, m + k, 0)).getUTCDate();
  return to / DAY + Math.min(d, last) - 1;
}

const COUNTS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, eighteen: 18, twenty: 20, 'twenty-one': 21, 'twenty-four': 24, 'twenty-eight': 28, thirty: 30, 'thirty-six': 36, forty: 40, 'forty-five': 45, sixty: 60, 'seventy-five': 75, ninety: 90, 'one hundred twenty': 120, 'one hundred and twenty': 120, 'one hundred eighty': 180, 'one hundred and eighty': 180 };
const SPAN = new RegExp(`(?<![\\w.,$-])(\\d{1,3}|${Object.keys(COUNTS).sort((a, b) => b.length - a.length).join('|')})(?:\\s?\\(\\d{1,3}\\))?[ -](?:(?:calendar|full|consecutive|more|whole|additional|further|extra)\\s)?(day|week|month|year)s?\\b`, 'gi');
export type Span = { n: number; unit: 'day' | 'week' | 'month' | 'year'; /** The text counts it from the end, "sixty days before the end": everywhere it names it, or in one place and from something else in another. */ end?: 'only' | 'also' };
const FROM_END = /^[^.;,\d]{0,20}?\b(?:before|prior to|of|after|from|following)\s+(?:(?:the|its|their|your|his|her|this)\s+)?(?:\w+\s+){0,2}?(?:end|ends|ended|last day|expir\w+|terminat\w+|leaving|leaves|moving out|moves out|departure)\b/i;
/** Every length of time a text names. Business days are none: which ones count is nobody's to say here. */
function spansIn(text: string): Span[] {
  const all = new Map<string, Span>();
  for (const m of text.matchAll(SPAN)) {
    const n = COUNTS[m[1].toLowerCase()] ?? Number(m[1]), unit = m[2].toLowerCase() as Span['unit'], key = `${n} ${unit}`, had = all.get(key), tied = FROM_END.test(text.slice(m.index + m[0].length, m.index + m[0].length + 70));
    const end = !had ? (tied ? 'only' : undefined) : tied === (had.end === 'only') ? had.end : 'also';
    if (n > 0 && (unit !== 'year' || n <= 30)) all.set(key, { n, unit, ...(end ? { end } : {}) });
  }
  return [...all.values()];
}
export type Length = { n: number; unit: Span['unit']; at: number; to: number };
/** Every length of time in a text, in its order, each with where it stands. */
export const lengthsIn = (text: string): Length[] => [...text.matchAll(SPAN)].map((m) => ({ n: COUNTS[m[1].toLowerCase()] ?? Number(m[1]), unit: m[2].toLowerCase() as Span['unit'], at: m.index, to: m.index + m[0].length })).filter((s) => s.n > 0);
export const spanSaid = ({ n, unit }: Span): string => `${n} ${unit}${n === 1 ? '' : 's'}`;
export const later = (from: number, { n, unit }: Span, sign: 1 | -1): number => (unit === 'day' ? from + sign * n : unit === 'week' ? from + sign * 7 * n : months(from, sign * n * (unit === 'year' ? 12 : 1)));

/** Words that stand in every contract and every answer, and tie no two sentences together. */
const COMMON = new Set('this that these those with within from after before until since when then than they them their there your yours have been will would shall should must could other another either both each every into onto over under than also only more most less than such same what which while where whose does done being were date dates days week weeks month months year years last first next time full calendar clause contract agreement employee employer company tenant landlord party parties customer provider january february march april june july august september october november december'.split(' ').map((w) => w.slice(0, 6)));
const words = (text: string): string[] => [...new Set((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).map((w) => w.slice(0, 6)))].filter((w) => !COMMON.has(w));
/** The sentences of a file that name a length of time, with the words each is about. */
function timed(file: string): { spans: Span[]; about: string[] }[] {
  const all = file.replace(/\s+/g, ' ').split(/(?<=[a-z)"\u201d][.;:]) (?=["\u201c(]?[A-Z\d])/).flatMap((line) => { const spans = spansIn(line); return spans.length ? [{ spans, about: words(line) }] : []; }).slice(0, 200), often = new Map<string, number>();
  for (const l of all) for (const w of l.about) often.set(w, (often.get(w) ?? 0) + 1);
  // A word that is everywhere in them points to none of them.
  return all.map((l) => ({ ...l, about: l.about.filter((w) => often.get(w)! <= Math.max(3, all.length / 5)) }));
}

/** `begins`: the file says that something begins or is signed on it. `terms`: how long that lasts, where the same sentence says so. */
type Base = { no: number; begins?: true; terms?: Span[] };
type Way = { no: number; say: string; late?: true };
/** Every day that a base and a length of time come to. `say` writes a day the way the answer writes its own. */
function* counted(bases: readonly Base[], spans: readonly Span[], say: (no: number) => string): Generator<Way> {
  for (const b of bases) {
    const of = say(b.no);
    for (const s of spans) {
      // Thirty days after the end are not thirty days after the beginning.
      if (b.begins && s.end === 'only') continue;
      yield { no: later(b.no, s, 1), say: `${spanSaid(s)} after ${of}` };
      yield { no: later(b.no, s, -1), say: `${spanSaid(s)} before ${of}` };
      // Twelve months from February 1 end on January 31, and the first thirty days of March on the 30th.
      yield { no: later(b.no, s, 1) - 1, say: `the last day of ${spanSaid(s)} from ${of}` };
    }
    yield { no: b.no - 1, say: `the day before ${of}` };
    yield { no: b.no + 1, say: `the day after ${of}` };
  }
}
/** So long before or after the end of a term that begins on a day somebody names, and whose end the file does not. A year
 * from February 1 ends on January 31, and some count from February 1. `fromEnd`: what the file itself counts from the end. Where it
 * does so at all, nothing else is counted from there but what the answer or the question says beside the day. `named`: the days the answer names itself. When the last day is among them and the day
 * after isn't, that is the end it means, and notice a day later comes a day too late. */
function* fromTheEnd(bases: readonly Base[], spans: readonly Span[], say: (no: number) => string, named: ReadonlySet<number>, fromEnd: readonly Span[], beside: boolean): Generator<Way> {
  const alike = (a: Span) => (b: Span): boolean => a.n === b.n && a.unit === b.unit, back = beside || !fromEnd.length ? spans : spans.filter((s) => fromEnd.some(alike(s))), long = (l: readonly Span[]): Span[] => l.filter((t) => t.unit === 'month' || t.unit === 'year'), lasting = bases.filter((b) => b.terms?.length);
  for (const b of lasting.length ? lasting : bases) for (const t of b.terms?.length ? b.terms : long(spans)) for (const [no, way] of [[later(b.no, t, 1) - 1, `the last day of ${spanSaid(t)} from ${say(b.no)}`], [later(b.no, t, 1), `${spanSaid(t)} after ${say(b.no)}`]] as const) {
    const after = no === later(b.no, t, 1);
    if (after && named.has(no - 1) && !named.has(no)) continue;
    for (const s of back) if (!alike(s)(t)) {
      yield { no: later(no, s, -1), say: `${spanSaid(s)} before ${say(no)} (${way})${after ? `, and a day late if it ends on ${say(no - 1)}` : ''}`, ...(after ? { late: true } : {}) };
      if (s.end || fromEnd.some(alike(s))) yield { no: later(no, s, 1), say: `${spanSaid(s)} after ${say(no)} (${way})` };
    }
  }
}
/** Whether so many days can be got to that one of them says nothing. */
const crowded = (no: number, ways: readonly Way[]): boolean => new Set(ways.filter((w) => Math.abs(w.no - no) <= 180).map((w) => w.no)).size / 361 > 0.08;

const sentence = (text: string, { at, end }: Named, between = ' '): string => `${text.slice(Math.max(0, at - 160), at).split('\n').at(-1)!.split(/(?<=[a-z)\d][.!?]) +(?=[A-Z])/).at(-1)}${between}${text.slice(end, end + 120).split('\n')[0].split(/(?<=[a-z)\d][.!?]) +(?=[A-Z])|(?<=^[.!?]) /)[0]}`;
/** A day without its year, as a file may write it. In numbers only with a stroke: 14.3 is a clause, and 3-14 are pages. */
function dayAlone({ m, d }: Date3, text: string, year: '' | '(?!,?\\s*\\d{4})'): boolean {
  const mon = `${NAMES[m - 1].slice(0, 3)}[a-z]*\\.?`, th = '(?:st|nd|rd|th)?';
  return [`${mon}[ -]?0?${d}${th}(?!\\d)${year}`, `(?<!\\d)0?${d}${th}[ -]?(?:of )?${mon}${year}`, `(?<![\\d/.-])(?:0?${m}/0?${d}|0?${d}/0?${m})(?![\\d/]|[.-]\\d)`, ...(year ? [] : [`(?<!\\d)0?${m}/0?${d}/\\d`, `-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}(?!\\d)`])].some((p) => new RegExp(p, 'i').test(text));
}

const MOST = 40;
const BEGINS = /\b(?:begin|start|commenc|effective|sign|dated|enter)\w*\b[^.;]{0,40}$/i;
/** A day the file names, with what the sentence around it says of it. */
function based(no: number, file: string, there: readonly Named[]): Base {
  const here = there.filter((x) => x.y !== null && (dayNo(x) === no || (x.or && dayNo(x.or) === no)));
  if (!here.length || !here.every((x) => BEGINS.test(file.slice(Math.max(0, x.at - 70), x.at)))) return { no };
  const terms = here.flatMap((x) => spansIn(/^[^.;]{0,120}/.exec(file.slice(x.end))![0])).filter((t) => (t.unit === 'month' || t.unit === 'year') && !t.end).slice(0, 1);
  return { no, begins: true, ...(terms.length ? { terms } : {}) };
}
const iso = ({ y, m, d }: Date3): string => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const inText = (x: Date3, text: string): boolean => (x.y === null ? dayAlone(x, text, '') : dayStands(String(x.y), String(x.m).padStart(2, '0'), String(x.d).padStart(2, '0'), text) || dayAlone(x, text, '(?!,?\\s*\\d{4})'));
/** The days an answer names, each one once. */
const answered = (answer: string): Named[] => daysIn(answer).filter((x, i, a) => a.findIndex((o) => o.m === x.m && o.d === x.d && (o.y === x.y || x.y === null)) === i);

type How = 'beside' | 'about' | 'all';
type Count = { from: number; span: Span; sign: 1 | -1 };
const COUNTED = new RegExp(`${SPAN.source}[^.;\\n\\d]{0,20}?\\b(?:before|prior to|after|from|following)\\b`, 'gi');
/** Looks up every day an answer names. `file`: all the words of the file. `went`: what the model was given of it, with what
 * was found here on top. `asked`: the person's own words. Null when the answer names no day. */
export function lookUpDays(answer: string, file: string, went: string, asked: string, today = new Date()): Dated | null {
  const all = answered(answer);
  if (!all.length) return null;
  const flat = file.replace(/\s+/g, ' '), own = went.replace(/\s+/g, ' '), order = orderIn(flat), said = daysIn(asked), there = daysIn(flat), now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / DAY;
  const same = (x: Date3, no: number): boolean => { const t = dateOf(no); return t.m === x.m && t.d === x.d && (x.y === null || x.y === t.y); };
  // The days to count from. A file with a day on every line is a list, and nobody counts from all of them.
  const named = [...new Set(there.flatMap((x) => (x.y === null || (x.or && !order) ? [] : [dayNo(x.or && order === 'day' ? x.or : x)])).filter((n) => n !== null))], fromFile: Base[] = named.length > MOST ? [] : named.map((no) => based(no, flat, there));
  const years = [...new Set([...all, ...there].flatMap((x) => (x.y ? [x.y] : [])))].slice(0, 6), fromAsked: Base[] = said.flatMap((x) => (x.y === null ? years : [x.y]).map((y) => dayNo({ ...x, y }))).filter((n) => n !== null).map((no) => ({ no }));
  const spans = spansIn(`${file}\n${asked}\n${answer}`).slice(0, 24), inAsked = spansIn(asked), fromEnd = spansIn(file).filter((s) => s.end), lines = timed(file), known: Base[] = [], days: Day[] = all.map((x) => ({ written: x.written, is: 'unknown' }));
  for (const [i, x] of all.entries()) {
    const no = x.y === null ? null : dayNo(x), either: Date3[] = x.or ? [x, x.or] : [x];
    if (x.y === null ? x.d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][x.m - 1] : no === null && !x.or) { days[i].is = 'never'; continue; }
    if (x.weekday && no !== null) { const is = WEEK[new Date(no * DAY).getUTCDay()]; if (is !== x.weekday) days[i].weekday = { is, said: x.weekday }; }
    if (either.some((e) => inText(e, flat))) days[i].is = null;
    else if (either.some((e) => said.some((s) => s.m === e.m && s.d === e.d))) days[i].is = 'asked';
    else if (own !== flat && either.some((e) => inText(e, own))) days[i].is = 'found';
    else if (no === now) { days[i].is = 'today'; continue; }
    if (days[i].is !== 'unknown' && no !== null) known.push({ no });
  }
  // A day the way the answer writes its own.
  const like = (x: Named) => (no: number): string => { const { y, m, d } = dateOf(no); return x.how === 'iso' ? iso({ y, m, d }) : x.how === 'day' ? `${d} ${NAMES[m - 1]} ${y}` : `${NAMES[m - 1]} ${d}, ${y}`; };
  // The lengths of time to count by: beside the date or in the question, in the lines of the file that are about the same, or all.
  const by = (x: Named, how: How): readonly Span[] => {
    if (how === 'all') return spans;
    const near = sentence(answer, x);
    if (how === 'beside') return [...spansIn(near), ...inAsked];
    const about = words(near), shared = (l: { about: string[] }): number => l.about.filter((w) => about.includes(w)).length;
    return lines.filter(shared).sort((a, b) => shared(b) - shared(a)).flatMap((l) => l.spans);
  };
  const look = (i: number, bases: readonly Base[], how: How, count = counted): boolean => {
    const x = all[i], spans = by(x, how);
    if (how !== 'all' && !spans.length) return false;
    const hits = (w: Way): boolean => same(x, w.no) || (x.or !== undefined && same(x.or, w.no));
    const ways = [...count(bases, spans, like(x))], hit = ways.find(hits);
    if (!hit || (how !== 'beside' && crowded(hit.no, ways))) return false;
    days[i].is = { way: hit.say, ...(hit.late ? { late: true } : {}) };
    known.push({ no: hit.no });
    return true;
  };
  const open = (): number[] => all.flatMap((_, i) => (days[i].is === 'unknown' ? [i] : [])), bases = (): Base[] => [...new Map([...known, ...fromFile, ...fromAsked].map((b) => [b.no, b])).values()];
  // A number of days or weeks beside a date that comes to a day close by, and not to it: how many it is really.
  const miscounted = (i: number, counts: (x: Named) => Count[]): void => {
    const x = all[i], no = x.y === null || x.or ? null : dayNo(x);
    if (no === null) return;
    const comes = counts(x).map((c) => ({ ...c, want: later(c.from, c.span, c.sign) })).filter(({ want }) => Math.abs(want - no) <= 4);
    const close = new Set(comes.map(({ from, sign, want }) => `${Math.abs(no - from)} days ${sign > 0 ? 'after' : 'before'} ${like(x)(from)}, and not ${Math.abs(want - from)}`));
    if (close.size === 1 && comes.every(({ want }) => want !== no)) days[i].is = { off: [...close][0] };
  };
  const inDays = (text: string): Span[] => spansIn(text).filter((s) => s.unit === 'day' || s.unit === 'week');
  // "sixty days before the lease ends on January 31, 2028" counts from that day, and not to it.
  const spelled = (x: Named): Count[] => {
    const line = sentence(answer, x, x.written), dates = daysIn(line);
    return [...line.matchAll(COUNTED)].flatMap((m) => { const o = dates.find((d) => d.at >= m.index + m[0].length), from = o && o.y !== null && !o.or && o.written !== x.written ? dayNo(o) : null; return from === null ? [] : inDays(m[0]).map((span) => ({ from, span, sign: /before|prior/i.test(m[0]) ? (-1 as const) : (1 as const) })); });
  };
  const anyway = (x: Named): Count[] => bases().flatMap((b) => inDays(sentence(answer, x)).flatMap((span) => ([1, -1] as const).map((sign) => ({ from: b.no, span, sign }))));
  // The nearest first, and from the start again whenever something new comes of it. Two dates and a count in one sentence
  // are held against each other before anything else explains them. Then from the end of a term nobody names.
  for (let again = true; again;) {
    again = false;
    for (const how of ['beside', 'about', 'all'] as const) {
      if (how === 'about') for (const i of open()) miscounted(i, spelled);
      for (const i of open()) if (look(i, bases(), how)) again = true;
      if (again) break;
    }
  }
  for (const how of ['beside', 'about', 'all'] as const) for (const i of open()) look(i, [...fromAsked, ...fromFile], how, (b, s, say) => fromTheEnd(b, s, say, new Set(known.map((k) => k.no)), fromEnd, how === 'beside'));
  for (const i of open()) miscounted(i, anyway);
  return { days };
}

/** The same for an answer about several files. A year here and thirty days there come to nearly every day there is, so each
 * day is held against one file at a time, and only against those its own line of the answer is from. `lines`: the answer
 * line by line, with the words of those files. `files`: every file that went, in which a day may simply stand. */
export function lookUpDaysOf(lines: readonly { text: string; from: readonly string[] }[], files: readonly string[], asked: string, today = new Date()): Dated | null {
  const answer = lines.map((l) => l.text).join('\n'), all = answered(answer), held = new Map<string, readonly Day[]>();
  if (!all.length) return null;
  const by = (file: string): readonly Day[] => held.get(file) ?? held.set(file, lookUpDays(answer, file, '', asked, today)!.days).get(file)!;
  // A line that names no file is about what the one above it is about, a heading or the start of a paragraph, or else about what the next one is.
  const from = lines.map((l, k) => (l.from.length ? l.from : (lines.slice(0, k).reverse().find((x) => x.from.length) ?? lines.slice(k).find((x) => x.from.length))?.from ?? (files.length <= 3 ? files : [])));
  const rank = ({ is }: Day): number => (is === null ? 0 : is === 'asked' ? 1 : is === 'today' ? 2 : is === 'never' ? 3 : typeof is === 'object' ? ('off' in is ? 6 : is.late ? 5 : 4) : 7);
  return { days: all.map((x, i) => {
    const its = [...new Set(lines.flatMap((l, k) => (daysIn(l.text).some((o) => o.m === x.m && o.d === x.d && (o.y === x.y || o.y === null || x.y === null)) ? from[k] : [])))];
    const best = its.map((f) => by(f)[i]).sort((a, b) => rank(a) - rank(b))[0] ?? by('')[i];
    return best.is === 'unknown' && files.some((f) => inText(x, f.replace(/\s+/g, ' '))) ? { ...best, is: null } : best;
  }) };
}

/** The words for it. `place`: where they were looked for, such as "in the contract". */
export function datedWords({ days }: Dated, place: string): { head: string; lines: { written: string; says: string }[]; more: number } {
  const n = days.length, away = days.filter((d) => d.is !== null), shown = days.filter((d) => d.is !== null || d.weekday);
  const say = ({ is, weekday }: Day): string => [
    is === null ? '' : is === 'asked' ? 'is from your question' : is === 'found' ? 'was found here before you asked' : is === 'today' ? 'is today' : is === 'never' ? 'is a day no calendar has' : is === 'unknown' ? 'could not be found or worked out. Check it before you rely on it' : 'way' in is ? `is ${is.way}` : `is ${is.off}`,
    weekday ? `${is === null ? 'is' : 'It is'} a ${weekday.is}, and not a ${weekday.said}` : '',
  ].filter(Boolean).join('. ');
  const rank = (d: Day): number => (d.is === 'never' || (typeof d.is === 'object' && d.is && ('off' in d.is || d.is.late)) || d.weekday ? 0 : d.is === 'unknown' ? 1 : 2);
  const head = !away.length
    ? n === 1 ? `The one date in this answer is ${place}` : `${n === 2 ? 'Both' : `All ${n}`} dates in this answer are ${place}`
    : n === 1 ? `The one date in this answer isn\u2019t ${place}` : away.length === n ? `${n === 2 ? 'Neither' : 'None'} of the ${n} dates in this answer is ${place}` : `${away.length} of the ${n} dates in this answer ${away.length === 1 ? 'isn\u2019t' : 'aren\u2019t'} ${place}`;
  const lines = [...shown].sort((a, b) => rank(a) - rank(b));
  return { head, lines: lines.slice(0, 6).map((d) => ({ written: d.written, says: say(d) })), more: Math.max(0, lines.length - 6) };
}
/** The same as one line of text. */
export function datedLine(dated: Dated, place: string): string {
  const { head, lines, more } = datedWords(dated, place);
  return `${head}${lines.length ? `. ${lines.map((l) => `${l.written} ${l.says}`).join('. ')}${more ? `. And ${more} more` : ''}` : ''}`;
}

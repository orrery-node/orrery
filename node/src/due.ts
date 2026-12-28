// What is coming in the papers of whoever has them: the days they name, and the days they only imply. "It renews unless you
// tell us at least sixty days before the end" is a date, once somebody finds where the year began and counts. This finds it
// and counts, on the computer the papers are on, with no AI and nothing sent. It goes by the words such lines are written
// with, so it can miss one that is put in some other way, and it judges nothing. English papers.
import { pieces, sentences, withoutPages } from './clauses.ts';
import { dateOf, dayNo, daysIn, later, lengthsIn, spanSaid, type Length, type Span } from './days.ts';
import { orderIn } from './table.ts';

export type Kind = 'stop' | 'keep' | 'renews' | 'pay' | 'back' | 'ends' | 'changes' | 'by' | 'starts' | 'on';
export type Due = { /** The day, counted from 1970. */ no: number; kind: Kind; /** The words it is from. */ say: string; /** The number of the clause, where there is one. */ at: string; /** How it was counted, when the paper does not name it. */ way: string | null };
/** What each kind is called where the days are listed. */
export const CALLED: Record<Kind, string> = { stop: 'Last day to say no', keep: 'Last day to extend it', renews: 'It goes on by itself', pay: 'To pay', back: 'Last day to give it back', ends: 'It ends', changes: 'The price changes', by: 'A deadline', starts: 'It begins', on: 'A day it names' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "July 2, 2027" */
export const dayWritten = (no: number): string => { const { y, m, d } = dateOf(no); return `${MONTHS[m - 1]} ${d}, ${y}`; };
export const todayNo = (now = new Date()): number => dayNo({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() })!;

type Day = { no: number; at: number; end: number; written: string; /** Called by a name here, and written out somewhere else. */ called?: true };
type Alone = { m: number; d: number; at: number; end: number };
type Line = { text: string; at: string; /** Which clause it is part of. */ clause: number; days: Day[]; alone: Alone[]; spans: Length[] };
type Term = { from: number; span: Span | null; last: number; line: Line; way: string | null };

/** A day on every line is a list of what has been, or a table of payments, and not a paper about one thing. */
const MOST_DAYS = 40, EACH = 8, LONG = 220;
const BEGINS = /\b(?:beg[aiu]n|start|commenc|effective|from)\w*\b[^.;]{0,40}$/i;
/** What stands between the first day and the last one: "to", "through and including", "(the 'Start Date') and ending on". */
const TO = /^(?:\s*\([^()]*\))?,?\s*(?:(?:up )?(?:to|through|thru|until|till)(?: and includ\w+)?|(?:and )?(?:(?:shall|will) )?(?:end\w*|expir\w*|terminat\w*)(?: (?:on|at midnight on))?|(?:and )?(?:(?:shall|will) )?(?:continu|remain|run|last)\w*(?: in (?:full )?(?:force|effect)(?: and effect)?)? (?:to|through|until|till)|[-\u2013\u2014])\s*(?:\w+,?\s+)?$/i;
const LASTS = /\b(?:runs?|lasts?|term|period|agreed|lease[ds]?|contract|agreement|membership|subscription|policy|plan)\b/i;
const RENEWS = /\b(?:auto[- ]?renew\w*|renew(?:s|ed|ing|al|als)?|(?:is|be|are|automatically|lease|agreement|contract|term) extend(?:s|ed)?|extends|continues? (?:for (?:another|further|successive|a further)|from|until|automatically|month|year|each)|goes on|go on|rolls? over|prolongs|is prolonged)\b/i;
/** It goes on only when somebody asks for it, or when both agree. */
const ASKED = /^\s*(?:please\s+)?(?:renew|extend)\b|\b(?:may|can|options?|rights?|entitled|wish\w*|want\w*|elect\w*)\b[^.;]{0,60}\b(?:renew(?:ed|s|ing)?|extend\w*|continue)\b|\b(?:renew(?:ed|s|ing)?|extend\w*)\b[^.;]{0,30}\b(?:only\b|by (?:mutual|written|agreement|giving)|upon (?:mutual|written|agreement)|with the (?:written )?(?:consent|agreement)|if (?:both|the parties))|\bmutual\w*\b[^.;]{0,40}\b(?:renew(?:ed|s|ing)?|extend\w*)\b/i, ITSELF_ON = /\bauto(?:matic\w*)?\b|\bunless\b|\bby itself\b|\bon its own\b/i;
/** A renewal that is only spoken of: "at each renewal", "the renewal price". */
const SPOKEN = /\b(?:at|upon|on|after|following|before|each|every|any)(?:\s+(?:each|every|any|the|such|a))?\s+renewals?\b|(?<!auto[- ]|automatic )\brenewal (?:terms?|periods?|fees?|rates?|prices?|pricing|premiums?|options?)\b|\b(?:an?|the|any|each|every|such|for|during)\s+renewed\s+(?:terms?|periods?|lease|contract|agreement|plan|membership|subscription)\b/gi;
/** Where a sentence comes to what happens after the first term. */
const THEN = /\b(?:renew\w*|thereafter|afterwards|after that|another|successive|goes on)\b/i;
const NEVER = /\b(?:not|never|no|without)\s+(?:be\s+)?(?:auto\w*\s+)?(?:renew\w*|extend\w*|prolong\w*|go on)\b(?!\s+(?:if|when|unless|where|once))/i;
/** The paper says how to keep it from going on. */
const OUT = /\b(?:unless|notice|cancel\w*|terminat\w*|turn\w*\b[^.;]{0,20}\boff|opt\w* out|stop|say no|until (?:one|either|you))\b/i;
/** Counted back from the end, or from the day it renews: "before the end", "prior to expiry", "days' notice". */
const BACK = /^['\u2019]?s?,?\s+(?:(?:or more|prior|written|advance|clear|in|calendar|full|and|of)\s+){0,4}(?:before|prior to|advance of|ahead of|notice)\b(?<to>[^.;,]{0,90})/i;
/** A notice of something else, and a letter that comes from the other side: "ninety days' notice of the new amount", "we remind you thirty days before". */
const ELSE = /notice\s+of\s+(?!(?:(?:its|their|his|her|your|the|such|an?|any|that)\s+)?(?:intent\w*|non|not\b|terminat|cancel|expir|wish|decision|desire|election|withdraw|renew))/i, TOLD = /\b(?:we|(?:the )?(?:landlord|company|provider|insurer|vendor|supplier|licensor|gym|bank))\b(?:(?!\b(?:unless|until)\b)[^.;,]){0,60}(?<!\b(?:is|are|be|been) )\b(?:send|tell|notif\w+|inform|remind\w*|e-?mail|write to|let you know|giv\w+ you|provid\w+)\b(?:(?!\b(?:unless|until)\b)[^.;,]){0,60}$/i;
const TO_END = /\b(?:end|ends|ending|expir\w+|over|renew\w*|terms?|anniversary|up)\b/i;
/** Any day will do, or the first of any month: there is no last day to name. */
const ANY = /\bmonth[- ]to[- ]month\b|\b(?:any|a|each|every) month\b|\bat any time\b|\bany (?:day|time)\b/i;
const OFF = /(?<!\b(?:if|when|once|unless|until|have|with|keep)\s+(?:(?:the|your)\s+)?)\bauto[- ]?renew\w*\s*(?::|is|was|has been)\s*(?:(?:currently|now)\s+)?(?:(?:turned|switched)\s+)?(?:off|disabled|inactive|cancell?ed|not (?:on|enabled|active))\b/i;
/** Before something the reader does, and not before anything the paper ends with. */
const THEIRS = /^\s*(?:you\b|(?:your |the |any |a )?(?:travel\w*|trip|flight|departure|arrival|visit|appointment|journey|holiday))/i;
const YEARLY = /\b(?:every|each|once a|per) year\b|\byearly\b|\bannual(?:ly)?\b/i;
const PAYS = /\b(?:pay(?:s|able|ment|ments)?|paid|due|owed?|charged?|billed|debited|take \$|collect)\b/i;
const ENDS = /\b(?:ends?|ending|expir\w+|until|through|valid|good|holds?|last day|closes?|lapses?)\b[^.;]{0,30}$/i;
const BY = /\b(?:by|no later than|not later than|before|deadline|on or before|latest)\b[^.;\d]{0,20}$/i;
const PRICE = /[$\u20ac\u00a3]\s?\d|\b(?:price|rate|rent|fee|premium|discount|costs?)\b/i;

/** "Cancel at least 24 hours before": a day, where days are counted. */
const hoursIn = (s: string): Length[] => [...s.matchAll(/\b(24|48|72|twenty-four|forty-eight|seventy-two)(?: ?\(\d\d\))?[ -]hours?\b/gi)].map((m) => ({ n: { 24: 1, 'twenty-four': 1, 48: 2, 'forty-eight': 2, 72: 3, 'seventy-two': 3 }[m[1].toLowerCase()]!, unit: 'day' as const, at: m.index, to: m.index + m[0].length }));
function linesOf(text: string): Line[] {
  const out: Line[] = [], order = orderIn(text.replace(/\s+/g, ' '));
  let clause = 0;
  for (const c of pieces(withoutPages(text), '\n')) {
    clause += 1;
    let at = c.at;
    // "… twelve months. 1.2 It renews" in one line of a page.
    for (const part of sentences(c.text).flatMap((x) => x.split(/(?<=[.;:])\s+(?=\d{1,2}(?:\.\d{1,2}){1,3}[.):]?\s+["\u201c(]?[A-Z])/))) {
      const own = /^(\d{1,2}(?:\.\d{1,2}){1,3})[.):]?\s+/.exec(part), s = own ? part.slice(own[0].length) : part;
      if (own) { at = own[1]; clause += 1; }
      const flat = s.replace(/\n/g, ' '), named = daysIn(flat);
      // 02/11 is a day once another one in the same paper says which number is the month.
      const days = named.flatMap((x) => { const no = x.y === null || (x.or && !order) ? null : dayNo(x.or && order === 'day' ? x.or : x); return no === null ? [] : [{ no, at: x.at, end: x.end, written: x.written }]; });
      out.push({ text: s, at, clause, days, alone: named.filter((x) => x.y === null).map(({ m, d, at, end }) => ({ m, d, at, end })), spans: [...lengthsIn(flat), ...hoursIn(flat)] });
    }
  }
  return called(out);
}
/** What a contract calls a day: "the Effective Date", "the Commencement Date". */
const NAME = "((?:[A-Z][a-z]+ ){1,3}Date)", CALLS = new RegExp(`^,?\\s*\\(\\s*(?:the|its|such date,? the)?\\s*["\u201c']?${NAME}`), IS = new RegExp(`${NAME}["\u201d']?(?:\\s+(?:of|for) (?:this|the) \\w+)?\\s*(?::|\\bis\\b|\\bmeans\\b|\\b(?:shall|will) be\\b)?\\s*(?:the\\s+)?$`);
/** The day the paper is from, however a line further down points to it. */
const MADE = /\b(?:made|entered into|executed|dated|effective)\b(?:\s+(?:and|is|made|entered|into|executed|effective)){0,5}\s+(?:as of|on|from|this)?\s*$/i, ITSELF = /\b(?:the )?(?:date (?:of (?:this|the) (?:agreement|contract|lease|policy|letter)|hereof|of (?:full )?(?:signing|signature|execution)|first (?:written|set forth|stated|above)[^.;,]{0,12})|day (?:it|this \w+) is (?:signed|entered into))\b/gi;
/** Puts the days that lines call by a name into those lines. A name that stands for two days stands for neither. */
function called(lines: Line[]): Line[] {
  const days = new Map<string, number | null>(), tell = (name: string, no: number) => { const k = name.toLowerCase(), had = days.get(k); days.set(k, had === undefined || had === no ? no : null); };
  let made: number | null | undefined;
  for (const l of lines) for (const d of l.days) {
    const all = flat(l), ahead = all.slice(0, d.at), name = CALLS.exec(all.slice(d.end))?.[1] ?? IS.exec(ahead)?.[1];
    if (name) tell(name, d.no);
    if (MADE.test(ahead)) made = made === undefined || made === d.no ? d.no : null;
  }
  // "Effective as of September 1, 2026", and "the Effective Date" from there on.
  if (made && !days.has('effective date')) days.set('effective date', made);
  if (!days.size && !made) return lines;
  const names = new RegExp(NAME, 'g');
  for (const l of lines) {
    const all = flat(l), more: Day[] = [], add = (no: number | null | undefined, at: number, written: string) => { if (no && !l.days.some((d) => Math.abs(d.at - at) < written.length + 30)) more.push({ no, at, end: at + written.length, written, called: true }); };
    for (const m of all.matchAll(names)) { const known = [...days.keys()].find((k) => m[1].toLowerCase().endsWith(k)); if (known) add(days.get(known), m.index + m[1].length - known.length, known); }
    for (const m of all.matchAll(ITSELF)) add(made, m.index, m[0]);
    if (more.length) l.days = [...l.days, ...more].sort((a, b) => a.at - b.at);
  }
  return lines;
}
/** The day somebody put on it is not a day that is coming. */
const SIGNED = /\b(?:signed|dated|issued|printed|sent|written|made|updated|published|posted|generated|created|revised|modified)\b[^.;]{0,24}$/i;
/** What a paper of this kind says it is, in its first lines. */
const BOUGHT = /\b(?:receipt|invoice|order|purchase|bought)\b/i;
const flat = (l: Line): string => l.text.replace(/\n/g, ' ');
const long = (s: Span): boolean => s.unit === 'month' || s.unit === 'year';
const before = (l: Line, at: number, n = 70): string => flat(l).slice(Math.max(0, at - n), at);

/** The words around a day: its own line in a bill, where every line says one thing, and its sentence everywhere else. */
function saying(l: Line, at: number): string {
  const all = flat(l), rows = l.text.split('\n');
  if (rows.length > 1 && !/[a-z,\d]\n[a-z]/.test(l.text)) { let k = 0; for (const r of rows) { if (at < k + r.length + 1) return cut(r.trim(), at - k); k += r.length + 1; } }
  return cut(all, at);
}
function cut(s: string, at: number): string {
  if (s.length <= LONG) return s;
  const from = Math.max(0, Math.min(at - 90, s.length - LONG)), a = from ? s.indexOf(' ', from) + 1 : 0, b = s.length > a + LONG ? s.lastIndexOf(' ', a + LONG) : s.length;
  return `${a ? '\u2026 ' : ''}${s.slice(a, b)}${b < s.length ? ' \u2026' : ''}`;
}

/** How long the paper runs: from a day it names, for as long as it says there or, when it says so in one place only, there. */
function termsOf(lines: readonly Line[]): Term[] {
  const out: Term[] = [], begun: { no: number; line: Line }[] = [];
  const add = (from: number, span: Span, line: Line) => out.push({ from, span, last: later(from, span, 1) - 1, line, way: `${spanSaid(span)} from ${dayWritten(from)}` });
  for (const l of lines) {
    const all = flat(l);
    let until = -1;
    for (const [i, d] of l.days.entries()) {
      const next = l.days[i + 1];
      // "From the 1st of February to the 31st of January": the second day ends what the first began, and begins nothing.
      if (i === until) continue;
      if (next && TO.test(all.slice(d.end, next.at)) && next.no > d.no) { out.push({ from: d.no, span: null, last: next.no, line: l, way: null }); until = i + 1; continue; }
      const ahead = before(l, d.at), renewed = all.search(THEN);
      if (/\b(?:end|ends|ending|expir\w+)\b[^.;]{0,24}$/i.test(ahead)) { out.push({ from: d.no, span: null, last: d.no, line: l, way: null }); continue; }
      if (!BEGINS.test(ahead)) continue;
      // The length beside it, before the sentence comes to what happens afterwards.
      const spans = l.spans.filter((s) => long(s) && (renewed < 0 || s.at < renewed || renewed < d.at) && !/\bfirst\s+$/i.test(all.slice(0, s.at)));
      if (spans.length && (LASTS.test(all) || /\bfor\s+(?:\w+\s+){0,3}$/i.test(all.slice(0, spans[0].at)))) add(d.no, spans[0], l); else begun.push({ no: d.no, line: l });
    }
  }
  if (out.length) return out;
  const from = [...new Set(begun.map((b) => b.no))], saying = lines.flatMap((l) => { const all = flat(l), renewed = all.search(THEN); return l.spans.filter((s) => long(s) && LASTS.test(all) && (renewed < 0 || s.at < renewed) && /\b(?:for|term|period|runs?|lasts?|is|of)\b[^.;]{0,24}$/i.test(all.slice(0, s.at)) && !BACK.test(all.slice(s.to)) && !/\b(?:first|last|once in|within|after)\s+$/i.test(all.slice(0, s.at))).map((s) => ({ s, l })); });
  if (from.length === 1 && new Set(saying.map(({ s }) => spanSaid(s))).size === 1) add(from[0], saying[0].s, saying[0].l);
  return out;
}

/** How long it goes on for, each time: "for another twelve months", "successive one (1) year terms", "another year". */
function renewalOf(l: Line, at: number, term: Span | null): Span | null {
  const all = flat(l), s = l.spans.find((x) => x.at >= at && long(x) && !BACK.test(all.slice(x.to)));
  if (s) return s;
  const one = /\b(?:another|a further|one more|each|every|successive|yearly|month(?:ly)?)\s+(year|month)?/i.exec(all.slice(at));
  if (one?.[1]) return { n: 1, unit: one[1].toLowerCase() as Span['unit'] };
  return YEARLY.test(all) ? { n: 1, unit: 'year' } : term;
}
type Notice = { span: Length; line: Line; /** It is counted back from the day it renews, and not from the last day. */ renewal: boolean };
/** The notice it takes: in the line that says it goes on, in one of the same clause, or else in another. */
function noticeOf(lines: readonly Line[], own: Line): Notice | null {
  const near = [own, ...lines.filter((l) => l !== own && l.clause === own.clause), ...lines.filter((l) => l.clause !== own.clause && OUT.test(flat(l)) && /\b(?:renew\w*|terminat\w*|cancel\w*)\b/i.test(flat(l)))];
  for (const l of near) for (const s of l.spans) {
    const all = flat(l), m = BACK.exec(all.slice(s.to)), to = m?.groups?.to ?? '', ahead = all.slice(Math.max(0, s.at - 90), s.at);
    if (!m || /^\s*(?:the )?(?:first|1st)\b/i.test(to) || ANY.test(to) || ELSE.test(m[0]) || TOLD.test(ahead)) continue;
    // "30 days' written notice of its intention not to renew, prior to the end": what the notice says is not what it is counted from.
    const from = to.replace(/\b(?:non[- ]?|not (?:to )?)renew\w*/gi, '');
    if (TO_END.test(to) || (TO_END.test(ahead) && !THEIRS.test(to)) || (l === own && /\bunless\b/i.test(ahead)) || (l.clause === own.clause && /\b(?:cancel\w*|stop|turn\w*\b[^.;]{0,20}\boff|opt\w* out|tell us)\b/i.test(ahead) && /^\s*(?:$|to avoid|that|then|it\b|this|your|the (?:day|date|charge|next))/i.test(to))) return { span: s, line: l, renewal: /\b(?:renew\w*|anniversary)\b/i.test(from) && !/\b(?:end|expir\w+)\b/i.test(from) };
  }
  return null;
}

/** Every day from today on that one paper names, or that can be counted from what it says. The nearest first. */
export function dueIn(text: string, now = todayNo()): Due[] {
  const lines = linesOf(text), named = lines.flatMap((l) => l.days.filter((d) => !d.called).map((d) => ({ ...d, l })));
  if (!lines.length || new Set(named.map((d) => d.no)).size > MOST_DAYS) return [];
  const out: Due[] = [], used = new Set<number>(), put = (d: Due) => { if (!out.some((o) => o.no === d.no && (o.kind === d.kind || d.kind === 'on' || o.say === d.say))) out.push(d); };
  const terms = termsOf(lines), renewing = lines.some((l) => NEVER.test(flat(l)) && !OUT.test(flat(l)) && !/\bin writing\b/i.test(flat(l))) || lines.some((l) => OFF.test(flat(l))) ? [] : lines.filter((l) => RENEWS.test(flat(l).replace(SPOKEN, ' ')) || (l.spans.length && ASKED.test(flat(l)) && !ITSELF_ON.test(flat(l))));

  // It goes on unless somebody says no in time: the last day to say so. A second clause about the same renewal adds nothing to it.
  const said = new Set<number>(), going: Due[] = [];
  for (const l of renewing) {
    const all = flat(l), at = all.search(RENEWS), asked = ASKED.test(all) && !ITSELF_ON.test(all), term0 = asked ? terms.find((t) => t.line.clause === l.clause) ?? (new Set(terms.map((t) => t.last)).size === 1 ? terms[0] : undefined) : undefined;
    if (asked) {
      // An option: it ends unless somebody asks in time.
      const n = term0 && term0.last >= now ? noticeOf(lines, l) : null, no = n && later(term0!.last, n.span, -1);
      if (n && no && no >= now && n.line === l) put({ no, kind: 'keep', say: cut(all, n.span.at), at: l.at, way: `${spanSaid(n.span)} before ${dayWritten(term0!.last)}${term0!.way ? `: ${term0!.way}` : ', its last day'}` });
      continue;
    }
    const notice = OUT.test(all) || lines.some((x) => x.clause === l.clause && OUT.test(flat(x))) ? noticeOf(lines, l) : null;
    const yearly = YEARLY.test(all) ? l.alone.find((a) => /\b(?:on|every|each)\s+(?:\w+\s+)?$/i.test(all.slice(0, a.at))) : undefined;
    // "Renews on March 3, 2027": the day itself is named.
    const on = l.days.find((d) => d.no >= now && /\b(?:on|from|as of)\s+(?:\w+,?\s+)?$/i.test(all.slice(0, d.at)) && RENEWS.test(all.slice(Math.max(0, d.at - 60), d.at)));
    let last: number | null = null, way = '';
    if (on) { last = on.no - 1; way = `it renews on ${dayWritten(on.no)}`; used.add(on.no); } else if (yearly) {
      const y = dateOf(now).y, next = [y, y + 1].map((k) => dayNo({ y: k, m: yearly.m, d: yearly.d })).find((n) => n !== null && n >= now);
      if (next === undefined || next === null) continue;
      last = next - 1; way = `it renews on ${dayWritten(next)}`;
    } else {
      const term = terms.find((t) => t.line.clause === l.clause) ?? (terms.length === 1 || new Set(terms.map((t) => t.last)).size === 1 ? terms[0] : undefined);
      if (!term) continue;
      last = term.last;
      const again = renewalOf(l, at, term.span), first = last;
      for (let i = 0; last < now && again && i < 400; i++) last = later(term.from, { n: (term.span ? months(term.span) : 0) + (i + 1) * months(again), unit: 'month' }, 1) - 1;
      if (last < now || (again && months(again) <= 1 && last !== first)) continue;
      way = last === first ? (term.way ?? `it ends on ${dayWritten(last)}`) : `it began on ${dayWritten(term.from)} and has gone on since`;
    }
    used.add(last);
    const renews = last + 1, from = on || yearly || notice?.renewal ? renews : last, stop = notice ? later(from, notice.span, -1) : null;
    if (stop !== null && stop >= now) { said.add(renews); put({ no: stop, kind: 'stop', say: cut(flat(notice!.line), notice!.span.at), at: notice!.line.at, way: `${spanSaid(notice!.span)} before ${dayWritten(from)}${way === `it ends on ${dayWritten(from)}` ? ', its last day' : way === `it renews on ${dayWritten(from)}` ? ', the day it renews' : way ? `: ${way}` : ''}` }); }
    else going.push({ no: renews, kind: 'renews', say: cut(all, at), at: l.at, way: stop === null ? (on ? null : way || null) : `the last day to say no was ${dayWritten(stop)}` });
  }
  for (const d of going) if (!said.has(d.no)) put(d);

  // Moving out takes a notice as well, in a lease that says nothing of renewing.
  if (!out.some((d) => d.kind === 'stop')) for (const l of lines) if (/\b(?:vacat\w+|mov\w+ out|leav\w+|not (?:to )?renew|non-?renew\w*)\b/i.test(flat(l)) && !RENEWS.test(flat(l).replace(/\b(?:non-?|not (?:to )?)renew\w*/gi, ' '))) {
    const n = noticeOf([l], l), t = terms.length === 1 || new Set(terms.map((x) => x.last)).size === 1 ? terms[0] : undefined, no = n && t && t.last >= now ? later(t.last, n.span, -1) : null;
    if (n && t && no !== null && no >= now) { put({ no, kind: 'stop', say: cut(flat(l), n.span.at), at: l.at, way: `${spanSaid(n.span)} before ${dayWritten(t.last)}${t.way ? `: ${t.way}` : ', its last day'}` }); break; }
  }

  // A price that holds for so long: "$45 a month for the first twelve months".
  for (const l of lines) if (PRICE.test(flat(l))) {
    const all = flat(l), s = l.spans.find((x) => long(x) && /\b(?:first|initial)\s+$/i.test(all.slice(0, x.at)));
    const from = s && (l.days.find((d) => BEGINS.test(before(l, d.at))) ?? null);
    if (s && from) { const no = later(from.no, s, 1); used.add(from.no); if (no >= now) put({ no, kind: 'changes', say: cut(all, s.at), at: l.at, way: `${spanSaid(s)} after ${dayWritten(from.no)}` }); }
  }

  // Once a year on a day, and it isn't the day it renews.
  for (const l of lines) if (YEARLY.test(flat(l)) && !RENEWS.test(flat(l))) for (const a of l.alone) {
    const y = dateOf(now).y, next = [y, y + 1].map((k) => dayNo({ y: k, m: a.m, d: a.d })).find((n) => n !== null && n >= now);
    if (next) put({ no: next, kind: PAYS.test(flat(l)) ? 'pay' : 'on', say: saying(l, a.at), at: l.at, way: 'once a year' });
  }

  const kindOf = (l: Line, at: number, end: number, no: number): Kind => {
    const ahead = before(l, at, 60), all = flat(l), pays = /\b(?:pay(?:able|ment|ments)?|due|owed?|balance)\b[^.;]{0,40}$/i.test(ahead);
    if (pays || (BY.test(ahead) && PAYS.test(all)) || /^,?\s+(?:we|they|it)\s+(?:will\s+|shall\s+)?(?:charges?|takes?|collects?|debits?|bills?)\b/i.test(all.slice(end))) return 'pay';
    if (/\b(?:debit|charge|collect|withdraw|bill|deduct)(?:ed|s)?\b(?:[^.;]|\.\d){0,60}\bon(?: or (?:after|about))?\s+(?:\w+,?\s+)?$/i.test(ahead) && /[$\u20ac\u00a3]\s?\d/.test(all)) return 'pay';
    if (terms.some((t) => t.from === no && t.last > no)) return 'starts';
    if (/\b(?:have|has|had) until\s+(?:\w+,?\s+)?$/i.test(ahead)) return 'by';
    if (/\b(?:rate|price|discount|promo\w*|introductory|deal)\b(?:[^.;]|\.\d){0,30}\b(?:ends?|expires?|until|through|good|holds?)\b[^.;]{0,20}$/i.test(ahead)) return 'changes';
    if (ENDS.test(ahead) || terms.some((t) => t.last === no)) return 'ends';
    if (BY.test(ahead)) return 'by';
    if (/\b(?:beg[aiu]n|start|commenc)\w*\b[^.;]{0,30}$/i.test(ahead)) return 'starts';
    return PRICE.test(all) && /\b(?:from|as of|starting|effective)\s+(?:\w+\s+)?$/i.test(ahead) && /^[^.;]{0,60}(?:[$\u20ac\u00a3]|\bprice|\brate|\brent)/i.test(all.slice(end)) ? 'changes' : PAYS.test(ahead.slice(-30)) ? 'pay' : 'on';
  };
  for (const { no, at, end, l } of named) if (no >= now && !used.has(no) && !SIGNED.test(before(l, at))) put({ no, kind: kindOf(l, at, end, no), say: saying(l, at), at: l.at, way: null });

  // "The estimate holds for ninety days", "within thirty days for the full price": from the day on the paper itself.
  const letter = named.find((d) => d.no <= now)?.no ?? null, bought = BOUGHT.test(text.slice(0, 400));
  if (letter !== null) for (const l of lines) for (const s of l.spans) {
    const all = flat(l), ahead = all.slice(0, s.at), after = all.slice(s.to);
    const kind: Kind | null = /\b(?:valid|holds?|holds? good|good|open)\s+for\s+$/i.test(ahead) ? 'ends' : bought && /\bwithin\s+$/i.test(ahead) && /\b(?:return\w*|come back|bring\w* back|exchange\w*|refund\w*|money back|full price)\b/i.test(all) && !/^\s+(?:of|from|after)\s+(?!(?:the\s+)?(?:purchase|delivery|receipt|order|buying))/i.test(after) ? 'back' : bought && long(s) && /\b(?:guarantee|warranty)\b/i.test(all) ? 'ends' : null;
    if (!kind && /\bwithin\s+(?:a period of\s+)?$/i.test(ahead) && /^\s+(?:of|from|after)\s+(?:the\s+)?date\s+(?:of|on)\s+this\s+(?:letter|notice|decision|bill|statement|invoice|email)\b/i.test(after)) { const by = later(letter, s, 1); if (by >= now) put({ no: by, kind: PAYS.test(all) ? 'pay' : 'by', say: cut(all, s.at), at: l.at, way: `${spanSaid(s)} after ${dayWritten(letter)}` }); }
    if (!kind) continue;
    const no = later(letter, s, 1);
    if (no >= now) put({ no, kind, say: cut(all, s.at), at: l.at, way: `${spanSaid(s)} after ${dayWritten(letter)}` });
  }

  // "Net 30" on an invoice that gives its own day and no day to pay by.
  const net = /\bnet[ -]?(\d{1,3})\b(?![.,]?\d)/i.exec(text), billed = named.find((d) => d.no <= now && /\b(?:invoice|issued?|bill(?:ing)?)\s+(?:date|on)\b[^.;\d]{0,12}$/i.test(before(d.l, d.at)));
  if (net && billed && !out.some((d) => d.kind === 'pay')) { const no = billed.no + Number(net[1]), l = lines.find((x) => flat(x).includes(net[0])); if (no >= now && l) put({ no, kind: 'pay', say: saying(l, flat(l).indexOf(net[0])), at: l.at, way: `${net[1]} days after ${dayWritten(billed.no)}` }); }

  // "Tell us by January 4", in a letter of December.
  for (const l of lines) for (const a of l.alone) if (BY.test(before(l, a.at)) && !YEARLY.test(flat(l))) {
    const near = l.days[0]?.no ?? lines.find((x) => x.clause === l.clause && x.days.length)?.days[0].no ?? null, from = letter ?? near;
    if (from === null) continue;
    const y = dateOf(from).y, no = [y - 1, y, y + 1].map((k) => dayNo({ y: k, m: a.m, d: a.d })).filter((n) => n !== null).sort((p, q) => (letter === null ? Math.abs(p - from) - Math.abs(q - from) : Number(p < from) - Number(q < from) || Math.abs(p - from) - Math.abs(q - from)))[0];
    if (no !== undefined && no >= now && no - from < 330) put({ no, kind: PAYS.test(flat(l)) ? 'pay' : 'by', say: saying(l, a.at), at: l.at, way: `the year is ${dateOf(no).y}, going by ${letter === null ? 'the date beside it' : `its date, ${dayWritten(from)}`}` });
  }

  // A term with an end and nothing after it.
  for (const t of terms) if (t.last >= now && !used.has(t.last)) put({ no: t.last, kind: 'ends', say: cut(flat(t.line), 0), at: t.line.at, way: t.way });
  return out.sort((a, b) => a.no - b.no).slice(0, EACH);
}
const months = ({ n, unit }: Span): number => (unit === 'year' ? 12 * n : n);

/** What is ahead in all of them, the nearest first. The same line in two copies of a paper is one. */
export function dueOf(docs: readonly { text: string }[], now = todayNo()): (Due & { doc: number })[] {
  const seen = new Set<string>();
  return docs.flatMap(({ text }, doc) => dueIn(text, now).map((d) => ({ ...d, doc }))).filter((d) => { const k = `${d.no} ${d.kind} ${d.say}`; return !seen.has(k) && !!seen.add(k); }).sort((a, b) => a.no - b.no || a.doc - b.doc);
}

/** "in 6 days", as a list says it beside the day. */
export const until = (no: number, now = todayNo()): string => { const n = no - now; return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 60 ? `in ${n} days` : n < 730 ? `in ${Math.round(n / 30.44)} months` : `in ${Math.floor(n / 365.25)} years`; };

/** Whether a question is about time, so that the days counted here go along with it. */
const TIMED = /\b(?:when|dates?|days?|weeks?|deadlines?|how long|until|till|due|renew\w*|extend\w*|expir\w*|notice|cancel\w*|terminat\w*|ends?|ending|coming up|ahead|upcoming|next (?:week|month|year)|calendar|soon|late)\b/i;
export const asksWhen = (question: string): boolean => TIMED.test(question);
/** Whether it is about what is coming, whatever it is: then every paper with a day in it is close to the question. */
export const asksAhead = (question: string): boolean => /\b(?:coming up|ahead|upcoming|soon|deadlines?|calendar|(?:next|this|coming) (?:week|month|year)|(?:dates?|days?) (?:are|do|should|can)|which dates?|what dates?)\b/i.test(question);
const NOTE = 'Days this computer counted or found in these files:';
/** The days, for the computer that answers: which file each is from, by the number it goes under, and how it was counted. */
export function dueText(due: readonly (Due & { doc: number })[], number: (doc: number) => number | undefined, bytes: number): string {
  let left = bytes - NOTE.length - 2;
  const lines: string[] = [];
  for (const d of due) {
    const n = number(d.doc);
    if (n === undefined) continue;
    const line = `[${n}] ${CALLED[d.kind]}: ${dayWritten(d.no)}${d.way ? ` (${d.way})` : ''}`;
    if ((left -= line.length + 1) < 0) break;
    lines.push(line);
  }
  return lines.length ? `${NOTE}\n${lines.join('\n')}` : '';
}

const HEAD = 90;
/** The first line that says something, for a file whose beginning did not go along. */
export const headOf = (text: string): string => { const l = text.split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).find((x) => /\p{L}{3}/u.test(x)) ?? ''; return l.length > HEAD ? `${l.slice(0, HEAD - 1).trimEnd()}\u2026` : l; };
/** What a paper is called where its days are listed: what an email is about, or the first line that says something. */
export const titleOf = (text: string): string => /^Subject: *(\S.*)$/m.exec(text.slice(0, 1_500))?.[1].trim().slice(0, 90) ?? headOf(text);

const two = (n: number): string => String(n).padStart(2, '0');
const compact = (no: number): string => { const { y, m, d } = dateOf(no); return `${y}${two(m)}${two(d)}`; };
/** A line of a calendar file is at most 75 bytes long, and goes on in the next one after a space. */
function folded(line: string): string {
  const out: string[] = [], bytes = new TextEncoder();
  let now = '', n = 0;
  for (const c of line) { const b = bytes.encode(c).length; if (n + b > 74) { out.push(now); now = ' '; n = 1; } now += c; n += b; }
  return [...out, now].join('\r\n');
}
const escaped = (s: string): string => s.replace(/\s+/g, ' ').replace(/[\\;,]/g, (c) => `\\${c}`);
/** Reminds a week before the last day to say no, and the day before everything else. */
const AHEAD: Partial<Record<Kind, string>> = { stop: '-P7D', keep: '-P7D' };
/** The days as a file every calendar opens. `title`: what a paper is called there. */
export function calendarOf(due: readonly { no: number; kind: Kind; say: string; way: string | null; title: string }[], stamp = new Date()): string {
  const at = stamp.toISOString().replace(/[-:]|\.\d+/g, '');
  const events = due.flatMap((d, i) => [
    'BEGIN:VEVENT', `UID:${compact(d.no)}-${i + 1}-${at}@papers`, `DTSTAMP:${at}`, `DTSTART;VALUE=DATE:${compact(d.no)}`, `DTEND;VALUE=DATE:${compact(d.no + 1)}`,
    `SUMMARY:${escaped(`${CALLED[d.kind]}: ${d.title}`)}`, `DESCRIPTION:${escaped(`${d.say}${d.way ? ` (${d.way})` : ''}`)}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escaped(`${CALLED[d.kind]}: ${d.title}`)}`, `TRIGGER:${AHEAD[d.kind] ?? '-P1D'}`, 'END:VALARM', 'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orrery//Days ahead//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].map(folded).join('\r\n') + '\r\n';
}

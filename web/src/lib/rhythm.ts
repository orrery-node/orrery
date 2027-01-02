// What the times of a saved chat say about the people in it: who writes first, who takes how long to answer, when it went
// quiet and which questions nobody answered. Counted on the computer of whoever asks, from the lines a messenger saves, with
// no AI. Who was right is a question for somebody else.
import { at12, type When } from './clock.ts';

/** One message: when, by the clock of the phone it was saved on. */
export type Said = { who: string; at: number; text: string };
export type Person = { who: string; said: number; /** Words in a message, on average. */ words: number; /** How many of the conversations they opened. */ starts: number; /** Minutes until they answer, the middle one of all their answers. */ wait: number | null; /** How often they said sorry. */ sorry: number; /** Questions of theirs nobody answered in time. */ left: number };
export type Rhythm = { people: Person[]; said: Said[]; talks: number; /** The longest time nobody wrote, and who did then. */ quiet: { from: number; to: number; broke: string } | null; left: { who: string; at: number; text: string; /** When somebody wrote again. */ until: number | null }[] };

export const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
/** After this long without a word the next one opens a new conversation, and a question has been left. */
export const PAUSE = 6 * HOUR;

const DATE = '(\\d{1,4}[./-]\\d{1,2}[./-]\\d{1,4})\\.?', CLOCK = '((?:\uc624\uc804|\uc624\ud6c4) ?)?(\\d{1,2})[:.](\\d{2})(?:[:.]\\d{2})?(?:[ \\u00a0\\u202f]?([ap])\\.?m\\.?)?', WHO = '([^\\n:\\[\\]\\t]{1,40}?)', MARK = '[\\u200e\\u200f\\u202a-\\u202e]*';
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
type Head = { date?: string; clock: (string | undefined)[]; who?: string; rest: string };
/** How a messenger starts a line: with a day of its own, or under one that stands over the lines of that day. */
const WAYS: ((l: string) => Head | null)[] = [
  // WhatsApp on an iPhone, and on Android
  (l) => { const m = new RegExp(`^${MARK}\\[${DATE},? ${CLOCK}\\] ${MARK}(?:~[ \\u00a0\\u202f]?)?(?:${WHO}:(?: |$))?(.*)$`, 'i').exec(l); return m && { date: m[1], clock: m.slice(2, 6), who: m[6], rest: m[7] }; },
  (l) => { const m = new RegExp(`^${MARK}${DATE},? ${CLOCK} [-\\u2013] (?:~[ \\u00a0\\u202f]?)?(?:${WHO}:(?: |$))?(.*)$`, 'i').exec(l); return m && { date: m[1], clock: m.slice(2, 6), who: m[6], rest: m[7] }; },
  // Telegram, as it is copied: who and when over what they wrote
  (l) => { const m = new RegExp(`^${WHO}, \\[${DATE},? ${CLOCK}\\]:?\\s*(.*)$`, 'i').exec(l); return m && { who: m[1], date: m[2], clock: m.slice(3, 7), rest: m[7] }; },
  // KakaoTalk on a phone, in English and in Korean
  (l) => { const m = new RegExp(`^([a-z]{3,9}\\.? \\d{1,2}, \\d{4}|\\d{4}\ub144 \\d{1,2}\uc6d4 \\d{1,2}\uc77c)(?: at|,)? ${CLOCK}, (?:${WHO} : )?(.*)$`, 'i').exec(l); return m && { date: m[1], clock: m.slice(2, 6), who: m[6], rest: m[7] }; },
  // KakaoTalk on a computer, and LINE: the day stands over them
  (l) => { const m = new RegExp(`^\\[([^\\[\\]\\n]{1,40})\\] \\[${CLOCK}\\] (.*)$`, 'i').exec(l); return m && { who: m[1], clock: m.slice(2, 6), rest: m[6] }; },
  (l) => { const m = new RegExp(`^${CLOCK}\\t([^\\t\\n]{1,40})\\t(.*)$`, 'i').exec(l); return m && { clock: m.slice(1, 5), who: m[5], rest: m[6] }; },
];
/** A day that stands on a line of its own. */
const ALONE = /^[-\s]*(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?,? )?((?:[a-z]{3,9}\.? \d{1,2}, \d{4})|(?:\d{4}\ub144 \d{1,2}\uc6d4 \d{1,2}\uc77c)|(?:\d{1,4}[./-]\d{1,2}[./-]\d{1,4}))\.?\s*(?:\(?[\p{L}.]{1,9}\)?)?[-\s]*$/iu;

/** The three numbers of a date, in the order they stand, or a day that says itself which is which. */
function numbers(date: string): { y?: number; m?: number; d?: number; a?: number; b?: number } | null {
  const ko = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*$/.exec(date), en = /^([a-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/i.exec(date);
  if (en) { const m = MONTHS.indexOf(en[1].toLowerCase()); return m < 0 ? null : { y: +en[3], m: m + 1, d: +en[2] }; }
  if (ko) return { y: +ko[1], m: +ko[2], d: +ko[3] };
  const n = /^(\d{1,2})\D(\d{1,2})\D(\d{2}|\d{4})$/.exec(date);
  return n && { a: +n[1], b: +n[2], y: +n[3] < 100 ? 2000 + +n[3] : +n[3] };
}

/** Lines a messenger writes itself, and what it leaves where a picture was. */
const ITSELF = /^(?:messages and calls are end-to-end encrypted|you (?:created|added|changed|removed)|missed (?:voice|video) call|this message was deleted|you deleted this message|waiting for this message)/i;
const NO_WORDS = /^(?:<[^<>]{3,40}>|<attached: [^<>]+>|(?:image|video|audio|sticker|gif|document|contact card) omitted|photo|\uc0ac\uc9c4|\uc774\ubaa8\ud2f0\ucf58|\ub3d9\uc601\uc0c1)$/i;
const SORRY = /(?<!\p{L})(?:sorry|my bad|apologi[sz]e|apolog(?:y|ies)|lo siento|perd[o\u00f3]n|d\u00e9sol\u00e9e?|entschuldig\p{L}*|tut mir leid|scusa)(?!\p{L})|\ubbf8\uc548|\uc8c4\uc1a1/iu;
const ASKS = /[?\uff1f](?:[\s"'\u201d\u2019)!\p{Extended_Pictographic}\ufe0f]*)$/u;
const middle = (n: number[]): number => { const s = [...n].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

/** Every message of a saved chat with its time, or none where the lines don't say what day they are from. */
export function saidIn(text: string): Said[] {
  const lines = text.split(/\r?\n/), way = WAYS.map((w) => ({ w, n: lines.slice(0, 400).reduce((n, l) => n + (w(l)?.who ? 1 : 0), 0) })).sort((a, b) => b.n - a.n)[0];
  if (way.n < 2) return [];
  const heads: { h: Head; day: string; more: string[] }[] = [];
  let day = '', open: string[] | null = null;
  for (const l of lines) {
    const h = way.w(l);
    if (h) { const on = h.date ?? day; open = null; if (h.who && on) { open = []; heads.push({ h, day: on, more: open }); } continue; }
    const alone = ALONE.exec(l.trim());
    if (alone && numbers(alone[1])) { day = alone[1]; open = null; continue; }
    open?.push(l);
  }
  // 03/04 is a day in March or in April. The whole chat says which: one number over 12, or days that only go forward one way.
  const days = heads.map((x) => numbers(x.day)), plain = days.filter((d) => d?.a !== undefined);
  const forward = (first: boolean) => { let was = -Infinity, back = 0; for (const d of plain) { const t = Date.UTC(d!.y!, (first ? d!.a! : d!.b!) - 1, first ? d!.b! : d!.a!); if (t < was) back++; was = t; } return back; };
  const month = plain.some((d) => d!.a! > 12) ? false : plain.some((d) => d!.b! > 12) ? true : forward(true) !== forward(false) ? forward(true) < forward(false) : heads.some((x) => x.h.clock[3]) && !/^\d+\./.test(heads[0]?.day ?? '');
  return heads.flatMap(({ h, more }, i) => {
    const d = days[i], when: When | null = d && { y: d.y!, m: d.m ?? (month ? d.a! : d.b!), d: d.d ?? (month ? d.b! : d.a!) }, at = when && at12(when, h.clock), own = [h.rest, ...more].join('\n').replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim();
    return at === null || ITSELF.test(own) ? [] : [{ who: h.who!.trim(), at, text: own }];
  });
}

const wordsOf = (t: string): number => (NO_WORDS.test(t) ? 0 : (t.match(/[\p{L}\p{N}\u2019']+/gu) ?? []).length);

/** What a chat's times say. Null for a few lines, for one person alone, and where no line has a day. */
export function rhythmIn(text: string): Rhythm | null {
  const said = saidIn(text).sort((a, b) => a.at - b.at), names = [...new Set(said.map((s) => s.who))];
  if (said.length < 12 || names.length < 2 || said[said.length - 1].at - said[0].at < DAY) return null;
  const of = new Map(names.map((who) => [who, { who, said: 0, words: 0, starts: 0, waits: [] as number[], sorry: 0, left: 0 }]));
  const left: Rhythm['left'] = [];
  let talks = 0, quiet: Rhythm['quiet'] = null;
  said.forEach((s, i) => {
    const p = of.get(s.who)!, was = said[i - 1], gap = was ? s.at - was.at : Infinity;
    p.said++; p.words += wordsOf(s.text); if (SORRY.test(s.text)) p.sorry++;
    if (gap >= PAUSE) { talks++; p.starts++; } else if (was.who !== s.who) p.waits.push(gap / MINUTE);
    if (was && gap > (quiet ? quiet.to - quiet.from : 0)) quiet = { from: was.at, to: s.at, broke: s.who };
    if (ASKS.test(s.text)) {
      const next = said.slice(i + 1, i + 400).find((n) => n.who !== s.who);
      // The last question of all may still get its answer.
      if (next ? next.at - s.at >= PAUSE : i < said.length - 1 && said[said.length - 1].at - s.at >= PAUSE) { p.left++; left.push({ who: s.who, at: s.at, text: s.text, until: next?.at ?? null }); }
    }
  });
  const people = [...of.values()].map(({ waits, words, ...p }) => ({ ...p, words: Math.round((words / p.said) * 10) / 10, wait: waits.length < 5 ? null : Math.round(middle(waits)) })).sort((a, b) => b.said - a.said);
  return { people, said, talks, quiet: quiet && (quiet as { from: number; to: number }).to - (quiet as { from: number; to: number }).from >= 2 * DAY ? quiet : null, left };
}

const NAMES = 'January February March April May June July August September October November December'.split(' ');
export const sayDay = (at: number, year = false): string => { const d = new Date(at); return `${d.getUTCDate()} ${NAMES[d.getUTCMonth()]}${year ? ` ${d.getUTCFullYear()}` : ''}`; };
export const sayTime = (at: number): string => new Date(at).toISOString().slice(11, 16);
/** "3 minutes", "2 hours": how long something took, as somebody would say it. */
export function sayWait(minutes: number): string {
  if (minutes < 1) return 'under a minute';
  if (minutes < 90) return `${Math.round(minutes)} minute${Math.round(minutes) === 1 ? '' : 's'}`;
  const h = Math.round(minutes / 30) / 2;
  return `${h} hours`;
}
export const sayQuiet = (ms: number): string => { const d = Math.round(ms / DAY); return `${d} days`; };

/** What was counted, in lines that go along with a question: a language model can't add up four hundred times of day. */
export function rhythmText(r: Rhythm): string {
  const n = r.said.length, last = r.left[r.left.length - 1];
  return [
    `${n} messages from ${sayDay(r.said[0].at, true)} to ${sayDay(r.said[n - 1].at, true)}, in ${r.talks} conversations.`,
    ...r.people.slice(0, 12).map((p) => `${p.who}: ${p.said} messages of ${p.words} words on average, started ${p.starts} of the ${r.talks} conversations${p.wait === null ? '' : `, usually answers in ${sayWait(p.wait)}`}${p.sorry ? `, said sorry ${p.sorry === 1 ? 'once' : `${p.sorry} times`}` : ''}${p.left ? `, asked ${p.left === 1 ? 'one question' : `${p.left} questions`} nobody answered within six hours` : ''}.`),
    ...(r.quiet ? [`The longest silence was ${sayQuiet(r.quiet.to - r.quiet.from)}, from ${sayDay(r.quiet.from)} to ${sayDay(r.quiet.to)}. ${r.quiet.broke} wrote first after it.`] : []),
    ...(last ? [`The last question left: ${last.who}, ${sayDay(last.at)}: "${last.text.slice(0, 160)}"`] : []),
  ].join('\n');
}
export const COUNTED = '\n\nThe chat itself, its latest part when it is long:\n\n';

/** The end of a chat that fits, from the start of a message. */
export function latest(text: string, bytes: number): string {
  const size = (t: string) => new TextEncoder().encode(JSON.stringify(t)).length;
  if (size(text) <= bytes) return text;
  const lines = text.split('\n'); let from = lines.length, used = 2;
  while (from > 0 && used + size(lines[from - 1]) <= bytes) used += size(lines[--from]);
  // A line that is the middle of a message says nothing about who wrote it.
  const first = lines.slice(from).findIndex((l) => WAYS.some((w) => w(l)?.who));
  return lines.slice(from + Math.max(0, first)).join('\n');
}

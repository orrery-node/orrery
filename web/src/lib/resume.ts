// What somebody who hires works out from the dates of a résumé before reading a line of it: where nothing is listed,
// which jobs ended within a year, and whether the years it speaks of are in it. Rules, run on the computer of whoever has
// the résumé. There is no model in it and nothing is sent. It goes by dates written the usual ways in English, so it can
// miss one, and it knows nothing about why a gap is there.

import { apart, firmOf, JOB, jobIn, jobText, type Job } from './jobad.ts';

/** One line with two dates. Months are counted from the year 0; a year alone is taken as all of it, which makes a gap shorter and never longer. */
export type Stay = { what: string; from: number; to: number; /** Still going on. */ now?: true; /** Only years are written. */ years?: true; school?: true };
export type Gap = { from: number; to: number; months: number; /** What ended before it, and what came after: nothing when it is still open. */ after: string; before?: string; /** Counted from years alone, so it can be longer. */ least?: true };
export type Resume = {
  /** The newest first. */ stays: Stay[];
  /** The longest first, none under three months. */ gaps: Gap[];
  /** Jobs that ended in under a year, schools and the one still going on left out. */ short: Stay[];
  /** Months of work its dates add up to, and the years it says, when that is over a year more. */ worked: number; says?: { years: number; words: string };
  /** The month it was held against. */ today: number;
  /** All of it but the people under References. */ body: string; /** That part was in it. */ others?: true;
  /** The job it was put beside (lib/jobad). */ job?: Job;
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)', YEAR = '(?:19[5-9]\\d|20\\d\\d)';
const POINT = `${MONTH}\\.?,? ?['\u2019]?(?:${YEAR}|\\d\\d)|(?:0?[1-9]|1[0-2]) ?[/.] ?${YEAR}|${YEAR}-(?:0[1-9]|1[0-2])|${YEAR}`;
const OPEN = 'present|now|today|current(?:ly)?|ongoing|date';
const TWO = new RegExp(`(?<![\\w/.$-])(${POINT})\\s*(?:[-\u2010-\u2015\u2212]|to|until|till|through|thru)\\s*(${POINT}|${OPEN})(?![\\w/])`, 'i');
const SINCE = new RegExp(`\\bsince (${POINT})(?![\\w/])`, 'i');
const HEADING = /^(?:(?:professional|work|relevant|career|employment|other|further|volunteer|key|technical|core|personal)\s+)*(experience|employment|history|volunteering|education|qualifications|training|skills|competencies|summary|profile|objective|statement|certifications?|licen[cs]es|references|referees|projects|languages|awards|interests|publications|hobbies|achievements|contact)(?:\s*(?:and|&)\s*[a-z ]{3,24})?\s*:?$/i;
const headed = (l: string): string | undefined => HEADING.exec(l.trim())?.[1]!.toLowerCase();

/** A month as a number, the year alone as its first month. */
function monthOf(s: string): { at: number; year?: true } {
  const t = s.toLowerCase(), word = MONTHS.findIndex((m) => t.startsWith(m.slice(0, 3).toLowerCase())), n = t.match(/\d+/g)!.map(Number);
  if (word >= 0) return { at: (n[0]! < 100 ? (n[0]! < 60 ? 2000 : 1900) + n[0]! : n[0]!) * 12 + word };
  if (n.length === 1) return { at: n[0]! * 12, year: true };
  return n[0]! > 12 ? { at: n[0]! * 12 + n[1]! - 1 } : { at: n[1]! * 12 + n[0]! - 1 };
}
export const sayMonth = (at: number): string => `${MONTHS[((at % 12) + 12) % 12]} ${Math.floor(at / 12)}`;
/** Under two years in months, as people say it. */
export function sayLong(months: number): string {
  const y = Math.floor(months / 12), m = months % 12, of = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  return months < 24 ? of(months, 'month') : m ? `${of(y, 'year')} and ${of(m, 'month')}` : of(y, 'year');
}
/** How long somebody was there, the first month and the last one counted as half each. */
export const lasted = (s: Stay): string => (s.years ? (s.to - s.from < 12 ? 'within a year' : `about ${sayLong((Math.floor(s.to / 12) - Math.floor(s.from / 12)) * 12)}`) : s.to === s.from ? 'under a month' : sayLong(s.to - s.from));

const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const CLAIM = new RegExp(`\\b(?:(\\d{1,2})|(${WORDS.join('|')}))(?:\\s*\\+|\\s+plus)?[\\s-]+years?\\b(?!\\s+(?:old|ago|in a row))`, 'i');

/** What is known of a résumé by its dates, or null when this is none: that takes a part about work and two lines with two dates. */
export function resumeIn(all: string, now = new Date()): Resume | null {
  const { own: text, job } = apart(all);
  if (text.length > 40_000) return null;
  const lines = text.split(/\r?\n/), today = now.getUTCFullYear() * 12 + now.getUTCMonth(), heads = lines.map(headed);
  const parts = new Set(heads.filter(Boolean)), work = heads.findIndex((h) => h === 'experience' || h === 'employment' || h === 'history');
  if (work < 0 || parts.size < 2) return null;
  const stays: Stay[] = [];
  let part = '';
  for (const [i, line] of lines.entries()) {
    if (heads[i]) { part = heads[i]!; continue; }
    const two = TWO.exec(line), one = two ? null : SINCE.exec(line);
    if ((!two && !one) || part === 'references' || part === 'referees' || part === 'summary' || part === 'profile') continue;
    const a = monthOf((two ?? one)![1]!), open = !two || new RegExp(`^(?:${OPEN})$`, 'i').test(two[2]!), b = open ? { at: today } : monthOf(two![2]!);
    const to = b.year ? Math.min(b.at + 11, Math.max(today, a.at)) : b.at;
    // Dates that run backwards, or start in a year still to come, are no stay.
    if (to < a.at || a.at > today) continue;
    stays.push({ what: nameOf(lines, i, (two ?? one)![0]), from: a.at, to, ...(open ? { now: true as const } : {}), ...(a.year || b.year ? { years: true as const } : {}), ...(part === 'education' || part === 'training' || part === 'qualifications' ? { school: true as const } : {}) });
  }
  if (stays.filter((s) => !s.school).length < 2) return null;
  stays.sort((x, y) => y.to - x.to || y.from - x.from);

  const gaps: Gap[] = [], inOrder = [...stays].sort((x, y) => x.from - y.from);
  let last = inOrder[0]!;
  const hole = (next?: Stay) => {
    const from = last.to + 1, to = next ? next.from - 1 : today - 1, months = to - from + 1;
    if (months >= 3) gaps.push({ from, to, months, after: last.what, ...(next ? { before: next.what } : {}), ...(last.years || next?.years ? { least: true as const } : {}) });
  };
  for (const s of inOrder.slice(1)) { if (s.from > last.to) hole(s); if (s.to > last.to) last = s; }
  if (last.to < today) hole();
  gaps.sort((x, y) => y.months - x.months);

  // Two jobs at a time are counted once.
  let worked = 0, until = -1;
  for (const s of inOrder.filter((x) => !x.school)) { worked += Math.max(0, s.to - Math.max(s.from, until)); until = Math.max(until, s.to); }
  const top = lines.slice(0, work).join(' '), c = CLAIM.exec(top), years = c ? (c[1] ? Number(c[1]) : WORDS.indexOf(c[2]!.toLowerCase()) + 1) : 0;
  const says = c && years * 12 > worked + 12 ? { years, words: c[0].replace(/\s+/g, ' ') } : undefined;

  // Who would speak for them never said that their name may go anywhere.
  const r = heads.findIndex((h) => h === 'references' || h === 'referees'), end = r < 0 ? -1 : heads.findIndex((h, i) => i > r && h), others = r >= 0 && /\d{3}|@/.test(lines.slice(r, end < 0 ? undefined : end).join(' '));
  const body = others ? [...lines.slice(0, r), ...(end < 0 ? [] : lines.slice(end))].join('\n').trim() : text, held = job === undefined ? null : jobIn(job, body, firmOf(job));
  return { stays, gaps, short: stays.filter((s) => !s.school && !s.now && !s.years && s.to - s.from < 12), worked, ...(says ? { says } : {}), today, body: held ? body + JOB + job : body, ...(others ? { others: true as const } : {}), ...(held ? { job: held } : {}) };
}

const TITLE = /\b(?:manager|director|assistant|associate|engineer|developer|designer|analyst|accountant|nurse|teacher|tutor|cook|chef|baker|server|waiter|waitress|host(?:ess)?|bartender|barista|driver|clerk|cashier|supervisor|lead|leader|head|chief|officer|president|owner|founder|partner|consultant|coordinator|specialist|technician|mechanic|operator|representative|agent|advisor|adviser|administrator|secretary|receptionist|intern|trainee|apprentice|volunteer|editor|writer|producer|photographer|researcher|scientist|professor|lecturer|librarian|lawyer|attorney|paralegal|pharmacist|therapist|physician|doctor|architect|electrician|plumber|carpenter|welder|foreman|buyer|planner|recruiter|worker|labou?rer|guard|janitor|cleaner|housekeeper|caregiver|nanny|ceo|cto|cfo|coo|vp)s?\b/i;
/** Who somebody worked for, by where a résumé says it: beside the job, on the line with the dates. A place with no Inc. after its
 * name is found by nothing else. */
export function employersIn(r: Resume): string[] {
  const out = new Set<string>();
  for (const s of r.stays) {
    if (s.school) continue;
    const parts = s.what.split(/\s*[,|@\u2013\u2014]\s*|\s+(?:at|-)\s+/).map((p) => p.trim()).filter(Boolean);
    const firm = parts.length > 1 && parts.some((p) => TITLE.test(p)) ? parts.find((p) => !TITLE.test(p) && /^[\p{Lu}\d]/u.test(p) && /\p{L}{3}/u.test(p) && p.length <= 60) : undefined;
    if (firm) out.add(firm);
  }
  return [...out];
}

/** What a stay is called: its own line without the dates, or the nearest one where the dates stand alone. */
function nameOf(lines: string[], i: number, dates: string): string {
  const bare = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,;:|.)\u2022\u00b7\u2013\u2014-]+|[\s,;:|(\u2022\u00b7\u2013\u2014-]+$/g, '').trim();
  // What stands before the dates is the name of it, and what comes after them only where nothing does.
  const at = lines[i]!.indexOf(dates), before = bare(lines[i]!.slice(0, at)), own = /\p{L}{3}/u.test(before) ? before : bare(lines[i]!.slice(at + dates.length));
  if (/\p{L}{3}/u.test(own)) return own.length > 90 ? `${own.slice(0, own.lastIndexOf(' ', 88))}\u2026` : own;
  for (const n of [i - 1, i + 1]) {
    const l = lines[n]?.trim() ?? '';
    if (/\p{L}{3}/u.test(l) && !headed(l) && !TWO.test(l) && l.length <= 90) return bare(l);
  }
  return 'A line with dates';
}

export const sayGap = (g: Gap): string => `${g.least ? 'at least ' : ''}${sayLong(g.months)}`;

/** What was worked out, in the words that go on top of it. A model is poor at counting months, so it is handed them. */
export function resumeText(r: Resume): string {
  const out = [`Worked out from its dates by the computer of the person it is about, with no AI. Today is ${sayMonth(r.today)}.`];
  for (const g of r.gaps) out.push(`- Nothing is listed for ${sayGap(g)}, ${sayMonth(g.from)} to ${g.before ? sayMonth(g.to) : 'today'}, after ${g.after}${g.before ? ` and before ${g.before}` : ''}.`);
  if (!r.gaps.length) out.push('- No gap of three months or more.');
  for (const s of r.short) out.push(`- ${s.what} ended after ${lasted(s)}.`);
  if (r.says) out.push(`- It says \u201c${r.says.words}\u201d. The jobs in it add up to ${sayLong(r.worked)}.`);
  if (r.job) out.push(jobText(r.job, sayLong(r.worked)));
  return out.join('\n');
}
/** Between what was worked out and the words themselves. */
export const ITSELF = '\n\nWhat it says:\n';

// A file that goes along with a question (text, a PDF, a Word file, an email), or a long piece of text somebody pasted. It is read
// here, in the visitor's own browser, and leaves it only inside the seal, to the computer that answers. This site is never
// handed it.
import { chargesIn, chargesText, onlySums, type Bill } from './charges.ts';
import { asText, clausesIn, NOW, type Clause } from './clauses.ts';
import { closest } from './closest.ts';
import { textIn } from './plain.ts';
import { apart, firmOf, withJob } from './jobad.ts';
import { labsIn, labsText, type Labs } from './labs.ts';
import { BILL_ABOUT, BILL_QUESTIONS, CHAT_QUESTIONS, FILE_QUESTIONS, JOB_QUESTIONS, LAB_QUESTIONS, MAIL_QUESTIONS, PAGE_QUESTIONS, PAST_QUESTIONS, QUESTIONS, RESUME_QUESTIONS, RESUME_WHOLE, RHYTHM_QUESTIONS, SECRET_QUESTIONS, STATEMENT_ABOUT, STATEMENT_QUESTIONS, TALK_QUESTIONS, VERSION_QUESTIONS } from './questions.ts';
import { endOf, isPast } from './past.ts';
import { employersIn, ITSELF, resumeIn, resumeText, type Resume } from './resume.ts';
import { COUNTED, latest, rhythmIn, rhythmText, type Rhythm } from './rhythm.ts';
import { isKeyed, isRing, keyedParts, keysIn, masked, taken, type KeyIn } from './keysin.ts';
import { LINES, statementIn, statementText, type Statement } from './statement.ts';
import { standIns, staying, veil, type Hidden } from './veil.ts';
import type { Compared } from './versions.ts';

export { lengthOf } from './closest.ts';

export type Attached = { name: string; text: string; /** The computer that read its words off a photo, and so has seen them all. */ photo?: string; /** The page somebody was reading, and not a file. */ page?: true; /** Messages between people, saved or copied out of a messenger. */ chat?: true; /** What the times of a chat say (lib/rhythm), as it leaves. */ rhythm?: string; /** One of several files that become a table: read as it is, whatever kind of paper it is. */ row?: true; /** To be written in another language, by its name in English (lib/translate). */ into?: string; /** Parts of several files, each under its number, that were picked for one question (lib/folder). */ folder?: true; /** So many files of a bank, put together as one statement (lib/months). */ of?: number; /** Payments from one of its accounts to another, which are left out. */ between?: number; /** An email, and what this browser found out about it. */ mail?: string[]; /** A contract that was sent a second time: what was changed stands on top of the text. */ twice?: true; /** Both versions, and what is different, for whoever has them. This stays here. */ pair?: { was: Attached; now: Attached; found: Compared }; /** The names and numbers in it that were found, each with what goes in its place. */ hidden?: Hidden[]; /** What goes out by itself, found in a bank statement, as it leaves with the file. */ list?: string; /** The same for each question the page offers about it, only what that one is about. */ lists?: string[]; /** The tests and numbers of a lab report, which are all that leaves of one. */ labs?: string; /** The charges on a medical bill, which are all that leaves of one. */ bill?: string; /** For each question the page offers about it, what was found for that one. */ bills?: string[]; /** What the dates of a résumé say, as it leaves with the words. */ resume?: string };
/** Who read these off photos, for what is made out of them. */
export const readBy = (fs: readonly Attached[]): Pick<Attached, 'photo'> => { const by = [...new Set(fs.flatMap((f) => (f.photo ? [f.photo] : [])))]; return by.length ? { photo: by.join(' and ') } : {}; };

/** How much of a file goes along with a question, in bytes as they are sealed: what the larger box holds beside the
 * question and a few turns before it. Of a longer file, the parts closest to the question go. */
export const FILE_BYTES = 13_000;
/** A paste longer than this is taken for a file: the question field holds no more. */
export const PASTE_CHARS = 400;
export const PASTED = 'Pasted text';
/** How the text begins that has all the talks kept in this browser in it (lib/alltalks). It is known by this, saved and opened again too. */
export const ALL = 'Talks I had with a private AI and kept, the newest first.';
export const isAll = (file: Pick<Attached, 'text'> | null | undefined): boolean => !!file?.text.startsWith(ALL);
/** Talks with an AI, whichever: gone through as what they are, whatever papers were spoken of in them. */
const isTalked = (file: Pick<Attached, 'text'>): boolean => isAll(file) || isPast(file) || isKeyed(file);

const MOST_FILE = 40_000_000, MOST_TEXT = 1_000_000, OTHER = 'isn\u2019t a kind of file that can be read here';
const head = (b: Uint8Array) => String.fromCharCode(...b.subarray(0, 1024));
/** The words in a file, whichever kind it is. What reads a PDF, a Word file or an email is loaded when the first one comes. */
export async function wordsIn(bytes: Uint8Array): Promise<{ text: string; mail?: string[] }> {
  if (bytes.length > MOST_FILE) throw new Error(`is larger than ${MOST_FILE / 1_000_000} MB, more than can be read here`);
  const first = head(bytes);
  if (first.includes('%PDF-')) return { text: await (await import('./papers.ts')).pdfText(bytes) };
  if (first.startsWith('PK\x03\x04')) return { text: await (await import('./papers.ts')).wordText(bytes) };
  // An email starts with its headings, and is known for one by the rest of them.
  if (/^(?:\xef\xbb\xbf)?\s*(?:>?From [^\n]*\n)?[A-Za-z][\w-]{1,60}:[ \t\r\n]/.test(first)) {
    const mail = (await import('./mail.ts')).mailIn(bytes);
    if (mail) return { text: mail.text, mail: mail.found };
  }
  const text = textIn(bytes);
  if (text === null) throw new Error(OTHER);
  return { text: text.trim() };
}

/** A file ready to go with a question. Throws what the visitor should read when it can't. */
export async function attach(name: string, bytes: Uint8Array): Promise<Attached> {
  const { text, mail } = await wordsIn(bytes).catch((e: Error) => { throw new Error(`${name} ${e.message}. Paste the words you\u2019re asking about instead.`); });
  return { ...attachWords(name, text), ...(mail ? { mail } : {}) };
}
/** Words that are words already: a long paste, or the page somebody was reading. */
export function attachWords(name: string, words: string): Attached {
  const text = words.trim();
  if (!text) throw new Error(`${name} is empty.`);
  if (text.length > MOST_TEXT) throw new Error(`${name} holds more than a million letters, too many to look through here. Paste the part you\u2019re asking about instead.`);
  return { name, text };
}

const left = new WeakMap<Attached, Attached>();
/** The file as it leaves this computer: stand-ins where names and numbers were, and no list of what they stand for. */
export function leaving(file: Attached): Attached {
  const has = left.get(file), bare = file.hidden ? keysOut(file) : file;
  if (has) return has;
  if (bare !== file) return leaving(bare);
  const { hidden, pair, photo, ...plain } = file, l = labsOf(file), b = l ? null : billOf(file), s = l || b ? null : statementOf(file), r = l || b || s ? null : resumeOf(file), h = rhythmOf(file), of = (t: string) => veil(t, staying(hidden));
  const out: Attached = b ? { ...plain, text: of(chargesText(b)), bill: of(chargesText(b)), bills: BILL_ABOUT.map((x) => of(chargesText(b, x))) } : l ? { ...plain, text: of(labsText(l)), labs: of(labsText(l)) } : r ? { ...plain, text: of(r.body), resume: of(resumeText(r)) } : h ? { ...plain, text: of(file.text), rhythm: of(rhythmText(h)) } : { ...plain, text: of(file.text), ...(s ? { list: of(statementText(s)), lists: STATEMENT_ABOUT.map((x) => of(statementText(s, x))) } : {}) };
  left.set(file, out);
  return out;
}

/** Where the newer version starts, under what was changed in it. */
const underChanges = (file: Attached): number => (file.twice ? file.text.indexOf(NOW) + NOW.length : 0);

const seen = new WeakMap<Attached, Clause[]>();
/** The lines of a contract people tend to read too late (lib/clauses). None for a chat, an email or anything else. */
export function clausesOf(file: Attached): Clause[] {
  const has = seen.get(file) ?? (file.chat || file.mail || file.row || file.folder || isTalked(file) ? [] : clausesIn(file.text.slice(underChanges(file))));
  seen.set(file, has);
  return has;
}

const looked = new WeakMap<Attached, Statement | null>();
/** What goes out by itself, when the file is a bank or card statement (lib/statement). */
export function statementOf(file: Attached): Statement | null {
  const has = looked.get(file), s = has === undefined ? (file.chat || file.mail || file.page || file.twice || file.row || file.folder || isTalked(file) ? null : statementIn(file.text)) : has;
  looked.set(file, s);
  return s;
}
const read = new WeakMap<Attached, Labs | null>();
/** The results in a lab report, a page of a clinic's own site included (lib/labs). */
export function labsOf(file: Attached): Labs | null {
  const has = read.get(file), l = has === undefined ? (file.chat || file.mail || file.twice || file.labs || file.row || file.folder || isTalked(file) ? null : labsIn(file.text)) : has;
  read.set(file, l);
  return l;
}
const billed = new WeakMap<Attached, Bill | null>();
/** The charges on an itemized medical bill, a page of a hospital's own site included (lib/charges). */
export function billOf(file: Attached): Bill | null {
  const has = billed.get(file), b = has === undefined ? (file.chat || file.mail || file.twice || file.bill || file.labs || file.list || file.row || file.folder || isTalked(file) ? null : chargesIn(file.text)) : has;
  billed.set(file, b);
  return b;
}
const dated = new WeakMap<Attached, Resume | null>();
/** What somebody who hires works out from the dates of a résumé (lib/resume). */
export function resumeOf(file: Attached): Resume | null {
  const has = dated.get(file), r = has === undefined ? (file.chat || file.mail || file.page || file.twice || file.row || file.into || file.folder || file.resume || file.list || file.labs || file.bill || isTalked(file) || labsOf(file) || billOf(file) || statementOf(file) ? null : resumeIn(file.text)) : has;
  dated.set(file, r);
  return r;
}
const beats = new WeakMap<Attached, Rhythm | null>();
/** Who writes first in a chat, who waits and when it went quiet, where its lines say what day they are from (lib/rhythm). */
export function rhythmOf(file: Attached): Rhythm | null {
  const has = beats.get(file), h = has === undefined ? (!file.chat || file.rhythm || file.row || file.folder || file.into || isTalked(file) ? null : rhythmIn(file.text)) : has;
  beats.set(file, h);
  return h;
}
const ringed = new WeakMap<Attached, KeyIn[] | null>();
/** The keys in a config, a log or a piece of code, and what each of them opens (lib/keysin). */
export function keysOf(file: Attached): KeyIn[] | null {
  const has = ringed.get(file), k = has === undefined ? (file.chat || file.mail || file.page || file.twice || file.row || file.into || file.folder || file.photo || file.resume || file.list || file.labs || file.bill || isTalked(file) || labsOf(file) || billOf(file) || statementOf(file) || resumeOf(file) ? [] : keysIn(file.text)) : has;
  const ring = k && isRing(k) ? k : null;
  ringed.set(file, ring);
  return ring;
}
/** The same file with every key in it kept back, in the order they stand there, and the computers their passwords are for. Nobody
 * can choose to send a key that is known for one. */
export function keysToo<T extends Attached>(file: T): T {
  const ring = keysOf(file);
  if (!ring) return file;
  const words = ring.map((k) => k.word), had = file.hidden ?? [], done = new Set(had.flatMap((h) => (h.kind === 'key' && /^<.*>$/.test(h.show) ? h.words : [])));
  if (words.every((w) => done.has(w))) return file;
  const have = had.filter((h) => !h.words.some((w) => words.some((k) => w === k || w.includes(k) || k.includes(w))));
  const keys = [...ring].sort((a, b) => a.spots[0] - b.spots[0]).map((k) => ({ kind: 'key' as const, show: k.name ? `<${k.name}>` : `<${masked(k)}>`, words: [k.word], ...(k.sure ? { never: true as const } : {}) }));
  const hosts = [...new Set(ring.flatMap((k) => (k.host ? [k.host] : [])))].filter((h) => !have.some((x) => x.words.includes(h)));
  return { ...file, hidden: standIns([...keys, ...hosts.map((h) => ({ kind: 'ip' as const, show: h, words: [h] }))], file.text, have) };
}
const out = new WeakMap<Attached, Attached>();
/** The same file once a question takes it along: its keys are gone from it, and what each of them opens stands on top. A talk that is
 * saved has this one in it, so the keys are in no copy of it either. */
export function keysOut<T extends Attached>(file: T): T {
  const has = out.get(file) as T | undefined, ring = has ? null : keysOf(file);
  if (has || !ring) return has ?? file;
  const here = keysToo(file).hidden!, by = new Map(here.flatMap((h) => (h.kind === 'key' && (!h.go || h.never) ? h.words.map((w) => [w, h.as] as const) : [])));
  const bare = { ...file, text: taken(file.text, ring, (k) => by.get(k.word) ?? null), hidden: here.map((h) => (ring.some((k) => h.as === by.get(k.word)) ? { ...h, words: [h.as] } : h)) };
  out.set(file, bare);
  return bare;
}
/** A résumé with everybody in it kept back whom its own lines name as an employer, beside what was found in it already. */
export function employersToo<T extends Attached>(file: T): T {
  const r = resumeOf(file), firms = r ? [...employersIn(r), ...firmOf(apart(file.text).job ?? '')] : [];
  // "Brackwater Oyster Hall" reads like somebody's name until the line it stands on says what it is.
  const have = (file.hidden ?? []).filter((h) => h.kind !== 'name' || h.go || !firms.includes(h.show)), known = have.flatMap((h) => h.words.map((w) => w.toLowerCase()));
  const more = [...new Set(firms)].filter((e) => !known.some((w) => w === e.toLowerCase() || w.startsWith(`${e.toLowerCase()} `)));
  return more.length ? { ...file, hidden: standIns(more.map((e) => ({ kind: 'company' as const, show: e, words: [e] })), file.text, have) } : file;
}
/** The same résumé with a job beside it, or with none. Null where that is no posting, or this no résumé. */
export function beside<T extends Attached>(file: T, job: string | null): T | null {
  const now = { ...file, text: job === null ? apart(file.text).own : withJob(file.text, job) }, r = resumeOf(now);
  return r && (job === null || r.job) ? now : null;
}
/** A medical bill that says what it comes to and not what for. */
export const noCharges = (file: Attached): boolean => !file.chat && !file.mail && !file.twice && !file.bill && !isTalked(file) && onlySums(file.text);
/** What people ask about something like this. `mail`: the page is about emails, so whatever was added is one. */
export function questionsFor(file?: Attached | null, mail = false): readonly string[] {
  if (!file) return QUESTIONS;
  if (isAll(file)) return TALK_QUESTIONS;
  if (isPast(file)) return PAST_QUESTIONS;
  if (labsOf(file)) return LAB_QUESTIONS;
  if (billOf(file)) return BILL_QUESTIONS;
  const r = resumeOf(file);
  if (r) return r.job ? JOB_QUESTIONS : r.gaps.length ? RESUME_QUESTIONS : RESUME_WHOLE;
  return file.page ? PAGE_QUESTIONS : file.chat ? (rhythmOf(file) ? RHYTHM_QUESTIONS : CHAT_QUESTIONS) : file.mail || mail ? MAIL_QUESTIONS : file.twice ? VERSION_QUESTIONS : statementOf(file) ? STATEMENT_QUESTIONS : keysOf(file) || isKeyed(file) ? SECRET_QUESTIONS : FILE_QUESTIONS;
}

export const isLong = (file: Attached): boolean => new TextEncoder().encode(JSON.stringify(file.text)).length > FILE_BYTES;
/** What of a file goes along with this question. */
export function partFor(question: string, file: Attached): string {
  // Picked for this question already, out of all the files of a folder.
  if (file.folder) return file.text;
  // Of a lab report nothing else ever goes, whatever is asked: who it is about stands in the lines around the numbers.
  const labs = file.labs ?? (labsOf(file) && labsText(labsOf(file)!));
  if (labs) return labs;
  // Nor of a medical bill: its charges go, and with a question the page offers only what was found for that one.
  const b = file.bill ? null : billOf(file);
  if (file.bill || b) {
    const n = (BILL_QUESTIONS as readonly string[]).indexOf(question);
    return n < 0 ? file.bill ?? chargesText(b!) : file.bills?.[n] ?? chargesText(b!, BILL_ABOUT[n]);
  }
  const s = file.list ? null : statementOf(file), list = file.list ?? (s ? statementText(s) : '');
  // What was found in a statement goes with every question about it, and what was found on one thing is all that goes with
  // a question about that.
  if (list) {
    const n = (STATEMENT_QUESTIONS as readonly string[]).indexOf(question);
    if (n >= 0) return file.lists?.[n] ?? statementText(s!, STATEMENT_ABOUT[n]);
    const top = list + LINES, left = FILE_BYTES - new TextEncoder().encode(JSON.stringify(top)).length;
    return top + (new TextEncoder().encode(JSON.stringify(file.text)).length <= left ? file.text : closest(file.text, question, left));
  }
  // What the dates of a résumé say goes with every question about it, and the people under References with none.
  const r = file.resume ? null : resumeOf(file);
  if (file.resume || r) {
    const top = (file.resume ?? resumeText(r!)) + ITSELF, body = r ? r.body : file.text, left = FILE_BYTES - new TextEncoder().encode(JSON.stringify(top)).length;
    return top + (new TextEncoder().encode(JSON.stringify(body)).length <= left ? body : closest(body, question, left));
  }
  // What the times of a chat say goes with every question about it. Of a long one the end goes, which is what people mean by
  // it, and for a question of their own half of that is what comes closest to it in everything before.
  const h = file.rhythm ? null : rhythmOf(file);
  if (file.rhythm || h) {
    const size = (t: string) => new TextEncoder().encode(JSON.stringify(t)).length, top = (file.rhythm ?? rhythmText(h!)) + COUNTED, left = FILE_BYTES - size(top);
    if (size(file.text) <= left) return top + file.text;
    if ((RHYTHM_QUESTIONS as readonly string[]).includes(question)) return top + latest(file.text, left);
    const end = latest(file.text, Math.floor(left / 2));
    return top + closest(file.text.slice(0, file.text.length - end.length), question, left - size(end)) + '\n' + end;
  }
  // Which keys were in it, and what each opens, goes with every question about it. The keys themselves are not in there.
  if (!isLong(file)) return file.text;
  if (isKeyed(file)) {
    const { top, body } = keyedParts(file.text);
    return top + closest(body, question, FILE_BYTES - new TextEncoder().encode(JSON.stringify(top)).length);
  }
  // Of a long talk with another AI the end goes, and for a question of somebody's own half of that is what comes closest to it.
  if (isPast(file)) {
    const size = (t: string) => new TextEncoder().encode(JSON.stringify(t)).length, at = file.text.indexOf('\n\n') + 2, top = file.text.slice(0, at), body = file.text.slice(at), left = FILE_BYTES - size(top);
    if ((PAST_QUESTIONS as readonly string[]).includes(question)) return top + endOf(body, left);
    const end = endOf(body, Math.floor(left / 2));
    return `${top}${closest(body.slice(0, body.length - end.length), question, left - size(end))}\n\n${end}`;
  }
  // Who an email is from and what was found out about it go with every question about it.
  const top = file.mail ? file.text.indexOf('\n\n', file.text.indexOf('\n\nFound out on ') + 2) : -1, own = file.twice ? underChanges(file) : Math.max(0, Math.min(top, 4_000));
  // What was changed in a contract goes with every question too, and so do the lines of it that cost people most, wherever in it they stand.
  const head = file.text.slice(0, own) + asText(clausesOf(file));
  return head + closest(file.text.slice(own), question, FILE_BYTES - new TextEncoder().encode(JSON.stringify(head)).length);
}
/** What the computer that answers reads: the question, then the file. What a file or a page is called stays here: people
 * name files after people, and a mail site puts your own address in the title. A long file is looked through for `about`, which says more than a short question like
 * "And when?". */
export const withFile = (question: string, file?: Attached | null, about = question): string => (file ? `${question}\n\n${isAll(file) ? 'My earlier talks with a private AI' : isPast(file) ? 'The talk I am asking about' : file.page && !file.labs && !labsOf(file) && !file.bill && !billOf(file) ? 'The page I am reading' : file.chat ? 'The chat I am asking about' : file.mail ? 'The email I am asking about' : file.twice ? 'The contract I am reading, and what was changed in it' : file.labs || labsOf(file) ? 'My lab results' : file.bill || billOf(file) ? 'My medical bill' : file.list || statementOf(file) ? 'My bank or card statement' : file.resume || resumeOf(file) ? 'My résumé' : file.folder ? 'Parts of my files' : file.name === PASTED ? PASTED : 'The file I am reading'}:\n${partFor(about, file)}` : question);
/** What of a file the computer that answers read with this question, word for word. */
export const wentWith = (file: Attached, question: string): string => partFor(veil(question, staying(file.hidden)), leaving(file));
/** How many lines of a statement that computer read with this question. */
export const linesGone = (file: Attached, question: string): string => {
  const n = (wentWith(file, question).split(LINES)[1] ?? '').split('\n').filter((l) => /\d/.test(l)).length;
  return n ? String(n) : 'none';
};

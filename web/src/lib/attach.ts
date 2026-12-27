// A file that goes along with a question (text, a PDF, a Word file, an email), or a long piece of text somebody pasted. It is read
// here, in the visitor's own browser, and leaves it only inside the seal, to the computer that answers. This site is never
// handed it.
import { asText, clausesIn, NOW, type Clause } from './clauses.ts';
import { closest } from './closest.ts';
import { STATEMENT_QUESTIONS } from './questions.ts';
import { LINES, statementIn, statementText, type Statement } from './statement.ts';
import { staying, veil, type Hidden } from './veil.ts';
import type { Compared } from './versions.ts';

export { lengthOf } from './closest.ts';

export type Attached = { name: string; text: string; /** The page somebody was reading, and not a file. */ page?: true; /** Messages between people, saved or copied out of a messenger. */ chat?: true; /** An email, and what this browser found out about it. */ mail?: string[]; /** A contract that was sent a second time: what was changed stands on top of the text. */ twice?: true; /** Both versions, and what is different, for whoever has them. This stays here. */ pair?: { was: Attached; now: Attached; found: Compared }; /** The names and numbers in it that were found, each with what goes in its place. */ hidden?: Hidden[]; /** What goes out by itself, found in a bank statement, as it leaves with the file. */ list?: string };

/** How much of a file goes along with a question, in bytes as they are sealed: what the larger box holds beside the
 * question and a few turns before it. Of a longer file, the parts closest to the question go. */
export const FILE_BYTES = 13_000;
/** A paste longer than this is taken for a file: the question field holds no more. */
export const PASTE_CHARS = 400;
export const PASTED = 'Pasted text';

const MOST_FILE = 40_000_000, MOST_TEXT = 1_000_000, OTHER = 'isn\u2019t a kind of file that can be read here';
const head = (b: Uint8Array) => String.fromCharCode(...b.subarray(0, 1024));
/** The bytes as text, or null when they are not. Notepad still writes UTF-16 with a mark in front. */
function read(b: Uint8Array): string | null {
  try {
    const utf16 = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : null;
    const text = new TextDecoder(utf16 ?? 'utf-8', { fatal: true }).decode(b);
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}

/** The words in a file, whichever kind it is. What reads a PDF, a Word file or an email is loaded when the first one comes. */
async function wordsIn(bytes: Uint8Array): Promise<{ text: string; mail?: string[] }> {
  if (bytes.length > MOST_FILE) throw new Error(`is larger than ${MOST_FILE / 1_000_000} MB, more than can be read here`);
  const first = head(bytes);
  if (first.includes('%PDF-')) return { text: await (await import('./papers.ts')).pdfText(bytes) };
  if (first.startsWith('PK\x03\x04')) return { text: await (await import('./papers.ts')).wordText(bytes) };
  // An email starts with its headings, and is known for one by the rest of them.
  if (/^(?:\xef\xbb\xbf)?\s*(?:>?From [^\n]*\n)?[A-Za-z][\w-]{1,60}:[ \t\r\n]/.test(first)) {
    const mail = (await import('./mail.ts')).mailIn(bytes);
    if (mail) return { text: mail.text, mail: mail.found };
  }
  const text = read(bytes);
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
  const has = left.get(file);
  if (has) return has;
  const { hidden, pair, ...plain } = file, s = statementOf(file), out: Attached = { ...plain, text: veil(file.text, staying(hidden)), ...(s ? { list: veil(statementText(s), staying(hidden)) } : {}) };
  left.set(file, out);
  return out;
}

/** Where the newer version starts, under what was changed in it. */
const underChanges = (file: Attached): number => (file.twice ? file.text.indexOf(NOW) + NOW.length : 0);

const seen = new WeakMap<Attached, Clause[]>();
/** The lines of a contract people tend to read too late (lib/clauses). None for a chat, an email or anything else. */
export function clausesOf(file: Attached): Clause[] {
  const has = seen.get(file) ?? (file.chat || file.mail ? [] : clausesIn(file.text.slice(underChanges(file))));
  seen.set(file, has);
  return has;
}

const looked = new WeakMap<Attached, Statement | null>();
/** What goes out by itself, when the file is a bank or card statement (lib/statement). */
export function statementOf(file: Attached): Statement | null {
  const has = looked.get(file), s = has === undefined ? (file.chat || file.mail || file.page || file.twice ? null : statementIn(file.text)) : has;
  looked.set(file, s);
  return s;
}
/** A question that is answered from what was found in a statement: none of its lines goes along. */
export const listOnly = (question: string, file: Attached): boolean => (STATEMENT_QUESTIONS as readonly string[]).includes(question) && !!(file.list || statementOf(file));

export const isLong = (file: Attached): boolean => new TextEncoder().encode(JSON.stringify(file.text)).length > FILE_BYTES;
/** What of a file goes along with this question. */
export function partFor(question: string, file: Attached): string {
  const s = file.list ? null : statementOf(file), list = file.list ?? (s ? statementText(s) : '');
  // What was found in a statement goes with every question about it, and is all that goes with one it answers.
  if (list) {
    const top = list + LINES, left = FILE_BYTES - new TextEncoder().encode(JSON.stringify(top)).length;
    return listOnly(question, file) ? list : top + (new TextEncoder().encode(JSON.stringify(file.text)).length <= left ? file.text : closest(file.text, question, left));
  }
  if (!isLong(file)) return file.text;
  // Who an email is from and what was found out about it go with every question about it.
  const top = file.mail ? file.text.indexOf('\n\n', file.text.indexOf('\n\nFound out on ') + 2) : -1, own = file.twice ? underChanges(file) : Math.max(0, Math.min(top, 4_000));
  // What was changed in a contract goes with every question too, and so do the lines of it that cost people most, wherever in it they stand.
  const head = file.text.slice(0, own) + asText(clausesOf(file));
  return head + closest(file.text.slice(own), question, FILE_BYTES - new TextEncoder().encode(JSON.stringify(head)).length);
}
/** What the computer that answers reads: the question, then the file. What a file or a page is called stays here: people
 * name files after people, and a mail site puts your own address in the title. A long file is looked through for `about`, which says more than a short question like
 * "And when?". */
export const withFile = (question: string, file?: Attached | null, about = question): string => (file ? `${question}\n\n${file.page ? 'The page I am reading' : file.chat ? 'The chat I am asking about' : file.mail ? 'The email I am asking about' : file.twice ? 'The contract I am reading, and what was changed in it' : file.list || statementOf(file) ? 'My bank or card statement' : file.name === PASTED ? PASTED : 'The file I am reading'}:\n${partFor(about, file)}` : question);
/** What of a file the computer that answers read with this question, word for word. */
export const wentWith = (file: Attached, question: string): string => partFor(veil(question, staying(file.hidden)), leaving(file));
/** How many lines of a statement that computer read with this question. */
export const linesGone = (file: Attached, question: string): string => {
  const n = (wentWith(file, question).split(LINES)[1] ?? '').split('\n').filter((l) => /\d/.test(l)).length;
  return n ? String(n) : 'none';
};

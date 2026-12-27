// A file that goes along with a question (text, a PDF, a Word file), or a long piece of text somebody pasted. It is read
// here, in the visitor's own browser, and leaves it only inside the seal, to the computer that answers. This site is never
// handed it.
import { closest } from './closest.ts';
import { staying, veil, type Hidden } from './veil.ts';

export { lengthOf } from './closest.ts';

export type Attached = { name: string; text: string; /** The page somebody was reading, and not a file. */ page?: true; /** Messages between people, saved or copied out of a messenger. */ chat?: true; /** The names and numbers in it that were found, each with what goes in its place. */ hidden?: Hidden[] };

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

/** The words in a file, whichever kind it is. What reads a PDF or a Word file is loaded when the first one comes. */
async function wordsIn(bytes: Uint8Array): Promise<string> {
  if (bytes.length > MOST_FILE) throw new Error(`is larger than ${MOST_FILE / 1_000_000} MB, more than can be read here`);
  const first = head(bytes);
  if (first.includes('%PDF-')) return (await import('./papers.ts')).pdfText(bytes);
  if (first.startsWith('PK\x03\x04')) return (await import('./papers.ts')).wordText(bytes);
  const text = read(bytes);
  if (text === null) throw new Error(OTHER);
  return text.trim();
}

/** A file ready to go with a question. Throws what the visitor should read when it can't. */
export async function attach(name: string, bytes: Uint8Array): Promise<Attached> {
  return attachWords(name, await wordsIn(bytes).catch((e: Error) => { throw new Error(`${name} ${e.message}. Paste the words you\u2019re asking about instead.`); }));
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
  const { hidden, ...plain } = file, out: Attached = { ...plain, text: veil(file.text, staying(hidden)) };
  left.set(file, out);
  return out;
}

export const isLong = (file: Attached): boolean => new TextEncoder().encode(JSON.stringify(file.text)).length > FILE_BYTES;
/** What of a file goes along with this question. */
export const partFor = (question: string, file: Attached): string => (isLong(file) ? closest(file.text, question, FILE_BYTES) : file.text);
/** What the computer that answers reads: the question, then the file. What a file or a page is called stays here: people
 * name files after people, and a mail site puts your own address in the title. A long file is looked through for `about`, which says more than a short question like
 * "And when?". */
export const withFile = (question: string, file?: Attached | null, about = question): string => (file ? `${question}\n\n${file.page ? 'The page I am reading' : file.chat ? 'The chat I am asking about' : file.name === PASTED ? PASTED : 'The file I am reading'}:\n${partFor(about, file)}` : question);
/** What of a file the computer that answers read with this question, word for word. */
export const wentWith = (file: Attached, question: string): string => partFor(veil(question, staying(file.hidden)), leaving(file));

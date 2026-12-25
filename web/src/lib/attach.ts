// A file that goes along with a question (text, a PDF, a Word file), or a long piece of text somebody pasted. It is read
// here, in the visitor's own browser, and leaves it only inside the seal, to the computer that answers. This site is never
// handed it.
import { closest } from './closest.ts';

export type Attached = { name: string; text: string };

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
  const text = await wordsIn(bytes).catch((e: Error) => { throw new Error(`${name} ${e.message}. Paste the words you\u2019re asking about instead.`); });
  if (!text) throw new Error(`${name} is empty.`);
  if (text.length > MOST_TEXT) throw new Error(`${name} holds more than a million letters, too many to look through here. Paste the part you\u2019re asking about instead.`);
  return { name, text };
}

export const isLong = (file: Attached): boolean => new TextEncoder().encode(JSON.stringify(file.text)).length > FILE_BYTES;
/** What of a file goes along with this question. */
export const partFor = (question: string, file: Attached): string => (isLong(file) ? closest(file.text, question, FILE_BYTES) : file.text);
/** What the computer that answers reads: the question, then the file under its name. A long file is looked through for
 * `about`, which says more than a short question like "And when?". */
export const withFile = (question: string, file?: Attached | null, about = question): string => (file ? `${question}\n\n${file.name}:\n${partFor(about, file)}` : question);

/** "1,633 words", or characters for writing that puts no spaces between words. With `part`, "2,012 of 8,204 words". */
export function lengthOf(text: string, part = text): string {
  const count = (s: string, chars: boolean) => (chars ? [...s].length : s.split(/\s+/).filter(Boolean).length), chars = count(text, true) > count(text, false) * 20;
  const n = count(text, chars), some = count(part, chars), said = (x: number) => x.toLocaleString('en-US');
  return `${some < n ? `${said(some)} of ` : ''}${said(n)} ${chars ? 'character' : 'word'}${n === 1 ? '' : 's'}`;
}

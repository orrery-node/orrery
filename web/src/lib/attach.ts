// A text file that goes along with a question, or a long piece of text somebody pasted. It is read here, in the visitor's
// own browser, and leaves it only inside the seal, to the computer that answers. This site is never handed it.
export type Attached = { name: string; text: string };

/** How much of a file fits beside the question and a few turns after it in the larger box, in bytes as they are sealed. */
export const FILE_BYTES = 13_000;
/** A paste longer than this is taken for a file: the question field holds no more. */
export const PASTE_CHARS = 400;
export const PASTED = 'Pasted text';

const starts = (b: Uint8Array, s: string) => [...s].every((c, i) => b[i] === c.charCodeAt(0));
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

/** A file ready to go with a question. Throws what the visitor should read when it can't. */
export function attach(name: string, bytes: Uint8Array): Attached {
  if (starts(bytes, '%PDF')) throw new Error(`${name} is a PDF, and only plain text can go along. Copy the words out of it and paste them here.`);
  const text = read(bytes)?.trim();
  if (text === undefined) throw new Error(`${name} isn\u2019t plain text. Copy the words out of it and paste them here.`);
  if (!text) throw new Error(`${name} is empty.`);
  const size = new TextEncoder().encode(JSON.stringify(text)).length;
  if (size > FILE_BYTES) throw new Error(`${name} is ${Math.ceil(size / 1000)} KB, and a question from this page carries ${FILE_BYTES / 1000} KB of text. Paste the part you\u2019re asking about.`);
  return { name, text };
}

/** What the computer that answers reads: the question, then the file under its name. */
export const withFile = (question: string, file?: Attached | null): string => (file ? `${question}\n\n${file.name}:\n${file.text}` : question);

/** "1,633 words", or characters for writing that puts no spaces between words. */
export function lengthOf(text: string): string {
  const words = text.split(/\s+/).filter(Boolean).length, chars = [...text].length;
  const [n, unit] = chars > words * 20 ? [chars, 'character'] : [words, 'word'];
  return `${n.toLocaleString('en-US')} ${unit}${n === 1 ? '' : 's'}`;
}

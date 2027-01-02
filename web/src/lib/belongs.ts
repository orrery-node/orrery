// Some files are not for a question: all the talks somebody ever had with another AI, or a browser's recording of a page.
// Each has a page of its own here that reads it in the browser. Dropped on a question box, such a file is known by its
// first letters, or by the names in its zip, and is handed on to that page without being picked a second time.
import { inZip } from './history.ts';

export type Place = { at: '/history' | '/heard'; says: string };

const LOOK = 64_000;
const TALKS: Place = { at: '/history', says: 'These are all your talks with an AI, too many for one question. orrerynode.com/history reads them in your browser, counts what you told it, and lets you go on with one.' };
const PAGE: Place = { at: '/heard', says: 'This is a recording of a page you had open. orrerynode.com/heard reads it in your browser and shows which addresses got what you typed.' };

/** The page a file belongs on, or null for one that can go along with a question. */
export async function belongs(file: Blob): Promise<Place | null> {
  const first = (await file.slice(0, LOOK).text()).replace(/^\ufeff/, '');
  if (first.startsWith('PK')) return (await inZip(file)).some((f) => /(?:^|\/)conversations?[^/]*\.json$/i.test(f.name)) ? TALKS : null;
  if (/^\s*\{\s*"log"\s*:\s*\{/.test(first)) return PAGE;
  return /^\s*\[\s*\{/.test(first) && /"(?:mapping|chat_messages)"\s*:/.test(first) ? TALKS : null;
}

let waiting: { at: string; file: File } | null = null;
/** Keeps a file in this tab until the page it belongs on has opened. It goes nowhere else. */
export function hand(at: string, file: File): void { waiting = { at, file }; }
/** The file handed to this page, once. One that was meant for another page is let go of. */
export function handed(at: string): File | null {
  const w = waiting;
  waiting = null;
  return w?.at === at ? w.file : null;
}

// A file as somebody picked or dropped it. Everything but a photo is read in this browser. A photo is shown first, to
// draw over what should stay here, and then a computer on the network writes down its words (lib/photo).
import { attach, attachWords, type Attached } from './attach.ts';
import { isPhoto, type Read } from './photo.ts';

/** Photos of one paper that are added together, page by page. */
export const MOST_PAGES = 4;

const bytesOf = async (f: File) => new Uint8Array(await f.arrayBuffer().catch(() => { throw new Error(`${f.name} could not be opened.`); }));
/** Shows a photo, the first of so many, and gives back what was read off it (components/PhotoSheet). One that is closed throws,
 * with the computers in `saw` that had got it by then. */
export type Show = (f: File, at?: number, of?: number) => Promise<Read>;

export async function openFile(f: File, show: Show): Promise<Attached> {
  const bytes = await bytesOf(f);
  if (!isPhoto(bytes)) return attach(f.name, bytes);
  const r = await show(f);
  return { ...attachWords(f.name, r.text), photo: r.saw.join(' and ') };
}

/** Several photos at once are the pages of one paper. Null when one of the files is something else. When it stops halfway,
 * the pages that were read are kept, and `note` says which are missing. */
export async function openPages(fs: readonly File[], show: Show, note: (said: string) => void = () => undefined): Promise<Attached | null> {
  const heads = await Promise.all(fs.map((f) => bytesOf(f.slice(0, 32) as File)));
  if (fs.length < 2 || !heads.every(isPhoto)) return null;
  if (fs.length > MOST_PAGES) throw new Error(`That is more than can be read at once. Add up to ${MOST_PAGES} photos of one paper.`);
  const pages: string[] = [], by = new Set<string>();
  for (const [i, f] of fs.entries()) {
    let r: Read;
    try { r = await show(f, i + 1, fs.length); } catch (e) {
      if (!i) throw e;
      for (const name of (e as { saw?: string[] }).saw ?? []) by.add(name);
      note(`${i === 1 ? 'Only the first photo was' : `Only the first ${i} photos were`} read, of ${fs.length}. What is on the ${i + 1 === fs.length ? 'last one' : 'others'} is missing here.`);
      break;
    }
    pages.push(r.text);
    for (const name of r.saw) by.add(name);
  }
  return { ...attachWords(pages.length < fs.length ? `${pages.length} of ${fs.length} photos` : `${fs.length} photos`, pages.join('\n\n')), photo: [...by].join(' and ') };
}

// A whole folder in the browser: which of its files are read, and the words in them. Every file is opened here, in the
// visitor's own browser, and what lib/folder picks out of them for a question is all that ever leaves, inside the seal.
// The terminal reads the same kinds of files (node/src/shelf.ts, papersIn).
import { wordsIn } from './attach.ts';
import { chargesIn, chargesText } from './charges.ts';
import { sendersIn } from './chat.ts';
import type { Doc } from './folder.ts';
import { labsIn, labsText } from './labs.ts';
import { LINES, statementIn, statementText } from './statement.ts';

/** What people write and are sent. A settings file, a key and a program are none of these, and are not opened. */
const PAPERS = /\.(?:pdf|docx|eml|txt|text|md|markdown|csv|tsv)$/i;
export const MOST_PAPERS = 2_000;
const MOST_LETTERS = 4_000_000;

/** A file, and what it is called inside the folder that was picked. */
export type Named = { name: string; file: File };
export type Papers = { docs: Doc[]; /** Files with no words to read, and why. */ without: string[]; /** Files that say word for word what another one says. */ same: number; /** Files of other kinds, which were not opened. */ other: number };
export const NONE: Papers = { docs: [], without: [], same: 0, other: 0 };

/** Files out of a picker. Of a picked folder the browser says where in it each one lies. */
export const picked = (files: readonly File[]): Named[] => files.map((file) => ({ file, name: file.webkitRelativePath?.replace(/^[^/]*\//, '') || file.name }));

/** Files and folders that were dropped. The list is gone once the drop is over, so it is read before anything is waited for. */
export async function dropped(items: Iterable<Pick<DataTransferItem, 'webkitGetAsEntry' | 'getAsFile'>>): Promise<Named[]> {
  const roots = [...items].map((i) => ({ entry: i.webkitGetAsEntry?.() ?? null, file: i.getAsFile() })), out: Named[] = [];
  const walk = async (entry: FileSystemEntry, under: string): Promise<void> => {
    if (hidden(entry.name) || out.length > MOST_PAPERS * 5) return;
    if (entry.isFile) return void out.push({ name: under + entry.name, file: await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no)) });
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // A browser hands a folder over in pieces, and an empty one is the end of it.
    for (let some: FileSystemEntry[]; (some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))).length; ) for (const e of some) await walk(e, `${under}${entry.name}/`);
  };
  for (const { entry, file } of roots) {
    if (entry) await walk(entry, '');
    else if (file) out.push({ name: file.name, file });
  }
  const top = roots.length === 1 && roots[0]!.entry?.isDirectory ? `${roots[0]!.entry.name}/` : '';
  return out.map((f) => ({ ...f, name: f.name.slice(top.length) }));
}
const hidden = (name: string): boolean => name.startsWith('.') || name === 'node_modules';

/** Of a lab report and a medical bill only what may ever leave is kept, so no question can take another line of them along. A
 * statement gets what comes back in it on top. */
function keeping(text: string): string {
  if (sendersIn(text).length) return text;
  const labs = labsIn(text), bill = labs ? null : chargesIn(text), books = labs || bill ? null : statementIn(text);
  return labs ? labsText(labs) : bill ? chargesText(bill) : books ? statementText(books) + LINES + text : text;
}

const breath = () => new Promise<void>((go) => setTimeout(go));
/** Reads the files, beside the ones that were read before, and says how far it is. The page stays awake meanwhile. */
export async function papersFrom(files: readonly Named[], had: Papers = NONE, on: (read: number, of: number) => void = () => {}): Promise<Papers> {
  const seen = files.filter((f) => !f.name.split('/').some(hidden)), papers = seen.filter((f) => PAPERS.test(f.name));
  if (had.docs.length + papers.length > MOST_PAPERS) throw new Error(`That is ${(had.docs.length + papers.length).toLocaleString('en-US')} files, and up to ${MOST_PAPERS.toLocaleString('en-US')} can be read here. Pick a folder inside it.`);
  const docs = [...had.docs], without = [...had.without], texts = new Set(docs.map((d) => d.text)), names = new Set(docs.map((d) => d.name));
  let same = had.same, since = Date.now();
  papers.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  for (const [i, { name, file }] of papers.entries()) {
    if (Date.now() - since > 40) { on(i, papers.length); await breath(); since = Date.now(); }
    try {
      const { text } = await wordsIn(new Uint8Array(await file.arrayBuffer().catch(() => { throw new Error('could not be opened'); })));
      if (!text.trim()) throw new Error('has no words in it');
      if (text.length > MOST_LETTERS) throw new Error('is too long to be read here');
      const words = keeping(text.trim());
      if (texts.has(words)) { same++; continue; }
      let as = name;
      for (let n = 2; names.has(as); n++) as = `${name} (${n})`;
      texts.add(words); names.add(as);
      docs.push({ name: as, text: words });
    } catch (e) { without.push(`${name} ${(e as Error).message}`); }
  }
  on(papers.length, papers.length);
  return { docs, without, same, other: had.other + seen.length - papers.length };
}

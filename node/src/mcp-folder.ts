// `ask` with "folder", for an agent at `orrery mcp --files <folder>`: one question about everything in there. The agent needs to
// know neither the names of the files nor what is in them. This computer reads them all, finds the parts that are close to
// the question and puts those under it, each file under a number, and the names are back in the answer the agent gets.
import { lookedLine, lookUp } from './amounts.ts';
import { size } from './closest.ts';
import { datedLine, lookUpDaysOf } from './days.ts';
import { headOf } from './due.ts';
import { Folder, FOLDER_NOTE, heldTo, sourcedText, type Found, type Went } from './folder.ts';
import { sentOf } from './folders.ts';
import { unnamed, type AgentKeeper } from './kept.ts';
import { lookUpQuotes, quotedLine } from './quotes.ts';
import { NotRead, type Papers, type Shelf } from './shelf.ts';

type Json = Record<string, unknown>;

/** Whether a question is about a folder. A client that fills in every input it knows leaves this one empty or false. */
export const asksFolder = (a: Json): boolean => a.folder !== undefined && a.folder !== null && a.folder !== false && a.folder !== '';

/** What the files that go are called in the question: their numbers. A name without its folder counts when only one file has
 * it. `others`: names that may not leave either, each of them another file. */
function numbered(docs: Papers['docs'], went: readonly Went[], others: readonly string[]) {
  const bare = (name: string) => name.split('/').at(-1)!, times = new Map<string, number>(), called = new Map<string, string>();
  for (const d of docs) times.set(bare(d.name), (times.get(bare(d.name)) ?? 0) + 1);
  for (const w of went) { called.set(w.name, `[${w.n}]`); if (times.get(bare(w.name)) === 1) called.set(bare(w.name), `[${w.n}]`); }
  for (const name of others.flatMap((n) => [n, bare(n)])) if (!called.has(name)) called.set(name, 'another file');
  return unnamed([...called]);
}

/** One question of an agent about a folder. `kept`: names and numbers in it stay here, and the agent reads stand-ins too. */
export async function aboutFolder(a: Json, shelf: Shelf, kept?: AgentKeeper) {
  const named = Array.isArray(a.files) ? a.files.length > 0 : a.files !== undefined && a.files !== null && a.files !== '';
  if (named || a.lines || a.was) throw new NotRead('folder goes without files, lines and was: this computer finds the parts that go by itself');
  const papers = await shelf.papers(a.folder), others = kept ? [...papers.docs, ...shelf.list().files].map((f) => f.name) : [], all = new Folder(papers.docs), question = String(a.prompt), system = typeof a.system === 'string' ? a.system : '';
  let found: Found, asked = question, text = '', veil = (t: string) => t, back = (t: string) => t;
  return {
    /** The question as it goes, with as much of the folder under it as there is room for. */
    out(bytes: number): { messages: { role: string; content: string }[]; bytes: number } {
      // A stand-in can be longer than the name it stands for.
      found = all.find(question, kept ? Math.floor(bytes * 0.9) : bytes);
      const plain = [question, system].map(numbered(papers.docs, found.went, others)), v = kept?.about(plain, found.text);
      const [mine, theirs] = v ? v.words : plain;
      text = v ? v.text : found.text;
      asked = mine;
      if (v) ({ again: veil, back } = v);
      return { messages: [{ role: 'system', content: [theirs, FOLDER_NOTE, v?.note].filter(Boolean).join('\n\n') }, { role: 'user', content: `${mine}\n\n${text}` }], bytes: size(text) };
    },
    /** The answer, with the names of the files where the model wrote their numbers. */
    answer: (own: string): string => back(sourcedText(own, found.went)),
    /** What stands under it: what was read here and what of it went, and what this computer finds out about the answer. An
     * agent asks every question on its own, so what went with this one is all an answer can be from. */
    under(own: string): string {
      const held = heldTo(own, found.went, found.went, (w) => veil([headOf(papers.docs[w.doc].text), ...w.parts].join('\n\n'))), place = 'in the files';
      const sums = lookUp(held.answer, text, text, asked), quotes = lookUpQuotes(held.answer, text), days = lookUpDaysOf(held.lines, held.files, asked);
      const looked = [sums && lookedLine(sums, place, 'this computer'), quotes && quotedLine(quotes, place), days && datedLine(days, place)].filter((l): l is string => !!l);
      return [...sentOf(papers, found), ...looked.map(back)].map((l) => `\n\u2014 ${l}`).join('');
    },
  };
}

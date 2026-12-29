// `ask` with "folder", for an agent at `orrery mcp --files <folder>`: one question about everything in there. The agent needs to
// know neither the names of the files nor what is in them. This computer reads them all, finds the parts that are close to
// the question and puts those under it, each file under a number, and the names are back in the answer the agent gets.
import { lookedLine, lookUp } from './amounts.ts';
import { size } from './closest.ts';
import { datedLine, lookUpDaysOf } from './days.ts';
import { CALLED, dayWritten, dueOf, headOf, todayNo, until } from './due.ts';
import { Folder, FOLDER_NOTE, heldTo, sourcedText, type Found, type Went } from './folder.ts';
import { notIn, sentOf } from './folders.ts';
import { unnamed, type AgentKeeper } from './kept.ts';
import { lookUpQuotes, quotedLine } from './quotes.ts';
import { asksPage } from './mcp-web.ts';
import { NotRead, type Papers, type Shelf } from './shelf.ts';

type Json = Record<string, unknown>;

/** Whether a question is about a folder. A client that fills in every input it knows leaves this one empty or false. */
export const asksFolder = (a: Json): boolean => a.folder !== undefined && a.folder !== null && a.folder !== false && a.folder !== '';

export const DATES_TOOL = {
  name: 'dates',
  description: 'What is coming up in the papers of the folder this server was given: the last day to say no to a contract that renews on its own, bills to pay, prices that change, terms that end, deadlines. This computer reads the papers and counts the days itself, with no AI. Nothing is sent and nothing is paid. You get each day, what it is, how it was counted and which file it is from, and never the words of a file.',
  inputSchema: {
    type: 'object',
    properties: {
      folder: { type: 'string', description: 'optional: a folder inside the one this server was given. Without it, all of it' },
      within: { type: 'number', description: 'optional: only what comes in so many days from today, e.g. 30' },
    },
  },
};
const MOST_LISTED = 40;

/** One call of `dates`: the days ahead in every paper, the nearest first. The line each is from stays here, because the agent
 * is told what is in the files and never what they say. */
export async function datesIn(a: Json, shelf: Shelf, now = todayNo()): Promise<string> {
  const within = a.within === undefined || a.within === null || a.within === '' ? Infinity : Number(a.within);
  if (!(within >= 0)) throw new NotRead('within takes a number of days, e.g. 30');
  const papers = await shelf.papers(asksFolder(a) ? a.folder : '.'), all = dueOf(papers.docs, now), due = all.filter((d) => d.no - now <= within), later = all.length - due.length;
  const n = papers.docs.length, files = `${n.toLocaleString('en-US')} ${n === 1 ? 'file' : 'files'}`, soon = Number.isFinite(within) ? ` in the next ${within === 1 ? 'day' : `${within} days`}` : '', not = notIn(papers);
  const listed = due.slice(0, MOST_LISTED).map((d) => `${dayWritten(d.no)}, ${until(d.no, now)} \u00b7 ${CALLED[d.kind]} \u00b7 ${papers.docs[d.doc].name}${d.at ? `, clause ${d.at}` : ''}${d.way ? `\n  ${d.way}` : ''}`);
  return [
    due.length ? `${due.length === 1 ? 'One date is' : `${due.length} dates are`} coming up${soon} in ${files}. Today is ${dayWritten(now)}.\n\n${listed.join('\n')}\n` : `No date is coming up${soon} in ${files} that this computer could find. Today is ${dayWritten(now)}.\n`,
    ...(due.length > listed.length ? [`${due.length - listed.length} more come after these. within takes a number of days, and folder a folder inside this one`] : []),
    ...(later ? [`${later === 1 ? 'one more comes' : `${later} more come`} after that`] : []),
    'read and counted on this computer, with no AI. Nothing was sent. You have the days and not the lines they are from',
    'it goes by the words papers like these are written with, so it can miss a date or take one the wrong way. Before the user goes by a day, have them read the line in the file',
    ...(due.length ? ['the user can have them in a calendar, with a reminder before each: npx -y orrery-node dates <the folder> --calendar dates.ics'] : []),
    ...(not ? [`not read: ${not}`] : []),
  ].map((l, i) => (i ? `\u2014 ${l}` : l)).join('\n');
}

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
  if (asksPage(a)) throw new NotRead('page goes without folder: name the files that go with it in files, or ask about the folder on its own');
  const papers = await shelf.papers(a.folder), others = kept ? [...papers.docs, ...shelf.list().files].map((f) => f.name) : [], all = new Folder(papers.docs), question = String(a.prompt), system = typeof a.system === 'string' ? a.system : '';
  let found: Found, asked = question, text = '', veil = (t: string) => t, back = (t: string) => t;
  return {
    /** The question as it goes, with as much of the folder under it as there is room for. */
    out(bytes: number): { messages: { role: string; content: string }[]; bytes: number } {
      // A stand-in can be longer than the name it stands for.
      found = all.find(question, kept ? Math.floor(bytes * 0.9) : bytes);
      const plain = [question, system].map(numbered(papers.docs, found.went, others)), v = kept?.about(plain, found.text, papers.docs.map((d) => d.text));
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

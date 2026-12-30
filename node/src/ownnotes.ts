// `orrery notes`: what an AI should know about whoever uses this computer, a line for each thing, in one file of their own.
// A question takes along the lines that have to do with it (notes.ts, the same words the page on orrerynode.com goes by), and
// which ones is said before it leaves.
import { readFileSync } from 'node:fs';
import { home, writePrivate } from './keys.ts';
import { fetched, leave, linkOf } from './moved.ts';
import { fitting, notesIn, notesText, tidy, type Note } from './notes.ts';

export const notesFile = (): string => home('notes.txt');
const HEAD = '# What an AI should know about you, a line for each thing. It stays on this computer.\n# A question takes along the lines that have to do with it. One that begins with * goes with every question.\n';

/** The notes in a text somebody wrote: a line each, a * in front of one for every question, and # for a remark. */
export const notesOf = (text: string): Note[] => tidy(text.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim() && !/^\s*#/.test(l)).map((l) => (/^\s*\*\s/.test(l) ? { t: l.replace(/^\s*\*/, ''), every: true } : { t: l })));
const lineOf = (n: Note): string => `${n.every ? '* ' : ''}${n.t}`;
/** The text with other notes in it. Somebody may have written in that file too, so a line that says the same stays as it stands,
 * and so does every remark, and what is past the most that are kept. */
export function textWith(text: string, notes: Note[]): string {
  const before = new Set(notesOf(text).map((n) => n.t)), left = new Map(tidy(notes).map((n) => [n.t, n]));
  const lines = (text || HEAD).replace(/\n$/, '').split(/\r?\n/).flatMap((raw) => {
    const n = notesOf(raw)[0];
    if (!n || !before.has(n.t)) return [raw];
    const now = left.get(n.t);
    left.delete(n.t);
    return now ? [!!now.every === !!n.every ? raw : lineOf(now)] : [];
  });
  return `${[...lines, ...[...left.values()].map(lineOf)].join('\n')}\n`;
}

function textIn(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw new Error(`${path} could not be opened, and your notes are in it. ask --no-notes goes without them`);
  }
}
/** The ones on this computer. A file that is not there has none, and one that can't be read is said, not passed over. */
export const ownNotes = (path = notesFile()): Note[] => notesOf(textIn(path));
export const keep = (notes: Note[], path = notesFile()): void => writePrivate(path, textWith(textIn(path), notes));

/** Which go with a question, and how that is said: each in quotation marks, and how many stay. */
export function along(notes: Note[], question: string): { goes: Note[]; says: string } {
  const goes = fitting(notes, question), stay = notes.length - goes.length, few = stay && `${stay === 1 ? '1 stays' : `${stay} stay`} here`;
  return { goes, says: goes.length ? `${goes.map((n) => `\u201c${n.t}\u201d`).join(', ')} ${goes.length === 1 ? 'goes' : 'go'} along${few ? `, ${few}` : ''}` : 'nothing in your notes has to do with this, so none goes along' };
}

/** Leaves them for another device, the way a talk goes (moved.ts), and gives the link. */
export async function notesTo(notes: Note[], site: string, get: typeof fetch = fetch): Promise<{ link: string; until: number }> {
  const { secret, until } = await leave(notesText(notes), { site, get });
  return { link: linkOf(secret, site), until };
}
/** The ones a link leads to. Nothing is kept yet: somebody else may have made that link, and a note goes along with questions. */
export async function notesFrom({ site, secret }: { site: string; secret: string }, get: typeof fetch = fetch): Promise<Note[]> {
  const came = notesIn(await fetched(secret, { site, get }));
  if (!came) throw new Error('what came with that link are not notes, so nothing was kept');
  return came;
}

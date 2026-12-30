// `orrery notes`: what an AI should know about whoever uses this computer, a line for each thing, in one file of their own.
// A question takes along the lines that have to do with it (notes.ts, the same words the page on orrerynode.com goes by), and
// which ones is said before it leaves.
import { accessSync, constants, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { home, writePrivate } from './keys.ts';
import { leave, linkOf } from './moved.ts';
import { fitting, MOST_NOTES, notesText, tidy, type Note } from './notes.ts';

export const notesFile = (): string => home('notes.txt');
const HEAD = '# What an AI should know about you, a line for each thing. It stays on this computer.\n# A question takes along the lines that have to do with it. One that begins with * goes with every question.\n';

/** The lines of a text somebody wrote: a * in front of one for every question, and # for a remark. Two of them are bold print. */
const linesOf = (text: string): { t: string; every?: true }[] => text.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim() && !/^\s*#/.test(l)).map((l) => (/^\s*\*(?!\*)/.test(l) ? { t: l.replace(/^\s*\*/, ' '), every: true } : { t: l }));
export const notesOf = (text: string): Note[] => tidy(linesOf(text));
/** How many lines are in it past the most that are kept, and so go nowhere. */
export const pastMost = (text: string): number => Math.max(0, new Set(linesOf(text).flatMap((l) => tidy([l]).map((n) => n.t))).size - MOST_NOTES);
/** One that begins like a remark, or like a line for every question, and is neither has a dash in front of it. */
const lineOf = (n: Note): string => `${n.every ? '* ' : /^[#*]/.test(n.t) ? '- ' : ''}${n.t}`;
/** A line as somebody wrote it, for every question or no longer for every one. What is past the most of a line stays in it. */
const turned = (raw: string, every: boolean): string => { const t = raw.trimStart().replace(/^\*(?!\*)\s*/, ''); return every ? `* ${t}` : /^[#*]/.test(t) ? `- ${t}` : t; };
/** The text with other notes in it. Somebody may have written in that file too, so a line that says the same stays as it stands,
 * and so does every remark, and what is past the most that are kept. */
export function textWith(text: string, notes: Note[]): string {
  const before = new Map(notesOf(text).map((n) => [n.t, n])), want = new Map(tidy(notes).map((n) => [n.t, n])), there = new Set<string>(), end = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = (text || HEAD).replace(/\r?\n$/, '').split(/\r?\n/).flatMap((raw) => {
    const t = notesOf(raw)[0]?.t, was = t !== undefined && before.get(t);
    if (!was) return [raw];
    const now = want.get(was.t);
    there.add(was.t);
    return now ? [!!now.every === !!was.every ? raw : turned(raw, !!now.every)] : [];
  });
  return `${[...lines, ...[...want.values()].filter((n) => !there.has(n.t)).map(lineOf)].join(end)}${end}`;
}

/** The file as it is. One saved in another alphabet's own encoding would lose its letters when it is written again. */
export function textIn(path: string): string {
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw new Error(`${path} could not be opened, and your notes are in it. ask --no-notes goes without them`);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error(`${path} has your notes in it and is not saved as UTF-8, so its letters can't be told apart. Save it as UTF-8 in your editor. ask --no-notes goes without them`);
  }
}
/** Whether they can be kept at all, asked before a link that works once is used up. */
export function canKeep(path = notesFile()): boolean {
  try { mkdirSync(dirname(path), { recursive: true, mode: 0o700 }); accessSync(dirname(path), constants.W_OK); return true; } catch { return false; }
}
/** The ones on this computer. A file that is not there has none, and one that can't be read is said, not passed over. */
export const ownNotes = (path = notesFile()): Note[] => notesOf(textIn(path));
/** The file may be a link to one that somebody keeps elsewhere, with other settings of theirs, and it stays one. */
export const keep = (notes: Note[], path = notesFile()): void => writePrivate(existsSync(path) ? realpathSync(path) : path, textWith(textIn(path), notes));

/** Which go with a question, and how that is said: each in quotation marks, and how many stay. */
export function along(notes: Note[], question: string): { goes: Note[]; says: string } {
  const goes = fitting(notes, question), stay = notes.length - goes.length, few = stay && `${stay === 1 ? '1 stays' : `${stay} stay`} here`, full = notes.filter((n) => n.every && !goes.includes(n)).length;
  return { goes, says: goes.length ? `${goes.map((n) => `\u201c${n.t}\u201d`).join(', ')} ${goes.length === 1 ? 'goes' : 'go'} along${few ? `, ${few}` : ''}${full ? `. ${full === 1 ? 'One of those is' : `${full} of those are`} for every question, and this one has no room left` : ''}` : 'nothing in your notes has to do with this, so none goes along' };
}

/** Leaves them for another device, the way a talk goes (moved.ts), and gives the link. */
export async function notesTo(notes: Note[], site: string, get: typeof fetch = fetch): Promise<{ link: string; until: number }> {
  const { secret, until } = await leave(notesText(notes), { site, get });
  return { link: linkOf(secret, site), until };
}

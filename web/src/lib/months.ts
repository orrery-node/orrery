// Several files from a bank as one statement to ask about: the months it gives one by one, or two accounts of one person.
import { attachWords, clausesOf, readBy, type Attached } from './attach.ts';
import { SAMPLE_STATEMENT } from './samplestatement.ts';
import { rowsIn, together } from './statement.ts';

/** Three years of months. */
export const MOST_FILES = 36;

const plain = (f: Attached): boolean => !(f.chat || f.mail || f.page || f.twice);
/** A file that is a statement by itself. A contract with a list of payments in it is none. */
export function isStatement(f: Attached): boolean {
  const n = plain(f) ? rowsIn(f.text).length : 0;
  return n > 0 && (n > f.text.split('\n').filter((l) => l.trim()).length * 0.3 || !clausesOf(f).length);
}

/** The files as one statement, with the one that is there already, or null when none of them is one. The made-up one makes
 * room for a real one. */
export function monthsOf(files: Attached[], held: Attached | null = null): Attached | null {
  const more = held && held.name !== SAMPLE_STATEMENT && isStatement(held) && !files.some((f) => f.text === held.text);
  const all = more ? [held, ...files] : files;
  if (all.length < 2) return all[0] ?? null;
  // A month may be a few lines long, so none of them need say much by itself. Contracts with payments in them are no months.
  if (!all.every(plain) || (!all.some(isStatement) && all.some((f) => clausesOf(f).length > 0))) return null;
  const found = together(all.map((f) => f.text));
  if ('none' in found) {
    if (!all.some((f) => rowsIn(f.text).length)) return null;
    throw new Error(`${all[found.none]!.name} has no line of a bank statement in it. Add the others without it.`);
  }
  if ('money' in found) throw new Error(`These statements are in ${found.money.map((m) => m.trim()).join(' and ')}. Add the ones in one currency at a time.`);
  if (!rowsIn(found.text).length) return null;
  const of = all.reduce((n, f) => n + (f.of ?? 1), 0);
  return { ...attachWords(`${of} files`, found.text), ...readBy(all), of, between: all.reduce((n, f) => n + (f.between ?? 0), found.between) };
}

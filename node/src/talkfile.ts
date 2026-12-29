// `orrery ask --talk boss.txt`: a talk kept in a file on this computer, the same one the page on orrerynode.com saves and
// opens (talk.ts). The next question goes back to the computer that heard the rest.
import { accessSync, constants, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { stoodIn } from './findprivate.ts';
import { withFitting } from './signedtalk.ts';
import { isTalk, talkOf, talkText, type Talk } from './talk.ts';
import { ed25519Verify } from './keys.ts';

/** Where it is kept, and what has been said so far: nothing yet when the file is new or empty. */
export type Book = { path: string; name: string; talk: Talk | null };

export function openBook(file: string | undefined): Book {
  if (!file || file.startsWith('--')) throw new Error('--talk takes the name of the file to keep the talk in, like --talk boss.txt');
  const path = resolve(file), name = basename(path);
  // Known before anything is asked: an answer that could not be kept has been paid for.
  try { accessSync(dirname(path), constants.W_OK); } catch { throw new Error(`there is no folder ${dirname(path)} to keep the talk in, or nothing may be written there`); }
  let text = '';
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`${name} could not be opened`);
  }
  if (!text.trim()) return { path, name, talk: null };
  // Somebody's own file is never written over.
  if (!isTalk(text)) throw new Error(`${name} is there already and is not a saved talk, so it was left as it is. Name a new file`);
  return { path, name, talk: talkOf(text) };
}

/** Writes the whole talk, for its owner alone. The file is the old one or the new one, never half of either. Says whether
 * the last answer stands in it with its signature. */
export async function keepTalk(path: string, talk: Talk): Promise<boolean> {
  const kept = await withFitting(talk, ed25519Verify, stoodIn(talk)), half = `${path}.${process.pid}.part`, text = talkText(kept, 'kept by orrery ask');
  writeFileSync(half, text, { mode: 0o600 });
  renameSync(half, path);
  return !!kept.turns.at(-1)?.signed;
}

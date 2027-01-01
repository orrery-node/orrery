// A talk that goes on on another device, from a terminal and to one: `orrery ask --talk boss.txt --phone` leaves it with
// the site named with --paid-by, locked, and draws the link as a code; `orrery ask --talk <link>` fetches one that a browser left (moved.ts).
import { accessSync, constants, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerIn, goesOn } from './answerlink.ts';
import { stoodIn } from './findprivate.ts';
import { ed25519Verify } from './keys.ts';
import { fetched, GO, leave, linkOf, secretIn, USED } from './moved.ts';
import { notesIn, type Note } from './notes.ts';
import { vouched, withFitting, type Listed } from './signedtalk.ts';
import { isTalk, talkName, talkOf, talkText, type Talk } from './talk.ts';

/** Why a talk can't go on on the page, known before anything leaves. */
export function staysHere(talk: Talk): string | null {
  if (/:private$/.test(talk.heard.model)) return 'the model in this talk ran inside an enclave, and only your own router checks one, so the talk stays here';
  if (talk.names && !talk.turns.some((t) => t.file)) return 'the names in this talk stay on this computer, and the page can only do that with a file, so the talk stays here';
  return null;
}

/** Leaves the talk for another device, as it stands in its file, and gives the link. */
export async function toDevice(talk: Talk, site: string, get: typeof fetch = fetch): Promise<{ link: string; until: number }> {
  const why = staysHere(talk);
  if (why) throw new Error(why);
  const { secret, until } = await leave(talkText(await withFitting(talk, ed25519Verify, stoodIn(talk)), 'kept by orrery ask'), { site, get });
  return { link: linkOf(secret, site), until };
}

/** The link in what was typed: the site and the secret. Null for the name of a file. */
export function linkIn(typed: string | undefined): { site: string; secret: string } | null {
  if (!typed?.includes(GO)) return null;
  const at = /^(https:\/\/[^/\s#]+|http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)\/try(#go=.*)$/.exec(typed.trim()), secret = at && secretIn(at[2]!);
  if (!secret) throw new Error('that link was cut short, or is not one from Continue on another device. Copy the whole link');
  return { site: at![1]!, secret };
}

/** Fetches what a link leads to. A talk is kept in a new file in this folder, for its owner alone, and the folder is tried
 * first: the link works once. Notes are handed over as they came and kept nowhere yet: somebody else may have made that link,
 * and a note goes along with questions. */
export async function fromDevice({ site, secret }: { site: string; secret: string }, folder: string, now = new Date(), get: typeof fetch = fetch): Promise<{ talk: string } | { notes: Note[] }> {
  try { accessSync(folder, constants.W_OK); } catch { throw new Error(`nothing may be written in ${folder}, so the link was not used. Go to another folder first`); }
  const text = await fetched(secret, { site, get }).catch((e: Error) => { throw new Error(e.message === USED ? 'that link was used already, or it is older than ten minutes. Make a new one where the talk is' : e.message); });
  const notes = notesIn(text);
  if (notes) return { notes };
  if (!isTalk(text) || !talkOf(text)) throw new Error('what came with that link is neither a talk nor notes, so nothing was kept');
  return { talk: inNew(folder, text, now) };
}

/** Keeps a talk that came here in a new file, for its owner alone, and gives the name. */
function inNew(folder: string, text: string, now: Date): string {
  const plain = talkName(now);
  let name = plain;
  for (let i = 2; existsSync(join(folder, name)); i++) name = plain.replace(/(\.txt)$/, `-${i}$1`);
  writeFileSync(join(folder, name), text, { mode: 0o600, flag: 'wx' });
  return name;
}

/** An answer somebody sent as a link (sending.ts), kept here to go on from. Null for anything else that was typed. Only what
 * is signed by a computer listed on Solana, word for word, is kept: the next question would take the words along. */
export async function fromSomebody(typed: string | undefined, folder: string, listed: (address: string) => Promise<Listed>, now = new Date()): Promise<string | null> {
  const end = /^https?:\/\/[^#\s]+(#answer=.*)$/.exec(typed?.trim() ?? '')?.[1];
  if (!end) return null;
  try { accessSync(folder, constants.W_OK); } catch { throw new Error(`nothing may be written in ${folder}, and the talk has to be kept in a file to go on with. Go to another folder first`); }
  if ((await answerIn(end))?.names) throw new Error('the computer that answered read stand-ins for the names in that talk, and the next question would take the real ones along. Ask a new question, without the link');
  const talk = await goesOn(end, (t) => vouched(t, listed, ed25519Verify, stoodIn(t)));
  if (!talk) throw new Error("that link can\u2019t be gone on from: part of it was lost, a word was changed, or nobody listed on Solana signed it. orrery verify '<link>' says which");
  return inNew(folder, talkText(talk, 'kept by orrery ask'), now);
}

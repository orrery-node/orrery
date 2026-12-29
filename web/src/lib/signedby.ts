// Signatures under answers, as a browser checks them.
import { ed25519 } from '@noble/curves/ed25519.js';
import { stoodIn } from './findprivate.ts';
import { isLong, leaving, withFile, type Attached } from './attach.ts';
import type { Verify } from './signed.ts';
import { vouched, withFitting, type Listed, type Vouch } from './signedtalk.ts';
import { talkOf, type Talk, type Turn } from './talk.ts';
import { veil, type Hidden } from './veil.ts';

export const verify: Verify = (key, message, sig) => ed25519.verify(sig, message, key);

/** A talk on its way into a file, with the signatures that will still fit there. */
export const toSave = (talk: Talk): Promise<Talk> => withFitting(talk, verify, stoodIn(talk));

/** How a question went out when a file went with it (lib/asksealed). */
function sentAs(turns: Turn[], i: number, hidden: Hidden[]): string[] {
  const at = turns.find((t) => t.file)?.file as Attached | undefined;
  if (!at) return [];
  const q = veil(turns[i]!.q, hidden), file = leaving({ ...at, hidden });
  if (!i) return [withFile(q, file)];
  return file.list || file.bill || isLong(file) ? [withFile(q, file, `${veil(turns[i - 1]!.q, hidden)} ${q}`)] : [];
}

/** This site has the list of nodes on Solana, and is asked for one address and told nothing of the talk. */
async function listed(address: string): Promise<Listed> {
  const r = await fetch(`/api/node/${address}`), j = (await r.json()) as { key?: unknown; name?: unknown };
  return r.status === 404 ? null : typeof j.key === 'string' ? { key: j.key, ...(typeof j.name === 'string' ? { name: j.name } : {}) } : undefined;
}

type Look = (address: string) => Promise<Listed>;
/** What the signatures in an opened talk are worth. */
export const vouchedFor = (talk: Talk, look: Look = listed): Promise<Vouch[]> => vouched(talk, look, verify, stoodIn(talk), sentAs);

/** Asks for an address once, however often the talk is read again. One that could not be looked up is asked for the next time. */
export function remembering(look: Look = listed): Look {
  const had = new Map<string, Promise<Listed>>();
  return (address) => {
    const now = had.get(address) ?? look(address).then((l) => { if (l === undefined) had.delete(address); return l; }, () => { had.delete(address); return undefined; });
    had.set(address, now);
    return now;
  };
}
export type Shown = { q: string; vouch: Vouch };
/** Every answer in a file with what its signature is worth. Null for a file that is no saved talk. */
export async function shownIn(text: string, look: Look): Promise<Shown[] | null> {
  const talk = talkOf(text);
  return talk && (await vouchedFor(talk, look)).map((vouch) => ({ q: talk.turns[vouch.n - 1]!.q, vouch }));
}

// What the signatures in a saved talk (talk.ts) are worth to whoever opens the file, the person who had it or anybody they
// gave it to. The words are held against the signature here, and the key against the listing on Solana.
// The site's page and the orrery command say the same: web/src/lib/signedtalk.ts and node/src/signedtalk.ts are one text.
import { askedFor, hashesOf, holds, readSigned, type Said, type Signature, type Verify } from './signed.ts';
import type { Talk, Turn } from './talk.ts';
import { veil, type Hidden } from './veil.ts';

/** Whose key an address on Solana lists, and what that computer calls itself where that is known. Null when nothing is
 * listed there, undefined when nobody could look. */
export type Listed = { key: string; name?: string } | null | undefined;
export type Vouch = {
  /** The question it answers: the first is 1. */ n: number;
  /** The name in the listing. The one in the file is only what the file says. */ who: string;
  address: string;
  /** In seconds. */ at: number | null;
  /** `held`: that computer gave these words. `changed`: somebody changed them, or the signature. `other`: signed, with a key
   * that is not in the listing. `gone`: nothing is listed there. `unread`: nobody could look. `none`: not signed. */
  state: 'held' | 'changed' | 'other' | 'gone' | 'unread' | 'none';
  /** The question in the file is all it was asked. */ asked: boolean;
};

/** The signature that came with an answer, when it is by the computer the question went to, for these words and for what was
 * asked of it. Null for any other. */
export async function signatureOf(x: unknown, by: Signature['by'] & { /** Its key, in hex. */ node: string }, words: string, messages: readonly Said[], verify: Verify): Promise<Signature | null> {
  const s = readSigned(x);
  if (!s || s.key !== by.node || s.asked !== (await hashesOf(messages)).asked || !(await holds(s, by.model, words, verify))) return null;
  return { ...s, by: { name: by.name, address: by.address, model: by.model, outside: by.outside } };
}

/** What may have stood in for whom when a turn was asked and answered (`stoodIn` in findprivate.ts): the first is 0. */
export type Stood = (turn: number) => Hidden[][];
/** Whether the words are the ones that were signed. The computer that answered read stand-ins where names stayed with
 * whoever asked, and it signed what it said: "Person A", and not the name the file has there. */
export async function fits(s: Signature, answer: string, stood: Hidden[][], verify: Verify): Promise<boolean> {
  for (const h of [[], ...stood]) if (await holds(s, s.by.model, veil(answer, h), verify)) return true;
  return false;
}

/** `sent`: what may have gone out as the question of a turn, beside its own words. */
export async function vouched(talk: Pick<Talk, 'heard' | 'turns' | 'also'>, listed: (address: string) => Promise<Listed>, verify: Verify, stood: Stood, sent: (turns: Turn[], i: number, hidden: Hidden[]) => string[] = () => []): Promise<Vouch[]> {
  const asks = new Map<string, Promise<Listed>>();
  const look = (address: string) => { const has = asks.get(address) ?? listed(address).catch(() => undefined); asks.set(address, has); return has; };
  const one = async (i: number, answer: string, s: Signature | null | undefined, by: Signature['by']): Promise<Vouch> => {
    const at = (s?.by ?? by).address, there = s ? await look(at) : undefined, out = { n: i + 1, address: at, who: there?.name ?? `the computer at ${at.slice(0, 4)}\u2026${at.slice(-4)}`, at: s?.at ?? null, asked: false };
    if (!s) return { ...out, state: s === null ? 'changed' : 'none' };
    if (!(await fits(s, answer, stood(i), verify))) return { ...out, state: 'changed' };
    const { q } = talk.turns[i]!;
    let asked = false;
    for (const h of [[], ...stood(i)]) for (const x of [veil(q, h), ...sent(talk.turns, i, h)]) asked ||= await askedFor(s, x);
    return { ...out, asked, state: there === undefined ? 'unread' : !there ? 'gone' : there.key === s.key ? 'held' : 'other' };
  };
  return Promise.all([...talk.also.map((a) => one(0, a.text, a.signed, a)), ...talk.turns.map((t, i) => one(i, t.a, t.signed, talk.heard))]);
}

/** The talk with the signatures that still fit its words as the file has them. One that does not would call its own file changed. */
export async function withFitting<T extends Pick<Talk, 'turns' | 'also'>>(talk: T, verify: Verify, stood: Stood): Promise<T> {
  const only = async <A extends { signed?: Signature | null }>(x: A, words: string, i: number): Promise<A> => (x.signed && !(await fits(x.signed, words, stood(i), verify)) ? { ...x, signed: undefined } : x);
  return { ...talk, turns: await Promise.all(talk.turns.map((t, i) => only(t, t.a, i))), also: await Promise.all(talk.also.map((a) => only(a, a.text, 0))) };
}

const when = (at: number): string => { const d = new Date(at * 1000); return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} at ${d.toISOString().slice(11, 16)} UTC`; };
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** Said under one answer. */
export function vouchLine({ who, at, state, asked }: Vouch): string {
  if (state === 'none') return 'Not signed, so nobody can say whether it was changed.';
  if (state === 'changed') return `Changed. These are not the words ${who} signed.`;
  if (state === 'other') return `Signed, but not with the key ${who} has in its listing on Solana today.`;
  if (state === 'gone') return `Signed, but ${who} has no listing on Solana, so nobody can say whose key it is.`;
  if (state === 'unread') return 'Signed, and the words fit. Whose key it is could not be looked up just now.';
  return `${capital(who)} signed this on ${when(at!)}, and not a word was changed since. ${asked ? 'It was asked exactly the question above.' : 'More went with the question than stands above, or the question was changed.'}`;
}
/** Said once, wherever a signature is shown. */
export const SIGNED_MEANS = 'A signature says which computer gave an answer. It does not say that the answer is right.';

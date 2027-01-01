// What the signatures in a saved talk (talk.ts) are worth to whoever opens the file, the person who had it or anybody they
// gave it to. The words are held against the signature here, and the key against the listing on Solana.
// The site's page and the orrery command say the same: web/src/lib/signedtalk.ts and node/src/signedtalk.ts are one text.
import { TOLD } from './facts.ts';
import { askedFor, hashesOf, holds, readSigned, type Call, type Said, type Signature, type Verify } from './signed.ts';
import type { Talk, Turn } from './talk.ts';
import { standing, standsFor, standsIn, veil, type Hidden } from './veil.ts';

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
  /** Whether the file shows what it was asked. `all`: the question, and everything that went with it. `question`: the question
   * is the one it was asked, and something went with it that is not in the file, as an instruction or a part of the talk
   * that was cut out. `no`: it was asked something else. */
  asked: 'all' | 'question' | 'no';
  /** Not everything that stands above the question went with it. */ less?: true;
  /** What orrerynode.com tells a model about itself went first. */ told?: true;
  /** It was told that names in the question are stand-ins, and the stand-ins are what the file has. */ standIns?: true;
};

/** The signature that came with an answer, when it is by the computer the question went to, for these words and for what was
 * asked of it. Null for any other. */
export async function signatureOf(x: unknown, by: Signature['by'] & { /** Its key, in hex. */ node: string }, words: string, messages: readonly Said[], verify: Verify, calls: readonly Call[] = []): Promise<Signature | null> {
  const s = readSigned(x);
  if (!s || s.key !== by.node || s.asked !== (await hashesOf(messages)).asked || !(await holds(s, by.model, words, verify, calls))) return null;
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

/** Every way the question of a turn may have gone out, each with all that went with it, oldest first. */
export type Sent = (turns: Turn[], i: number, hidden: Hidden[]) => Said[][];
/** What was said up to the question of a turn, and the question. */
const upTo = (turns: Turn[], i: number): string[] => [turns[i]!.q, ...turns.slice(0, i).flatMap((t) => [t.q, t.a])];
/** From a terminal, with the note about stand-ins and with the file the talk is about. A talk that was passed on has the
 * stand-ins themselves in it. From the site's page without a file, which tells a model about the site first. Where all of a
 * talk did not fit, the oldest of it stayed behind. */
const usual: Sent = (turns, i, hidden) => {
  const paper = turns.find((t) => t.file)?.file, q = veil(turns[i]!.q, hidden), as = hidden.length ? [standsFor(hidden)] : standsIn(upTo(turns, i)), heads = [q, ...as.map((a) => `${q}\n\n${standing(a)}`)];
  const before = turns.slice(0, i).map((t) => [{ role: 'user', content: veil(t.q, hidden) }, { role: 'assistant', content: veil(t.a, hidden) }]);
  const after = (content: string): Said[][] => [...before, []].map((_, from) => [...before.slice(from).flat(), { role: 'user', content }]);
  return [...after(q).flatMap((m) => [...TOLD.map((content) => [{ role: 'system', content }, ...m]), m]), ...[...heads.slice(1), ...(paper ? heads.map((h) => `${h}\n\n${veil(paper.text, hidden)}`) : [])].flatMap(after)];
};
/** What of it is in the file, for the question of turn `i` there. */
async function askedIn(s: Signature, ways: Iterable<Said[]>, turns: Turn[], i: number): Promise<Pick<Vouch, 'asked' | 'less' | 'told' | 'standIns'>> {
  let found: Vouch['asked'] = 'no', last: unknown, fitted = false;
  for (const messages of ways) {
    const { content } = messages.at(-1)!;
    if (content !== last) fitted = typeof (last = content) === 'string' && (await askedFor(s, content as string));
    if (!fitted) continue;
    if ((await hashesOf(messages)).asked === s.asked) {
      const first = messages[0]!, less = messages.filter((m) => m.role === 'assistant').length < i, told = first.role === 'system' && TOLD.includes(first.content as string);
      return { asked: 'all', ...(less ? { less } : {}), ...(told ? { told } : {}), ...(standsIn(upTo(turns, i)).some((a) => content === `${turns[i]!.q}\n\n${standing(a)}`) ? { standIns: true } : {}) };
    }
    found = 'question';
  }
  return { asked: found };
}

/** `sent`: the ways that only whoever calls knows of. */
export async function vouched(talk: Pick<Talk, 'heard' | 'turns' | 'also'>, listed: (address: string) => Promise<Listed>, verify: Verify, stood: Stood, sent: Sent = () => []): Promise<Vouch[]> {
  const asks = new Map<string, Promise<Listed>>();
  const look = (address: string) => { const has = asks.get(address) ?? listed(address).catch(() => undefined); asks.set(address, has); return has; };
  const one = async (i: number, answer: string, s: Signature | null | undefined, by: Signature['by']): Promise<Vouch> => {
    const at = (s?.by ?? by).address, there = s ? await look(at) : undefined, out = { n: i + 1, address: at, who: there?.name ?? `the computer at ${at.slice(0, 4)}\u2026${at.slice(-4)}`, at: s?.at ?? null, asked: 'no' as const };
    if (!s) return { ...out, state: s === null ? 'changed' : 'none' };
    if (!(await fits(s, answer, stood(i), verify))) return { ...out, state: 'changed' };
    const asked = await askedIn(s, [[], ...stood(i)].flatMap((h) => [...usual(talk.turns, i, h), ...sent(talk.turns, i, h)]), talk.turns, i);
    return { ...out, ...asked, state: there === undefined ? 'unread' : !there ? 'gone' : there.key === s.key ? 'held' : 'other' };
  };
  return Promise.all([...talk.also.map((a) => one(0, a.text, a.signed, a)), ...talk.turns.map((t, i) => one(i, t.a, t.signed, talk.heard))]);
}

/** The talk with the signatures that still fit its words as the file has them. One that does not would call its own file changed. */
export async function withFitting<T extends Pick<Talk, 'turns' | 'also'>>(talk: T, verify: Verify, stood: Stood): Promise<T> {
  const only = async <A extends { signed?: Signature | null }>(x: A, words: string, i: number): Promise<A> => (x.signed && !(await fits(x.signed, words, stood(i), verify)) ? { ...x, signed: undefined } : x);
  return { ...talk, turns: await Promise.all(talk.turns.map((t, i) => only(t, t.a, i))), also: await Promise.all(talk.also.map((a) => only(a, a.text, 0))) };
}

/** A talk for somebody else, where names stayed with whoever asked: with the stand-ins in it that the computer read and signed,
 * and no name. An answer no signature fits goes without one. */
export async function withStandIns(talk: Talk, verify: Verify, stood: Stood): Promise<Talk> {
  const { names: _, ...rest } = talk;
  return { ...rest, turns: await Promise.all(talk.turns.map(async (t, i) => {
    // The names found first: a question may have one that the answer doesn't.
    for (const h of [...stood(i), []]) if (t.signed && (await holds(t.signed, t.signed.by.model, veil(t.a, h), verify))) return { ...t, q: veil(t.q, h), a: veil(t.a, h) };
    return { ...t, signed: undefined };
  })) };
}

const when = (at: number): string => { const d = new Date(at * 1000); return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} at ${d.toISOString().slice(11, 16)} UTC`; };
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** Said under one answer. */
export function vouchLine({ who, at, state, asked, less, told, standIns }: Vouch): string {
  if (state === 'none') return 'Not signed, so nobody can say whether it was changed.';
  if (state === 'changed') return `Changed. These are not the words ${who} signed.`;
  if (state === 'other') return `Signed, but not with the key ${who} has in its listing on Solana today.`;
  if (state === 'gone') return `Signed, but ${who} has no listing on Solana, so nobody can say whose key it is.`;
  if (state === 'unread') return 'Signed, and the words fit. Whose key it is could not be looked up just now.';
  return `${capital(who)} signed this on ${when(at!)}, and not a word was changed since. ${{
    all: `It was asked exactly the question above${told ? ', right after a few lines about Orrery that orrerynode.com puts first' : ''}${standIns ? ', and was told that names are stand-ins' : ''}.${less ? ' Not all that stands before the question went with it.' : ''}`,
    question: 'It was asked the question above, and something went with it that isn\u2019t here.',
    no: 'More went with the question than stands above, or the question was changed.',
  }[asked]}`;
}
/** Said once, wherever a signature is shown. */
export const SIGNED_MEANS = 'A signature says which computer gave an answer. It does not say that the answer is right.';

// An answer signed by the computer that gave it, with the node key in its listing on Solana. Whoever keeps the answer can
// show it to somebody else, who needs no word of ours to believe where it came from and that nobody changed it since. It
// says which computer returned these words to that question, and when. It does not say that they are right.
// The site's page and the orrery command check alike: web/src/lib/signed.ts and node/src/signed.ts are one text.

/** `asked`: SHA-256 of every message as the node read it. `last`: of the newest one alone, which is the question. Both in
 * hex, as the key and the signature are. `at` in seconds. */
export type Signed = { at: number; asked: string; last: string; key: string; sig: string };
/** With whose it is said to be. The listing on Solana says whether that is so. */
export type Signature = Signed & { by: { name: string; address: string; model: string; outside: boolean } };
export type Said = { role?: unknown; content?: unknown };
/** A tool the model told the program that asked to run, with what to run it on as the model wrote it. */
export type Call = { name: string; arguments: string };
/** Checks an Ed25519 signature: node:crypto in a terminal, @noble/curves in a browser. */
export type Verify = (key: Uint8Array, message: Uint8Array, sig: Uint8Array) => boolean;

const utf8 = new TextEncoder();
export const toHex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
/** How lines end and the spaces around the words are not part of what is signed: a file or an editor may change both. */
const even = (text: string) => text.replace(/\r\n?/g, '\n').trim();
const digest = async (text: string): Promise<string> => toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(text))));

/** What was asked, as two hashes. */
export async function hashesOf(messages: readonly Said[]): Promise<Pick<Signed, 'asked' | 'last'>> {
  const newest = messages.at(-1)?.content;
  return { asked: await digest(JSON.stringify(messages)), last: await digest(typeof newest === 'string' ? even(newest) : JSON.stringify(newest ?? null)) };
}

/** The six lines a node signs. An answer that has tools run says so in the first of them, so that no words can pass for a
 * call. The last is then of the words and of every call, in the order they were made. */
export async function linesOf(model: string, s: Pick<Signed, 'at' | 'asked' | 'last'>, answer: string, calls: readonly Call[] = []): Promise<Uint8Array> {
  const said = calls.length ? JSON.stringify([even(answer), ...calls.map((c) => [c.name, c.arguments])]) : even(answer);
  return utf8.encode([calls.length ? 'orrery/calls/1' : 'orrery/answer/1', model, String(s.at), s.asked, s.last, await digest(said)].join('\n'));
}

/** What a node puts under its answer. `key`: its own, the one in its listing. */
export async function signAnswer(by: { key: Uint8Array; sign(message: Uint8Array): Uint8Array }, model: string, asks: Pick<Signed, 'asked' | 'last'>, answer: string, at = Math.floor(Date.now() / 1000), calls: readonly Call[] = []): Promise<Signed> {
  const s = { at, ...asks };
  return { ...s, key: toHex(by.key), sig: toHex(by.sign(await linesOf(model, s, answer, calls))) };
}

const isHex = (x: unknown, bytes: number): x is string => typeof x === 'string' && x.length === bytes * 2 && /^[0-9a-f]+$/.test(x);
/** In seconds, the end of what a date can say. */
const LAST_DAY = 8.64e12;
export function readSigned(x: unknown): Signed | null {
  const s = x as Signed | null;
  return s && typeof s === 'object' && Number.isSafeInteger(s.at) && s.at > 0 && s.at < LAST_DAY && isHex(s.asked, 32) && isHex(s.last, 32) && isHex(s.key, 32) && isHex(s.sig, 64) ? { at: s.at, asked: s.asked, last: s.last, key: s.key, sig: s.sig } : null;
}

/** Whether these are the words that were signed. Whose key it is has to be asked elsewhere: of the listing on Solana. */
export async function holds(s: Signed, model: string, answer: string, verify: Verify, calls: readonly Call[] = []): Promise<boolean> {
  const lines = await linesOf(model, s, answer, calls);
  try { return verify(fromHex(s.key), lines, fromHex(s.sig)); } catch { return false; }
}
/** Whether that was the question. */
export const askedFor = async (s: Signed, question: string): Promise<boolean> => (await digest(even(question))) === s.last;

// `orrery ask "<question>"`: private AI from a terminal. Through your own router it is one more request, paid from your
// wallet. With --paid-by it needs no router, no wallet and no account: this computer seals the question to the node that
// will answer, the site named there carries the box to that node and pays for the answer. The site sees an address and a
// box it cannot open; the node reads the question and does not see who asked. This package names no such site.
import { randomBytes } from 'node:crypto';
import { chargedIn, PAYMENT_HEADER, PRICE_HEADER, RECEIPT_HEADER, TYPED, type Charged, type Names, type OnePayment } from './x402.ts';
import { PublicKey } from '@solana/web3.js';
import { LEFT_OUT, lengthOf } from './closest.ts';
import type { Effort } from './effort.ts';
import { near } from './letter.ts';
import type { PassBook, SentPass } from './desk/pass.js';
import { payerAt } from './provider/paidfor.ts';
import { decrypt, sealRequest, type SealedBox } from './seal.ts';
import { nextWithin } from './sse.ts';
import { readWire } from './router/registry.ts';
import type { Said, Signature } from './signed.ts';
import { signatureOf } from './signedtalk.ts';
import { ed25519Verify } from './keys.ts';
import { holdWallet } from './walletkey.ts';

/** The sizes a question leaves in. Whatever was asked is padded to the smallest one that holds it, so its length says which
 * of the three it was and no more. The smallest is the usual one, and the only one a site carries unless it says so
 * (web/src/lib/sealbox, newcomers). */
export const BOXES: readonly number[] = [4_096, 16_384, 65_536];
export const BOX_BYTES = 4096;
/** The most tokens an answer has, unless the site that pays says otherwise. */
export const ANSWER_TOKENS = 400;
/** The longest question a site carries, in bytes, and the longest answer it pays for, in tokens. */
export type Longest = { question: number; answer: number };
export const USUAL: Longest = { question: BOX_BYTES, answer: ANSWER_TOKENS };
/** What a site answers when a question with the same answer of a key is being answered right now: that one may still be good. */
export const BUSY = 423;
/** As many of those as one question goes past. */
const MOST_BUSY = 20;
/** How long a site may stay silent in the middle of an answer. */
const SILENT_MS = 75_000;
/** How long Solana may take to say whose key it is. */
const CHAIN_MS = 8_000;

export type Turn = { q: string; a: string; /** By the computer that answered (signed.ts). */ signed?: Signature | null };
export type Get = (url: string, init: { method: string; headers: Record<string, string>; body: string; timeoutMs?: number }) => Promise<Response>;
/** What happens while a question is out. `onChain`: this computer read the node's listing on Solana and it holds the key
 * the question is sealed to; false when Solana could not be read. `parts`: how much of a file too long for the box goes. */
export type AskEvent = { t: 'asking'; name: string; model: string; outside: boolean; onChain: boolean; parts?: string } | { t: 'text'; d: string };
export type Answer = {
  answer: string; model: string; node: { name: string; address: string }; outside: boolean; onChain: boolean;
  /** Dollars, and null when the site settles this answer with the next one. */
  cost: string | null; inputTokens: number; outputTokens: number;
  /** What the site charged whoever asked, and the transfer on Solana. */
  charged?: Charged;
  /** By the computer that answered, for these words and that question. */
  signed?: Signature;
  /** A payment was signed, and the site could not see whether it reached Solana. */
  unsure?: true;
  /** The answer stopped at the most a site pays for: `answerTokens`. */
  cut: boolean;
  answerTokens: number;
  /** Earlier turns that no longer fit the box and were left out of it. */
  dropped: number;
  /** How much of a file too long for the box went, e.g. "2,432 of 6,427 words". */
  parts?: string;
};

/** Text from a stranger's computer, as a terminal may be given it: no escape sequences, no control characters but the
 * line and the tab. */
export const plain = (s: string): string => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
/** A name in one line, without the marks that turn the direction of what follows it. */
const oneLine = (s: string): string => plain(s).replace(/[\n\t\u200b-\u200f\u2028-\u202e\u2060-\u2069]/g, ' ').trim().slice(0, 40);

/** Letters two columns wide. Hangul has spaces between its words; the rest of them may be broken anywhere. */
const HANGUL = /[\u1100-\u115f\uac00-\ud7a3]/, WIDE = /[\u2e80-\ua4cf\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;
/** An answer as it streams, broken between words at `columns` and not inside them. Lines between ``` marks stay as they
 * are, so code can be copied, and a word longer than a line is left whole. A word is held until it ends; `end` writes the
 * last one. */
export function byWords(columns: number, write: (s: string) => void): { add(s: string): void; end(): void } {
  let col = 0, gap = '', word = '', wide = 0, line = '', code = false, begun = false;
  const put = () => {
    if (!word) return;
    if (!code && !begun && col && col + gap.length + wide > columns) { write('\n'); col = 0; gap = ''; }
    write(gap + word);
    col = ((col + gap.length + wide - 1) % columns) + 1;
    gap = word = ''; wide = 0;
  };
  return {
    add(s) {
      for (const c of s) {
        if (c === '\n') {
          put();
          write(code ? `${gap}\n` : '\n');
          if (line.trimStart().startsWith('```')) code = !code;
          col = 0; gap = line = ''; begun = false;
          continue;
        }
        line += c;
        if (c === ' ' || c === '\t') { put(); gap += c; begun = false; continue; }
        const alone = WIDE.test(c);
        if (alone) { put(); begun = false; }
        word += c;
        wide += c === BOLD || c === PLAIN ? 0 : alone || HANGUL.test(c) ? 2 : 1;
        if (!alone && !code && wide < columns) continue;
        put();
        begun = !alone;
      }
    },
    end: put,
  };
}

const BOLD = '\u0001', PLAIN = '\u0002';
/** An answer as a terminal shows it: broken between words, and with `**words**` in bold letters where `bold` says the
 * terminal has them. Models write those marks into nearly every answer. They stay as they are between backticks, which is
 * code, and where they have no other half on their line; from a mark to its other half the words are held back. */
export function forTerminal(columns: number, write: (s: string) => void, bold: boolean): { add(s: string): void; end(): void } {
  if (!bold) return byWords(columns, write);
  const page = byWords(columns, (s) => write(s.replaceAll(BOLD, '\x1b[1m').replaceAll(PLAIN, '\x1b[22m')));
  let held = '', line = '', before = '', fence = false, tick = false;
  const pass = (s: string) => {
    for (const c of s) if (c === '`') tick = !tick;
    before = [...s].at(-1) ?? before;
    page.add(s);
  };
  const letGo = () => { const s = held; held = ''; if (s) pass(s); };
  return {
    add(s) {
      for (const c of s.replace(/[\u0001\u0002]/g, '')) {
        if (c === '\n') {
          letGo();
          if (line.trimStart().startsWith('```')) fence = !fence;
          page.add('\n');
          line = before = ''; tick = false;
          continue;
        }
        line += c;
        if (!held) {
          if (c === '*' && !fence && !tick && !/[\p{L}\p{N}*]/u.test(before)) held = c; else pass(c);
          continue;
        }
        held += c;
        if (held.length === 2 ? c !== '*' : held.length > 200 || (held.length === 3 && /[\s*]/.test(c))) { letGo(); continue; }
        if (held.length > 4 && held.endsWith('**') && !/\s/.test(held.at(-3)!)) {
          const words = held.slice(2, -2);
          held = '';
          before = '*';
          page.add(BOLD + words + PLAIN);
        }
      }
    },
    end() { letGo(); page.end(); },
  };
}

/** What a command says to whoever started it, broken between words at `columns`. A line that begins with two spaces is there
 * to be copied, so it stays whole. */
export const inWords = (text: string, columns: number): string => text.split('\n').map((line) => {
  if (line.startsWith('  ')) return line;
  let out = '';
  const w = byWords(columns, (s) => void (out += s));
  w.add(line);
  w.end();
  return out;
}).join('\n');

/** Where the site named with --paid-by takes questions. */
export const deskAt = (typed: string | undefined): URL => payerAt(typed, '/api/try', 'pays for the answer');

/** `context`: how many tokens the model has room for there, null when the site does not say. */
export type Target = { address: string; name: string; model: string; outside: boolean; key: string; sig: string; mlkem?: string; mlkemSig?: string; node: string; context: number | null; tools?: false; /** What a picture takes there, in answers of a key. */ answers?: number };
const isHex = (v: unknown, chars: number): v is string => typeof v === 'string' && v.length === chars && /^[0-9a-f]+$/.test(v);

/** The nodes a site offers to carry a question to, without the entries that are not one. */
export function readTargets(j: unknown): Target[] {
  const nodes = (j as { nodes?: unknown } | null)?.nodes;
  return (Array.isArray(nodes) ? nodes : []).slice(0, 5).flatMap((v): Target[] => {
    const n = (v ?? {}) as Partial<Target>;
    if (typeof n.address !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(n.address) || typeof n.model !== 'string' || !n.model || !isHex(n.key, 64) || !isHex(n.sig, 128) || !isHex(n.node, 64)) return [];
    return [{ address: n.address, name: oneLine(String(n.name ?? '')) || `${n.address.slice(0, 4)}\u2026`, model: oneLine(n.model), outside: n.outside === true, key: n.key, sig: n.sig, node: n.node, context: Number.isSafeInteger(n.context) && n.context! > 0 ? n.context! : null, ...(n.tools === false ? { tools: false as const } : {}), ...(Number.isInteger(n.answers) && n.answers! > 0 && n.answers! <= 20 ? { answers: n.answers! } : {}), ...(typeof n.mlkem === 'string' && isHex(n.mlkemSig, 128) ? { mlkem: n.mlkem, mlkemSig: n.mlkemSig } : {}) }];
  });
}

/** How long a question and an answer a site says it takes. A size of the site's own making would tell it how long a
 * question is, so only the three above count, and what is not a number is read as the usual. */
export function readLongest(j: unknown): Longest {
  const { question, answer } = ((j as { longest?: unknown } | null)?.longest ?? {}) as Partial<Record<keyof Longest, unknown>>;
  return {
    question: BOXES.filter((b) => typeof question === 'number' && b <= question).at(-1) ?? BOX_BYTES,
    answer: Number.isSafeInteger(answer) && (answer as number) > 0 && (answer as number) <= 1_000_000 ? (answer as number) : ANSWER_TOKENS,
  };
}

/** The most bytes of a question a model with this much room is sure to read whole, with an answer of the usual length after
 * it: three to a token, which code and most languages stay under. A model server that gets more may drop the start of it
 * without a word. */
export const roomIn = (context: number | null | undefined): number => (context ? Math.max(0, context - ANSWER_TOKENS) * 3 : Infinity);

/** One site's wallet asks for everybody who comes: a word made at each start tells the node whose prompts are whose, so that
 * it never tells one asker what another had it read. It goes inside the box and names nobody. */
export const APART = randomBytes(9).toString('base64url');

const request = (model: string, question: string, turns: Turn[], answer: number, effort?: Effort) => Buffer.from(JSON.stringify({
  model, stream: true, max_tokens: answer, ...(effort ? { reasoning_effort: effort } : {}), signed: true, apart: APART,
  messages: [...turns.flatMap((t) => [{ role: 'user', content: t.q }, { role: 'assistant', content: t.a }]), { role: 'user', content: question }],
}));

export const count = (n: number): string => n.toLocaleString('en-US');
/** The question and as many of the last turns as the largest box holds, or as the model has `room` for, padded to the
 * smallest size that fits. */
export function boxed(model: string, question: string, turns: Turn[] = [], longest: Longest = USUAL, room = Infinity, effort?: Effort): { text: Buffer; dropped: number } {
  const sizes = BOXES.filter((b) => b <= longest.question), box = sizes.at(-1)!, most = Math.min(box, room);
  let kept = turns, text = request(model, question, kept, longest.answer, effort);
  while (kept.length && text.length > most) text = request(model, question, (kept = kept.slice(1)), longest.answer, effort);
  if (text.length > box) throw new Error(`that is ${count(text.length - box)} bytes more than the ${count(box)} one sealed box holds. Your own router takes a question of any length`);
  if (text.length > most) throw new Error(`${model} there has room for about ${count(Math.floor(room / 3))} tokens of question, and this one needs about ${count(Math.ceil(text.length / 3))}`);
  return { text: Buffer.concat([text, Buffer.alloc(sizes.find((b) => text.length <= b)! - text.length, 0x20)]), dropped: turns.length - kept.length };
}

/** The same with a file or a long text under the question. When all of it does not fit, the parts closest to the question
 * go, and `parts` says how much of it that was. */
function fitted(model: string, question: string, attached: string | Picks | undefined, turns: Turn[] | undefined, longest: Longest, room: number, about = question, effort?: Effort): ReturnType<typeof boxed> & { parts?: string } {
  if (!attached) return boxed(model, question, turns, longest, room, effort);
  if (typeof attached === 'function') {
    // The last question and its answer stay, and the parts take the room that is left.
    const left = Math.min(longest.question, room) - request(model, `${question}\n\n`, turns?.slice(-1) ?? [], longest.answer, effort).length;
    if (left < 400) throw new Error(`${model} there has no room for anything beside the question`);
    return boxed(model, `${question}\n\n${attached(Math.min(left, PICKED))}`, turns, longest, room, effort);
  }
  const most = Math.min(longest.question, room), over = (q: string) => request(model, q, [], longest.answer, effort).length - most, whole = `${question}\n\n${attached}`;
  if (over(whole) <= 0) return boxed(model, whole, turns, longest, room, effort);
  const note = `${question}\n\nThis is about a longer file. These are the parts of it closest to the question; ${LEFT_OUT} stands where something was left out. When the answer is not in them, say so.\n\n`, left = -over(note);
  if (left < 400) return boxed(model, whole, turns, longest, room, effort);
  const part = near(attached, about, left);
  return { ...boxed(model, note + part, turns, longest, room, effort), parts: lengthOf(attached, part) };
}

type Chunk = { choices?: { delta?: { content?: unknown }; finish_reason?: unknown }[]; signed?: unknown };
/** The words in one opened frame, why the answer ended when it says so, and the signature under it. */
function words(frame: string): { d: string; finish: string | null; signed: unknown } {
  const j = JSON.parse(frame) as Chunk | Chunk[], each = Array.isArray(j) ? j : [j];
  const all = each.flatMap((c) => c.choices ?? []);
  return { signed: each.find((c) => c.signed !== undefined)?.signed, d: all.map((x) => (typeof x.delta?.content === 'string' ? x.delta.content : '')).join(''), finish: all.map((x) => x.finish_reason).filter((f): f is string => typeof f === 'string').at(-1) ?? null };
}

async function* lines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const utf8 = new TextDecoder();
  let rest = '';
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    const all = (rest + utf8.decode(chunk, { stream: true })).split('\n');
    rest = all.pop() ?? '';
    for (const l of all) if (l.trim()) yield l;
  }
  if (rest.trim()) yield rest;
}

/** What a site says an answer came to. */
export type Bill = { cost?: unknown; inputTokens?: unknown; outputTokens?: unknown };
export const tokensOf = (v: unknown): number => (Number.isSafeInteger(v) ? (v as number) : 0);
/** Dollars, and null when the site settles this answer with the next one. */
export const costOfBill = (b: Bill): string | null => (typeof b.cost === 'string' && /^\d+(\.\d+)?$/.test(b.cost) ? b.cost : null);

/** A site that pays, and the way to it. */
export type Through = {
  site: URL;
  /** The node key in a listing, read from Solana by this computer: null when there is no such listing. Throws when
   * Solana cannot be read. */
  listedKey: (address: string) => Promise<Uint8Array | null>;
  get: Get;
  /** What the site's owner gave to whoever asks, when it answers only some people. It goes to that site and nowhere else. */
  invite?: string;
  /** What a refusal tells whoever asks to change; the options of the commands unless set. */
  names?: Names;
  /** Passes for a site that answers the holders of a token. One goes with each question, and says nothing about whose it is. */
  pass?: Pick<PassBook, 'next' | 'spent'> & { /** Gets those of a new day. */ renew?(): Promise<void>; /** The site had it before. */ gone?(p: SentPass): void; /** No answer came with it. */ back?(p: SentPass): void };
  /** Pays for this one question, when the site charges for an answer. */
  pay?: OnePayment;
  silentMs?: number;
  chainMs?: number;
};

/** What a site said instead of taking a question, with the status it gave. */
export class SiteSaid extends Error {
  /** `which`: of several answers of a key, those that were used before and those that are out with a question now. */
  constructor(message: string, readonly status: number, readonly which?: { used: number[]; busy: number[] }) { super(message); }
}

async function post(o: Through, body: unknown): Promise<Response> {
  const host = o.site.host;
  const send = async (payment?: string): Promise<Response> => {
    try {
      return await o.get(o.site.href, { method: 'POST', headers: { 'content-type': 'application/json', ...(o.invite ? { authorization: `Bearer ${o.invite}` } : {}), ...(payment ? { [PAYMENT_HEADER]: payment } : {}) }, body: JSON.stringify(body), timeoutMs: payment ? 120_000 : 60_000 });
    } catch (e) {
      const cause = (e as { cause?: { code?: string } }).cause?.code;
      throw new SiteSaid(`${host} did not answer (${cause ?? (e as Error).message})`, 502);
    }
  };
  let r = await send();
  const tag = r.status === 402 ? r.headers.get(PRICE_HEADER) : null;
  if (tag && o.pay) {
    void r.body?.cancel().catch(() => undefined);
    const payment = await o.pay.sign(tag, o.site.href).catch((e: Error) => { throw new SiteSaid(`${host} was not paid: ${e.message}`, 402); });
    r = await send(payment);
  }
  if (r.ok) return r;
  const { error: said, holders, used, busy } = ((await r.json().catch(() => null)) ?? {}) as { error?: unknown; holders?: unknown; used?: unknown; busy?: unknown }, places = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x)) : []);
  throw new SiteSaid(typeof said === 'string' && said ? `${host}: ${plain(said).slice(0, 300)}${tag && !o.pay ? ` ${(o.names ?? TYPED).pay} pays it from your wallet` : ''}${holders === true && !o.names ? ' --holder <keypair.json> does both here' : ''}` : `${host} answered with status ${r.status}, so it may not be a site that takes questions`, r.status, Array.isArray(used) || Array.isArray(busy) ? { used: places(used), busy: places(busy) } : undefined);
}

/** Sends a sealed question, with a pass beside it as long as there are any. One the site has had already is let go of.
 * `more`: there is another node to seal it to, so the site need not wait long for one that is slow to begin. `takes`: how
 * many answers of a key go along. A picture takes several, and all of them go or none. */
async function carried(o: Through, sealed: unknown, more: boolean, takes = 1): Promise<{ r: Response; used: SentPass[] }> {
  // Another computer with the same key is asking with these: kept aside until this question is on its way.
  const aside: SentPass[] = [], back = (all: readonly SentPass[]) => { for (const p of all) o.pass!.back?.(p); };
  try {
    for (;;) {
      const used: SentPass[] = [];
      while (used.length < takes) {
        let p = o.pass?.next() ?? null;
        if (!p && !used.length && o.pass?.renew) {
          await o.pass.renew().catch((e: Error) => { throw new SiteSaid(e.message, 403); });
          p = o.pass.next();
        }
        if (!p) break;
        used.push(p);
      }
      if (takes > 1 && used.length < takes) {
        back(used);
        throw new SiteSaid(`a picture takes ${takes} answers of a key there, and this one has ${used.length || 'none'} left`, 403);
      }
      const [pass, ...and] = used;
      try {
        return { r: await post(o, { sealed, ...(more ? { more } : {}), ...(pass ? { pass } : {}), ...(and.length ? { and } : {}) }), used };
      } catch (e) {
        const again = e instanceof SiteSaid && (e.status === 409 || (e.status === BUSY && !!o.pass?.back && aside.length < MOST_BUSY));
        // Of several the site says which ones, by place. Of one there is nothing to say.
        const which = again ? (e.which ?? (used.length === 1 ? (e.status === BUSY ? { used: [], busy: [0] } : { used: [0], busy: [] }) : null)) : null;
        if (!which || !(which.used.length + which.busy.length)) { if (used.length) back(used); throw e; }
        for (const [i, p] of used.entries()) {
          if (which.used.includes(i)) { if (o.pass!.gone) o.pass!.gone(p); else o.pass!.spent(p); } else if (which.busy.includes(i)) aside.push(p); else back([p]);
        }
      }
    }
  } finally {
    if (aside.length) back(aside);
  }
}

/** The nodes a site names for a question, and how long a question and an answer it takes. `size`: the box the question
 * needs, asked about before anything is sealed, so the site names nodes with room for it. `only`: that node or none.
 * `not`: none of those, whatever the site names. */
export async function namedBy(o: Through, want: { model: string | null; size: number; only?: string; not?: readonly string[] }): Promise<{ longest: Longest; targets: Target[] }> {
  const offered = await (await post(o, want.only ? { to: want.model, node: want.only } : { to: want.model, ...(want.not?.length ? { not: want.not } : {}), ...(want.size > BOX_BYTES ? { bytes: want.size } : {}) })).json().catch(() => null);
  return { longest: readLongest(offered), targets: readTargets(offered).filter((n) => (!want.only || n.address === want.only) && !want.not?.includes(n.address)) };
}

/** The computers a site names for a picture. One that has no such thing would name some for words, so it has to say so. */
export async function namesDrawers(o: Through, paid = false): Promise<Target[]> {
  const offered = (await (await post(o, { to: null, draw: true, ...(paid ? { paid: true } : {}) })).json().catch(() => null)) as { draws?: unknown } | null;
  if (offered?.draws !== true) throw new SiteSaid(`${o.site.host} pays for answers in words, and not for pictures. Your own router has both`, 404);
  return readTargets(offered);
}

/** The key a question for this node may be sealed to, or in words why there is none. The site names the node and hands over
 * its key. This computer believes the signature on the key, and Solana about whose signature it has to be. */
export async function keyFor(o: Through, n: Target): Promise<{ key: Buffer; mlkem: Buffer | null; onChain: boolean } | string> {
  const wire = readWire(n, new PublicKey(Buffer.from(n.node, 'hex')));
  if (!wire) return `the key given for ${n.name} is not signed by that node, so nothing was sent to it`;
  let timer: NodeJS.Timeout | undefined;
  const listed = await Promise.race([o.listedKey(n.address).catch(() => undefined), new Promise<undefined>((go) => (timer = setTimeout(go, o.chainMs ?? CHAIN_MS, undefined)))]).finally(() => clearTimeout(timer));
  if (listed === null) return `${n.name} has no listing on Solana, so nothing was sent to it`;
  if (listed && !Buffer.from(listed).equals(Buffer.from(n.node, 'hex'))) return `the key given for ${n.name} is not the one in its listing on Solana, so nothing was sent to it`;
  return { key: Buffer.from(wire.key), mlkem: wire.mlkem, onChain: !!listed };
}

/** Seals one request to a node, has the site carry it there, and hands on every frame of the answer as it opens. Gives back
 * the bill, and what went wrong when something did. */
export async function askSealed(o: Through, n: Target, to: { key: Buffer; mlkem?: Buffer | null }, text: Buffer, hear: (opened: string) => void, more = false, takes = 1): Promise<{ paid: Bill | null; broke: string; charged: Charged | null; unsure: boolean; ofKey: boolean }> {
  const host = o.site.host, sealed = sealRequest(to.key, text, 'wire', to.mlkem), { epk, kem, box } = JSON.parse(sealed.body) as SealedBox;
  const { r, used } = await carried(o, { to: n.address, model: n.model, epk, ...(kem ? { kem } : {}), box }, more, takes);
  const charged = chargedIn(r.headers.get(RECEIPT_HEADER));
  // An answer that was paid for and comes without a receipt: the site could not find out whether the transfer is there.
  const unsure = !charged && !used.length && !!o.pay?.signed();
  if (charged || unsure) o.pay?.landed();
  let paid: Bill | null = null, broke = '';
  const events = lines(r.body!);
  for (;;) {
    const next = await nextWithin(events, o.silentMs ?? SILENT_MS).catch((e: Error) => { broke = `the answer broke off (${e.message})`; return null; });
    if (!next) { broke ||= `${host} went silent in the middle of the answer`; void r.body?.cancel().catch(() => undefined); break; }
    if (next.done) break;
    let e: Bill & { t?: string; d?: string; error?: unknown };
    try { e = JSON.parse(next.value); } catch { broke = `${host} sent something that is not an answer`; break; }
    if (e.t === 'box' && typeof e.d === 'string') {
      // A box that does not open is not from the node this was sealed to: nothing of it is shown.
      try { hear(decrypt(sealed.key, Buffer.from(e.d, 'base64')).toString('utf8')); } catch { broke = 'a piece of the answer did not open with this question\u2019s key, so the rest was not read'; void r.body?.cancel().catch(() => undefined); break; }
    } else if (e.t === 'paid') {
      paid = e;
      for (const p of used) o.pass!.spent(p);
    }
    else if (e.t === 'error') broke = plain(String(e.error ?? '')).slice(0, 200).replace(/\.$/, '') || 'the answer broke off';
  }
  if (!paid) for (const p of used) o.pass!.back?.(p);
  // The node was paid, so one answer of a key that was bought is gone, whatever was in it.
  return { paid, broke, charged, unsure, ofKey: !!paid && used[0]?.paid === true };
}

export type Picks = (bytes: number) => string;
/** The bytes asked for before it is known who answers: they fit the second box with a question and the turn before. */
const PICKED = 12_000;

export type SiteAsk = Through & {
  question: string;
  /** What came with the question and is asked about. When it is longer than the box, the parts closest to the question go.
   * As a function it picks them itself, and is told how many bytes there are. */
  attached?: string | Picks;
  /** Said to the model under the question, and not looked for in the file. */
  note?: string;
  model?: string | null;
  /** How long the model is to think first. Without it, as long as it does by itself. */
  effort?: Effort;
  /** The computer that heard the rest of a conversation, and what was said. It goes to that one and to no other. */
  past?: { /** Null when another computer takes the talk over: one of those that are not in `answered`. */ node: string | null; turns: Turn[] };
  /** The computers that have answered this question already. It goes to one that has not. */
  answered?: readonly string[];
  on?: (e: AskEvent) => void;
};

/** Why the question can't be asked of another computer, or null when it can. A conversation is not handed on: only its first
 * question can be asked again, while nothing else has been said. */
export const noOther = (o: { site: boolean; turns: readonly Turn[] }): string | null =>
  !o.site ? 'your own router picks a computer for every question. /another is for questions a site pays for, with --paid-by'
    : !o.turns.length ? 'ask something first'
      : o.turns.length > 1 ? 'only the computer that answered has heard this conversation, and it is not handed to another one. Ask in a new conversation' : null;

/** Asks through a site that pays. When a node does not answer, the question is sealed again, to the next one. Throws what
 * the person should read when none did. */
export async function askSite(o: SiteAsk): Promise<Answer> {
  const host = o.site.host, on = o.on ?? (() => {});
  const asks = o.note ? `${o.question}\n\n${o.note}` : o.question;
  const beside = typeof o.attached === 'function' ? o.attached(PICKED) : o.attached;
  holdWallet([asks, beside ?? '', ...(o.past?.turns ?? []).flatMap((t) => [t.q, t.a])], ' Take it out and ask again, or add --keep-names, and [key 1] goes in its place.');
  const most = BOXES.at(-1)!, whole = beside ? `${asks}\n\n${beside}` : asks, only = o.past?.node ? { only: o.past.node } : o.answered?.length ? { not: o.answered } : {};
  const name = o.model ?? 'x'.repeat(24), tooLong = !!o.attached && request(name, whole, [], USUAL.answer, o.effort).length > most;
  let size = tooLong ? most : boxed(name, whole, [], { ...USUAL, question: most }, Infinity, o.effort).text.length;
  let { longest, targets } = await namedBy(o, { model: o.model ?? null, size, ...only });
  // Parts of it fit the largest box the site carries, so that is the size its nodes need room for.
  if (o.attached && size > longest.question) ({ longest, targets } = await namedBy(o, { model: o.model ?? null, size: (size = longest.question), ...only }));
  if (size > longest.question) throw new Error(`${host} carries questions of up to ${count(longest.question)} bytes, and this one is longer. Your own router takes a question of any length`);
  let failed = o.past?.node ? 'the computer that heard the rest is not answering right now' : o.answered?.length ? 'no other computer that takes a sealed question is up right now' : 'no node that takes a sealed question is up right now. Try again in a minute';
  for (const [i, n] of targets.entries()) {
    const to = await keyFor(o, n);
    if (typeof to === 'string') { failed = to; continue; }
    let fits: ReturnType<typeof fitted>;
    try { fits = fitted(n.model, asks, o.attached, o.past?.turns, longest, roomIn(n.context), o.question, o.effort); } catch (e) { failed = `${n.name} was not asked: ${(e as Error).message}`; continue; }
    on({ t: 'asking', name: n.name, model: n.model, outside: n.outside, onChain: to.onChain, ...(fits.parts ? { parts: fits.parts } : {}) });
    let answer = '', raw = '', finish: string | null = null, mark: unknown;
    let asked: Awaited<ReturnType<typeof askSealed>>;
    try { asked = await askSealed(o, n, to, fits.text, (opened) => {
      const said = words(opened), d = plain(said.d);
      finish = said.finish ?? finish;
      mark ??= said.signed;
      raw += said.d;
      answer += d;
      if (d) on({ t: 'text', d });
    }, !o.past?.node && i < targets.length - 1); } catch (e) {
      // A site that charges says before the first word whether its node answers. Nothing is charged when it does not.
      if (!(e instanceof SiteSaid) || e.status !== 502 || !o.pay) throw e;
      failed = e.message.replace(/\.$/, '');
      continue;
    }
    const { paid, broke, charged, unsure, ofKey } = asked;
    if (paid && answer.trim()) {
      const outputTokens = tokensOf(paid.outputTokens), signed = mark ? await signatureOf(mark, n, raw, (JSON.parse(fits.text.toString('utf8')) as { messages: Said[] }).messages, ed25519Verify) : null;
      return { ...(signed ? { signed } : {}), answer, model: n.model, node: { name: n.name, address: n.address }, outside: n.outside, onChain: to.onChain, cost: costOfBill(paid), inputTokens: tokensOf(paid.inputTokens), outputTokens, cut: finish === 'length' || outputTokens >= longest.answer, answerTokens: longest.answer, dropped: fits.dropped, ...(fits.parts ? { parts: fits.parts } : {}), ...(charged ? { charged } : {}), ...(unsure ? { unsure: true as const } : {}) };
    }
    failed = broke || (paid ? 'the model spent its whole answer thinking and said nothing. Ask again with --effort low, or name another with --model' : 'the answer broke off');
    // The next node would take another answer of the key, so whoever paid for it decides.
    if (ofKey) throw new Error(`${failed}. It counts as one answer of your key`);
  }
  throw new Error(o.past?.node ? `${failed}. A follow-up goes to no other computer, so nothing else was asked` : failed);
}

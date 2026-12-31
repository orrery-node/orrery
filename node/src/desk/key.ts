// A key that is paid for in advance: one line of text, good for 50, 250 or 1,000 answers from a site that sells them
// (`orrery desk --charge 0.02 --prepaid`).
//   It looks like the API key everybody knows and works the other way round: the site never sees it. Whoever buys makes the
// key on their own computer, works one number for each answer out of it, blinds the numbers (RFC 9497, pass.js) and has the
// site sign them for one payment. Each question then travels with one of them, the blinding taken off. The site can tell
// that the answer was paid for. It cannot tell by whom, nor which other questions came with the same key.
//   All of it follows from the key, so on another computer the line is enough: it makes the same list again, and a site
// signs a list it was paid for whenever it is asked to. That it sees: whoever has a list signed again is the one who bought
// it. And one key signs for everybody. A site that signed each buyer's list with another one could tell them apart, so what
// it signs with is shown (`markOf`), for buyers to compare.
import { createHash, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import bs58 from 'bs58';
import type { Get } from '../ask.ts';
import { GIFT, giftIn, linkOf } from '../giftlink.ts';
import { writePrivate } from '../keys.ts';
import { privateAddress } from '../address.ts';
import { chargedIn, PAYMENT_HEADER, PRICE_HEADER, RECEIPT_HEADER, type Charged, type OnePayment } from '../x402.ts';
import { blind, unblind, type Blinded, type SentPass, type Signed } from './pass.js';

/** How many answers a key can hold. A few sizes for everybody, so what somebody bought says little about them. */
export const PACKS: readonly number[] = [50, 250, 1_000];
/** Signed so many at a time, each with a proof of its own, so a desk never stands still for long. */
export const AT_A_TIME = 50;
/** How many answers in a row may turn out to be used before a key counts as used up. */
const ENOUGH = 20;
const ORDER = 2n ** 252n + 27742317777372353535851937790883648493n;

/** `gift`: some answers of somebody's key instead of a whole one, as they came in a link. Nothing makes them again. */
export type PaidKey = { answers: number; seed: Buffer; host: string; gift?: SentPass[] };
/** A numbered part of the list as it travels, in base64. */
export type SentSigned = { elements: string[]; proof: string };
/** What a site says about its keys. `key`: what it signs with, the same for everybody. */
export type KeysSaid = { key: string; charge: string; packs: { answers: number; usd: string }[] };

const paidWith = (p: { i: string; o: string }): SentPass => ({ i: p.i, o: p.o, paid: true });
const webAt = (host: string): string => `${privateAddress(`http://${host}`) ? 'http' : 'https'}://${host}`;
export const giftOf = (passes: SentPass[], host: string): PaidKey => ({ answers: passes.length, seed: createHash('sha256').update(passes.map((p) => p.i).join(' ')).digest(), host, gift: passes });
export const keyLine = (k: PaidKey): string => (k.gift ? linkOf(k.gift, webAt(k.host)) : `ork-${k.answers}-${bs58.encode(k.seed)}-${k.host}`);
export const newKey = (host: string, answers: number): PaidKey => ({ answers, seed: randomBytes(32), host });
/** The key somebody typed or keeps in ORRERY_KEY. What is wrong with it is said without repeating it. */
export function keyFrom(typed: string | undefined, from = '--key'): PaidKey {
  const link = /^https?:\/\/([a-z0-9.\-:[\]]{1,253})\/gift(#gift=.*)$/i.exec(typed?.trim() ?? ''), given = link && giftIn(link[2]);
  if (link && !given) throw new Error(`${from}: a piece of this gift is missing. Copy the whole link: everything after ${GIFT} is part of it`);
  if (given) return giftOf(given.map(paidWith), link![1].toLowerCase());
  const m = /^ork-(\d{1,4})-([1-9A-HJ-NP-Za-km-z]{32,44})-([a-z0-9.\-:[\]]{1,253})$/i.exec(typed?.trim() ?? ''), seed = m ? Buffer.from(bs58.decode(m[2])) : null;
  if (!m || seed?.length !== 32 || !PACKS.includes(Number(m[1]))) throw new Error(`${from} takes a key that was paid for in advance, one line that begins with ork-, or the link of a gift. orrery key buy 50 --at <site> --pay <keypair.json> makes one`);
  return { answers: Number(m[1]), seed, host: m[3].toLowerCase() };
}
/** Where the site of a key is. One on this computer or in this house has no certificate, so it is asked without https. */
export const siteOf = (k: Pick<PaidKey, 'host'>): string => (privateAddress(`http://${k.host}`) ? `http://${k.host}` : k.host);
/** What a site signs with, short enough to read out: the same for everybody who buys there. */
export const markOf = (said: Pick<KeysSaid, 'key'>): string => Buffer.from(said.key, 'base64').toString('hex').slice(0, 16).replace(/(.{4})(?=.)/g, '$1 ');
/** What a key is filed under. It says nothing about the key. */
export const nameOf = (k: PaidKey): string => createHash('sha256').update('orrery/key-name/1').update(k.seed).update(k.host).digest('hex').slice(0, 16);

/** The list a key stands for, blinded: the same one every time, and another one for every site. */
export async function listOf(k: PaidKey): Promise<Blinded[]> {
  const root = Buffer.from(hkdfSync('sha256', k.seed, k.host, 'orrery/paid-key/1', 32)), out: Blinded[] = [];
  for (let i = 0; i < k.answers; i++) {
    const input = createHmac('sha256', root).update(`answer ${i}`).digest(), by = BigInt(`0x${createHmac('sha512', root).update(`blind ${i}`).digest('hex')}`);
    out.push(await blind(new Uint8Array(input), (by % (ORDER - 1n)) + 1n));
    if (i % AT_A_TIME === AT_A_TIME - 1) await new Promise((go) => setImmediate(go));
  }
  return out;
}

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const un = (s: unknown) => new Uint8Array(Buffer.from(typeof s === 'string' ? s : '', 'base64'));

/** Where a site sells keys, next to where it takes questions. */
export const sellsAt = (site: URL): string => new URL('key', site).href;

export async function keysAt(site: URL, get: Get): Promise<KeysSaid | null> {
  const r = await get(sellsAt(site), { method: 'GET', headers: {} } as unknown as Parameters<Get>[1]);
  const j = r.ok ? ((await r.json().catch(() => null)) as Partial<KeysSaid> | null) : null;
  const packs = (Array.isArray(j?.packs) ? j.packs : []).filter((p) => PACKS.includes(p?.answers) && typeof p.usd === 'string' && /^\d+(\.\d+)?$/.test(p.usd));
  return typeof j?.key === 'string' && un(j.key).length === 32 && typeof j.charge === 'string' && packs.length ? { key: j.key, charge: j.charge, packs } : null;
}

/** Has a site sign the list of a key, and pays for it when it was not paid for yet and `pay` is there. Gives back what goes
 * with each question. The signatures have to be made with the one key the site names to everybody. */
export async function signedFor(k: PaidKey, site: URL, said: Pick<KeysSaid, 'key'>, get: Get, pay?: OnePayment): Promise<{ passes: SentPass[]; charged: Charged | null }> {
  const mine = await listOf(k), body = JSON.stringify({ answers: k.answers, list: mine.map((b) => b64(b.element)) }), url = sellsAt(site);
  const send = (payment?: string) => get(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(payment ? { [PAYMENT_HEADER]: payment } : {}) }, body, timeoutMs: payment ? 240_000 : 60_000 });
  let r = await send();
  const tag = r.status === 402 ? r.headers.get(PRICE_HEADER) : null;
  if (tag && pay) {
    void r.body?.cancel().catch(() => undefined);
    r = await send(await pay.sign(tag, url));
  }
  const j = (await r.json().catch(() => null)) as { error?: unknown; signed?: unknown } | null;
  if (!r.ok) throw new Error(tag && !pay ? `${site.host} has not been paid for this key` : `${site.host}: ${typeof j?.error === 'string' ? j.error.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').slice(0, 300) : `it answered with status ${r.status}`}`);
  const parts = (Array.isArray(j?.signed) ? j.signed : []) as Partial<SentSigned>[], passes: SentPass[] = [];
  if (parts.length !== Math.ceil(k.answers / AT_A_TIME)) throw new Error(`${site.host} did not sign the whole list of this key`);
  for (const [i, p] of parts.entries()) {
    const s: Signed = { elements: (Array.isArray(p?.elements) ? p.elements : []).map(un), proof: un(p?.proof) };
    const part = await unblind(un(said.key), mine.slice(i * AT_A_TIME, (i + 1) * AT_A_TIME), s).catch(() => { throw new Error(`${site.host} signed this key with another key than the one it names to everybody, so what it signed is not used`); });
    passes.push(...part.map((x) => ({ i: b64(x.input), o: b64(x.output), paid: true as const })));
  }
  const charged = chargedIn(r.headers.get(RECEIPT_HEADER));
  if (pay?.signed()) pay.landed();
  return { passes, charged };
}

/** What is kept of a key on this computer. `passes` is null until the site has signed the list. `step`: this list came from
 * the site anew, and nobody here knows how much of it was used elsewhere. `behind`: how many at its end were skipped. */
export type KeptKey = { line: string; at: string; passes: SentPass[] | null; step?: number; behind?: number };

/** The keys kept on this computer, in a file only its owner can read. */
export class KeyShelf {
  constructor(private readonly path: string | null) {}
  private here: Record<string, KeptKey> = {};
  /** The file did not take the last change, so what is in memory is newer than what is in it. */
  private ahead = false;

  /** A file that is there and can't be read is said, and never taken for an empty one: the next change would write over
   * keys that were paid for. */
  all(): Record<string, KeptKey> {
    if (this.path === null || this.ahead) return this.here;
    let text: string;
    try { text = readFileSync(this.path, 'utf8'); } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      try { if (code !== 'ENOENT') statSync(this.path); else return this.here; } catch { return this.here; }
      throw new Error(`${this.path} keeps the keys you paid for, and it cannot be read (${code}). Make it yours again, or move it aside`);
    }
    try {
      const j = JSON.parse(text) as unknown;
      if (j && typeof j === 'object' && !Array.isArray(j)) return j as Record<string, KeptKey>;
    } catch { /* said below */ }
    throw new Error(`${this.path} keeps the keys you paid for, and it is not whole any more. Move it aside to begin a new one`);
  }
  get(k: PaidKey): KeptKey | null { return this.all()[nameOf(k)] ?? null; }
  /** Whether it is written down. A server with no disk goes on with what it has in memory, and asks the site again after a
   * restart. */
  keep(k: PaidKey, kept: KeptKey): boolean {
    this.here = { ...this.all(), [nameOf(k)]: kept };
    if (this.path === null) return false;
    try { writePrivate(this.path, `${JSON.stringify(this.here)}\n`); this.ahead = false; } catch { this.ahead = true; }
    return !this.ahead;
  }
  drop(k: PaidKey): void {
    const { [nameOf(k)]: _, ...rest } = this.all();
    this.here = rest;
    if (this.path !== null) writePrivate(this.path, `${JSON.stringify(rest)}\n`);
  }
}

/** The answers of one key, handed out one with each question. */
export class KeyBook {
  private readonly out = new Set<string>();
  private wrong = 0;
  private asking: Promise<void> | null = null;

  constructor(private readonly key: PaidKey, private readonly site: URL, private readonly get: Get, private readonly shelf: KeyShelf) {}

  /** Whether these are answers somebody gave away, and not a key of one's own. */
  get gift(): boolean { return this.key.gift !== undefined; }
  /** How many answers are left, as far as this computer knows. Null before it has the list. */
  left(): number | null { return this.shelf.get(this.key)?.passes?.length ?? null; }

  next(): SentPass | null {
    const p = this.wrong >= ENOUGH ? undefined : this.shelf.get(this.key)?.passes?.find((x) => !this.out.has(x.i));
    if (p) this.out.add(p.i);
    return p ?? null;
  }
  /** No answer came with it, so it is still good. */
  back(p: SentPass): void { this.out.delete(p.i); }
  /** An answer came with it. */
  spent(p: SentPass): void {
    this.wrong = 0;
    this.without(p, false);
  }
  /** The site says it was used before, on another computer or by a server that has forgotten. Answers are used from the
   * front, and nobody here knows how far that got, so until one is good a growing part of the list is put behind the rest. */
  gone(p: SentPass): void {
    this.wrong += 1;
    this.without(p, true);
  }
  private without(p: SentPass, gone: boolean): void {
    this.out.delete(p.i);
    const k = this.shelf.get(this.key);
    if (!k?.passes) return;
    let passes = k.passes.filter((x) => x.i !== p.i), step = gone ? (k.step ?? 1) : undefined, behind = k.step ? (k.behind ?? 0) : 0;
    if (step) {
      const ahead = passes.slice(0, Math.max(0, passes.length - behind)), over = ahead.splice(0, step).reverse();
      // The ones skipped last come first when the rest is used: the last answer that is still good is among them.
      passes = [...ahead, ...over, ...passes.slice(passes.length - behind)];
      behind += over.length;
      step = ahead.length ? step * 2 : undefined;
    }
    this.shelf.keep(this.key, { line: k.line, at: k.at, passes, ...(step ? { step, behind } : {}) });
  }

  /** So many answers for somebody else, off this key and written down as gone before anybody sees them. They come from the
   * end of what is known to be good, which another computer with the same key gets to last. */
  give(n: number): SentPass[] {
    const k = this.shelf.get(this.key), all = k?.passes ?? [], good = all.slice(0, all.length - (k?.step ? (k.behind ?? 0) : 0)).filter((p) => !this.out.has(p.i));
    if (good.length < n) throw new Error(`this key has ${good.length} answer${good.length === 1 ? '' : 's'} left to give, and ${n} were asked for`);
    const given = good.slice(-n), off = new Set(given.map((p) => p.i));
    if (!this.shelf.keep(this.key, { ...k!, passes: all.filter((p) => !off.has(p.i)) })) throw new Error('the file with your keys cannot be written, so nothing was taken off this key');
    return given;
  }

  /** Gets the list signed once more when this computer does not have it. Says so when nothing is left. */
  async renew(): Promise<void> {
    const left = this.shelf.get(this.key)?.passes, gift = this.key.gift;
    if (gift && !left) {
      this.shelf.keep(this.key, { line: keyLine(this.key), at: new Date().toISOString(), passes: gift });
      return;
    }
    if (left?.length && this.wrong < ENOUGH) throw new Error('the answers left on this key are all being asked for right now. Try again in a moment');
    if (left && gift) throw new Error(`the ${this.key.answers} answers of this gift are used, here or by somebody else with the same link`);
    if (left) throw new Error(`the ${this.key.answers.toLocaleString('en-US')} answers of this key are used. orrery key buy <50, 250 or 1000> --at ${this.key.host} --pay <keypair.json> makes a new one`);
    await (this.asking ??= (async () => {
      const said = await keysAt(this.site, this.get);
      if (!said) throw new Error(`${this.site.host} takes no keys that were paid for in advance right now`);
      const { passes } = await signedFor(this.key, this.site, said, this.get), had = this.shelf.get(this.key);
      this.shelf.keep(this.key, { line: keyLine(this.key), at: had?.at ?? new Date().toISOString(), passes, step: 1 });
    })().finally(() => { this.asking = null; }));
  }
}

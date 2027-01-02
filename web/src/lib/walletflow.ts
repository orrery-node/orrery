// Asking from your own wallet, the page's own steps between the wallet and the site: the channel it opened, kept in
// this browser so a reload picks it up, and one question at a time, paid from the page. The site carries the question,
// sealed, and the payment to the node; the key that signs stays in the browser. Nothing here imports a package beyond the page
// code next to it, so the tests run it as the page does.
import { newPageChannel, settle, type PageChannel } from './walletpay.ts';
import { askSealedTo } from './walletseal.ts';

export const SAVED_KEY = 'orrery.wallet.channel.v1';
export const DEPOSITS = [1_000_000n, 2_000_000n, 5_000_000n] as const;

export type HolderTier = { share: number; off: number };
export type Saved = {
  wallet: string;
  node: { address: string; name: string };
  model: string;
  channel: string;
  deposit: string;
  paid: string;
  usageHash: string;
  voucher: string | null;
  delivered: boolean;
  holderTiers: HolderTier[];
  price: { input: number; output: number };
  openedAt: number;
  tx: string | null;
  closingAt: number | null;
  closeTx: string | null;
};

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const UNITS = /^\d{1,20}$/;
const HEX32 = /^[0-9a-f]{64}$/;
const isTier = (t: unknown): t is HolderTier => !!t && typeof (t as HolderTier).share === 'number' && typeof (t as HolderTier).off === 'number';

/** A channel saved by this page, or null for anything that is not one (another version, a hand edit, nothing). */
export function readSaved(raw: string | null): Saved | null {
  if (!raw) return null;
  let s: Partial<Saved>;
  try {
    s = JSON.parse(raw) as Partial<Saved>;
  } catch {
    return null;
  }
  const ok = !!s && typeof s === 'object'
    && ADDRESS.test(String(s.wallet)) && ADDRESS.test(String(s.channel)) && !!s.node && ADDRESS.test(String(s.node.address)) && typeof s.node.name === 'string'
    && typeof s.model === 'string' && !!s.model && UNITS.test(String(s.deposit)) && UNITS.test(String(s.paid)) && BigInt(s.paid!) <= BigInt(s.deposit!)
    && HEX32.test(String(s.usageHash)) && (s.voucher === null || typeof s.voucher === 'string') && typeof s.delivered === 'boolean'
    && Array.isArray(s.holderTiers) && s.holderTiers.every(isTier) && !!s.price && typeof s.price.input === 'number' && typeof s.price.output === 'number'
    && typeof s.openedAt === 'number' && (s.tx === null || typeof s.tx === 'string')
    && (s.closingAt == null || (Number.isSafeInteger(s.closingAt) && s.closingAt > 0)) && (s.closeTx == null || typeof s.closeTx === 'string');
  return ok ? ({ ...s, closingAt: s.closingAt ?? null, closeTx: s.closeTx ?? null } as Saved) : null;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function loadSaved(store: Store | null): Saved | null {
  try {
    return readSaved(store?.getItem(SAVED_KEY) ?? null);
  } catch {
    return null;
  }
}
export function keepSaved(store: Store | null, s: Saved | null): boolean {
  try {
    if (s) store?.setItem(SAVED_KEY, JSON.stringify(s));
    else store?.removeItem(SAVED_KEY);
    return !!store;
  } catch {
    return false;
  }
}

/** What /api/wallet/open answered, kept as the page's channel: nothing paid yet. */
export function fromOpen(j: Record<string, unknown>, wallet: string, tx: string | null, now = Date.now()): Saved | null {
  const node = j.node as { address?: unknown; name?: unknown } | undefined;
  const price = j.price as { input?: unknown; output?: unknown } | undefined;
  return readSaved(JSON.stringify({
    wallet, node: { address: node?.address, name: node?.name }, model: j.model, channel: j.channel, deposit: j.deposit, paid: '0', usageHash: '0'.repeat(64),
    voucher: null, delivered: true, holderTiers: Array.isArray(j.holderTiers) ? j.holderTiers : [], price: { input: price?.input, output: price?.output }, openedAt: now, tx,
    closingAt: null, closeTx: null,
  }));
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

export function toChannel(s: Saved): PageChannel {
  return { ...newPageChannel(s.channel, s.node.address, BigInt(s.deposit)), cumulative: BigInt(s.paid), usageHash: unhex(s.usageHash), voucher: s.voucher };
}

/** Units of USDC (six decimals) as dollars, with as many places as the amount needs. */
export function usd(units: string | bigint): string {
  const n = BigInt(units);
  const whole = n / 1_000_000n;
  const frac = (n % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return `$${whole}${frac ? `.${frac.length < 2 ? frac.padEnd(2, '0') : frac}` : ''}`;
}

/** What a node takes off for $OREY holders, in words: "20% off from 0.1% of the supply, 35% off from 1%". */
export function holderWords(tiers: HolderTier[], ticker = '$OREY'): string | null {
  const t = tiers.filter((x) => x.off > 0).slice().sort((a, b) => a.share - b.share);
  if (!t.length) return null;
  const pct = (bps: number) => `${(bps / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
  return `${ticker} holders pay less here: ${t.map((x, i) => `${pct(x.off)} off from ${pct(x.share)}${i === 0 ? ' of the supply' : ''}`).join(', ')}.`;
}

export type Post = (path: string, body: Record<string, unknown>) => Promise<{ status: number; body: Record<string, unknown> }>;
export type Asked =
  | { ok: true; answer: string; cost: string; off: number; node: string; saved: Saved }
  | { ok: false; code: string | null; message: string; saved: Saved };

const text = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** Hands the node the page's latest payment if it has not taken it yet. */
export async function deliver(post: Post, s: Saved): Promise<Saved> {
  if (!s.voucher || s.delivered) return s;
  const r = await post('/api/wallet/voucher', { channel: s.channel, node: s.node.address, voucher: s.voucher }).catch(() => null);
  const paid = r?.status === 200 && typeof r.body.paid === 'string' && UNITS.test(r.body.paid) ? BigInt(r.body.paid) : -1n;
  return paid >= BigInt(s.paid) ? { ...s, delivered: true } : s;
}

/** One question, paid from the page: asks through the site, signs the payment for what the node billed, hands it over.
 * Right after opening it asks again while Solana confirms the channel; when the node says a payment is late it sends
 * the page's own latest payment again, and never signs for more than the answers it has a record of. */
export async function askAndPay(
  post: Post, saved: Saved, key: CryptoKey, prompt: string,
  o: {
    subtle?: SubtleCrypto; sleep?: (ms: number) => Promise<void>; waits?: number[];
    /** How the question gets to the node: sealed in this browser, unless whoever calls says otherwise. */
    ask?: (s: Saved, prompt: string) => ReturnType<Post>;
  } = {},
): Promise<Asked> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let s = await deliver(post, saved);
  const ask = () => (o.ask ? o.ask(s, prompt) : askSealedTo(post, s, prompt)).catch(() => ({ status: 0, body: { error: 'The question did not reach the site. Try again in a moment.' } as Record<string, unknown> }));
  let r = await ask();
  for (const ms of o.waits ?? [1_500, 3_000, 5_000]) {
    if (!(r.status === 404 && r.body.code === 'unknown_channel')) break;
    await sleep(ms);
    r = await ask();
  }
  if (r.status === 402 && r.body.code === 'payment_required') {
    const owed = typeof r.body.owed === 'string' && UNITS.test(r.body.owed) ? BigInt(r.body.owed) : null;
    if (owed === null || owed > BigInt(s.paid) || !s.voucher) {
      return {
        ok: false, code: 'payment_required', saved: s,
        message: owed !== null && owed > BigInt(s.paid)
          ? `${s.node.name} says ${usd(owed)} is owed, more than the ${usd(s.paid)} this page has paid for. The page signs only for answers it has a record of.`
          : `${s.node.name} is waiting for a payment this page cannot find.`,
      };
    }
    s = await deliver(post, { ...s, delivered: false });
    if (s.delivered) r = await ask();
  }
  if (r.status !== 200) {
    const code = text(r.body.code);
    const message = code === 'unknown_channel'
      ? 'Solana has not confirmed the channel yet. Ask again in a few seconds.'
      : text(r.body.error) ?? `Something went wrong (${r.status}).`;
    return { ok: false, code, message, saved: s };
  }
  const rec = r.body.record as { requestId?: unknown; model?: unknown; inputTokens?: unknown; outputTokens?: unknown; cost?: unknown } | undefined;
  if (!rec || typeof rec.requestId !== 'string' || typeof rec.model !== 'string' || typeof rec.inputTokens !== 'number' || typeof rec.outputTokens !== 'number' || typeof rec.cost !== 'string' || !UNITS.test(rec.cost)) {
    return { ok: false, code: 'no_record', message: `${s.node.name} answered without saying what it billed, so the page paid nothing.`, saved: s };
  }
  let c: PageChannel;
  try {
    c = await settle(toChannel(s), key, { requestId: rec.requestId, model: rec.model, inputTokens: rec.inputTokens, outputTokens: rec.outputTokens, cost: BigInt(rec.cost) }, o.subtle);
  } catch {
    return { ok: false, code: 'over_deposit', message: 'This answer costs more than the channel has left, so the page did not sign for it.', saved: s };
  }
  s = { ...s, paid: c.cumulative.toString(), usageHash: hex(c.usageHash), voucher: c.voucher, delivered: false };
  s = await deliver(post, s);
  return { ok: true, answer: typeof r.body.answer === 'string' ? r.body.answer : '', cost: rec.cost, off: typeof r.body.off === 'number' ? r.body.off : 0, node: text(r.body.node) ?? s.node.name, saved: s };
}

export type CloseStage = 'open' | 'waiting' | 'ready';

/** Seconds added to the page's own clock when it notes when a close can finish, so it never says earlier than Solana. */
export const CLOSE_MARGIN_SECS = 60;

/** Where a page channel is in closing: not started, the node's time to redeem, or ready to send the rest back. */
export function closeStage(s: Saved, nowMs = Date.now()): CloseStage {
  if (s.closingAt === null) return 'open';
  return nowMs >= s.closingAt * 1000 ? 'ready' : 'waiting';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A moment in UTC the way the page says it: "01:23 UTC, Dec 11". */
export function utcWords(secs: number): string {
  const d = new Date(secs * 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** What comes back to the wallet when the channel closes: the deposit less what the node redeems, which is at most what
 * the page signed. */
export function restWords(s: Saved): string {
  const deposit = BigInt(s.deposit);
  const paid = BigInt(s.paid);
  if (paid === 0n) return `All ${usd(deposit)} comes back to the wallet that opened it.`;
  return `At least ${usd(deposit - paid)} of the ${usd(deposit)} comes back to the wallet that opened it. The node can redeem no more than the ${usd(paid)} the page signed.`;
}

export type Sign = (transaction: string) => Promise<string>;
export type Closing = { ok: true; tx: string | null; saved: Saved | null; byNode?: boolean } | { ok: false; message: string; saved: Saved };

/** Whether a close that failed failed because the channel is no longer on Solana: the node finished the close itself after
 * the grace period, and the rest is already back in the wallet. */
export function closedAlready(message: string): boolean {
  return /AccountNotInitialized|custom program error: 0xbc4\b|\b3012\b/.test(message);
}

const closeBody = (s: Saved, step: 'start' | 'finish') => ({ wallet: s.wallet, channel: s.channel, node: s.node.address, step });
const sent = async (sign: Sign, transaction: string, who: string): Promise<string | Error> => {
  try {
    return await sign(transaction);
  } catch (e) {
    const raw = e instanceof Error && e.message ? e.message : String(e);
    const logs = (e as { logs?: unknown }).logs;
    return Object.assign(new Error(`${who} did not send the close: ${raw.slice(0, 160)}`), { raw: `${raw} ${Array.isArray(logs) ? logs.join(' ') : ''}` });
  }
};

/** Starts closing: hands the node the page's latest payment first, then has the wallet send the transaction that starts
 * the close. The node keeps the program's grace period to redeem; the page notes until when, by its own clock after the
 * wallet sent it, plus a margin. */
export async function closeStart(post: Post, saved: Saved, sign: Sign, o: { who?: string; now?: () => number } = {}): Promise<Closing> {
  if (saved.closingAt !== null) return { ok: false, message: 'This channel is already closing.', saved };
  const s = await deliver(post, saved);
  const r = await post('/api/wallet/close', closeBody(s, 'start')).catch(() => null);
  const grace = r?.body.graceSecs;
  if (!r || r.status !== 200 || typeof r.body.transaction !== 'string' || typeof grace !== 'number' || !Number.isSafeInteger(grace) || grace <= 0) {
    return { ok: false, message: text(r?.body.error) ?? 'The site could not put the close together. Try again in a moment.', saved: s };
  }
  const tx = await sent(sign, r.body.transaction, o.who ?? 'The wallet');
  if (tx instanceof Error) return { ok: false, message: tx.message, saved: s };
  const at = Math.ceil((o.now ?? Date.now)() / 1000) + grace + CLOSE_MARGIN_SECS;
  return { ok: true, tx, saved: { ...s, closingAt: at, closeTx: tx } };
}

/** Finishes closing once the node's time is up: the wallet sends the close that returns the rest of the deposit. The
 * page forgets the channel after it. */
export async function closeFinish(post: Post, s: Saved, sign: Sign, o: { who?: string; nowMs?: number } = {}): Promise<Closing> {
  const stage = closeStage(s, o.nowMs);
  if (stage === 'open') return { ok: false, message: 'Start closing the channel first.', saved: s };
  if (stage === 'waiting') return { ok: false, message: `${s.node.name} has until ${utcWords(s.closingAt!)} to redeem. Take the rest back after that.`, saved: s };
  const r = await post('/api/wallet/close', closeBody(s, 'finish')).catch(() => null);
  if (!r || r.status !== 200 || typeof r.body.transaction !== 'string') {
    return { ok: false, message: text(r?.body.error) ?? 'The site could not put the close together. Try again in a moment.', saved: s };
  }
  const tx = await sent(sign, r.body.transaction, o.who ?? 'The wallet');
  if (tx instanceof Error) {
    if (closedAlready((tx as Error & { raw?: string }).raw ?? tx.message)) return { ok: true, tx: null, saved: null, byNode: true };
    return { ok: false, message: tx.message, saved: s };
  }
  return { ok: true, tx, saved: null };
}

/** Where the page keeps its session keys: the browser's own key store, as CryptoKey objects it cannot export. */
export function keyStore(idb: IDBFactory | undefined | null) {
  const open = () => new Promise<IDBDatabase>((res, rej) => {
    const q = idb!.open('orrery-wallet', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('keys');
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
  const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    try {
      return await new Promise<T>((res, rej) => {
        const q = f(db.transaction('keys', mode).objectStore('keys'));
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
      });
    } finally {
      db.close();
    }
  };
  return {
    async get(channel: string): Promise<CryptoKey | null> {
      if (!idb) return null;
      try {
        return ((await run('readonly', (s) => s.get(channel))) as CryptoKey | undefined) ?? null;
      } catch {
        return null;
      }
    },
    async put(channel: string, key: CryptoKey): Promise<boolean> {
      if (!idb) return false;
      try {
        await run('readwrite', (s) => s.put(key, channel));
        return true;
      } catch {
        return false;
      }
    },
    async drop(channel: string): Promise<void> {
      if (!idb) return;
      try {
        await run('readwrite', (s) => s.delete(channel));
      } catch {
        return;
      }
    },
  };
}

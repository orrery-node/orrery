// Asking from your own wallet, the page's own steps between the wallet and the site: the channel it opened, kept in
// this browser so a reload picks it up, and one question at a time, paid from the page. The site carries the question
// and the payment to the node; the key that signs stays in the browser. Nothing here imports a package beyond the page
// code next to it, so the tests run it as the page does.
import { newPageChannel, settle, type PageChannel } from './walletpay.ts';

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
    && typeof s.openedAt === 'number' && (s.tx === null || typeof s.tx === 'string');
  return ok ? (s as Saved) : null;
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
  o: { subtle?: SubtleCrypto; sleep?: (ms: number) => Promise<void>; waits?: number[] } = {},
): Promise<Asked> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let s = await deliver(post, saved);
  const body = { channel: s.channel, node: s.node.address, model: s.model, prompt };
  const ask = () => post('/api/wallet/ask', body).catch(() => ({ status: 0, body: { error: 'The question did not reach the site. Try again in a moment.' } as Record<string, unknown> }));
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

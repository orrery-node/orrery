// Buying answers in advance from the page, with the wallet in this browser: the same key `orrery key buy` makes (the
// package's src/desk/key.ts), to the letter, so a key bought here works in a terminal, on a server and in a program.
//   The browser makes the key, works a number for each answer out of it, blinds the numbers and has the site sign them for
// one payment. The site is sent the blinded numbers and the payment, and never the key. The wallet signs one transfer of
// USDC to the desk and nothing else. A wallet with some SOL pays the network fee too and is then the only one to sign. For
// one without, the desk pays it. What the wallet holds is looked up before it is asked, so it isn't asked for what would fail.
import { ed25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { dropList } from './allowance.ts';
import { blind, unblind, type Blinded } from './blindpass.ts';
import type { SentPass } from './holderday.ts';
import { base58, fromBase58, SOLANA_MAINNET, type StandardWallet, type WalletAccount } from './walletpay.ts';

export type Pack = { answers: number; usd: string };
export type OnSale = { key: string; charge: string; packs: Pack[]; /** What its answers can come from right now. */ models?: string[]; /** How many of its answers a picture takes, when it can draw. */ picture?: number };
export type NewKey = { line: string; answers: number };

const AT_A_TIME = 50, ORDER = 2n ** 252n + 27742317777372353535851937790883648493n;
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const COMPUTE = 'ComputeBudget111111111111111111111111111111', MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';

const utf8 = (s: string) => new TextEncoder().encode(s);
const join = (...parts: ArrayLike<number>[]) => Uint8Array.from(parts.flatMap((p) => Array.from(p)));
const b64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));
const un = (s: unknown) => { try { return Uint8Array.from(atob(String(s)), (c) => c.charCodeAt(0)); } catch { return new Uint8Array(); } };

/** A key for so many answers at one site, made here. */
export const newKey = (host: string, answers: number, seed: Uint8Array = crypto.getRandomValues(new Uint8Array(32))): NewKey => ({ line: `ork-${answers}-${base58(seed)}-${host}`, answers });

/** The key somebody pasted, when it is one for this site. What is wrong with it is said without repeating it. */
export function keyIn(text: string, host: string): NewKey {
  const m = /^ork-(50|250|1000)-([1-9A-HJ-NP-Za-km-z]{32,44})-([a-z0-9.\-:[\]]{1,253})$/i.exec(text.trim());
  let seed = 0;
  try { seed = m ? fromBase58(m[2]).length : 0; } catch { /* not one */ }
  if (!m || seed !== 32) throw new Error('That is not a key. A key is one line that begins with ork-.');
  if (m[3].toLowerCase() !== host) throw new Error(`That key is for ${m[3].toLowerCase()}, and not for ${host}.`);
  return { line: `ork-${m[1]}-${m[2]}-${host}`, answers: Number(m[1]) };
}

/** The list a key stands for, blinded. The page gets a turn after every few, so it stays alive while a long one is made. */
export async function listOf(k: NewKey): Promise<Blinded[]> {
  const [, , seed, ...host] = k.line.split('-'), root = hkdf(sha256, fromBase58(seed), utf8(host.join('-')), utf8('orrery/paid-key/1'), 32), out: Blinded[] = [];
  for (let i = 0; i < k.answers; i++) {
    const wide = hmac(sha512, root, utf8(`blind ${i}`)), by = BigInt(`0x${Array.from(wide, (x) => x.toString(16).padStart(2, '0')).join('')}`);
    out.push(blind(hmac(sha256, root, utf8(`answer ${i}`)), (by % (ORDER - 1n)) + 1n));
    if (i % 10 === 9) await new Promise((go) => setTimeout(go));
  }
  return out;
}

/** Whether 32 bytes are a point on the curve. The address of an account a program holds never is. */
const onCurve = (b: Uint8Array): boolean => { try { ed25519.Point.fromBytes(b); return true; } catch { return false; } };
/** The account in which a wallet keeps a token. */
export function tokenAccount(owner: string, mint: string = USDC): string {
  for (let bump = 255; bump >= 0; bump--) {
    const at = sha256(join(fromBase58(owner), fromBase58(TOKEN), fromBase58(mint), [bump], fromBase58(ATA), utf8('ProgramDerivedAddress')));
    if (!onCurve(at)) return base58(at);
  }
  throw new Error('there is no such account');
}

type Terms = { scheme: 'exact'; network: string; amount: string; asset: string; payTo: string; extra: { feePayer: string; recentBlockhash?: string } };
const address = (v: unknown): v is string => { try { return typeof v === 'string' && fromBase58(v).length === 32; } catch { return false; } };

/** What the site asks for, when it is what the page showed: that much USDC on Solana and no more. */
export function termsIn(header: string | null, usd: string, mint: string = USDC): Terms {
  let all: Partial<Terms>[] = [];
  try { all = (JSON.parse(new TextDecoder().decode(un(header))) as { accepts: Partial<Terms>[] }).accepts; } catch { /* nothing in it */ }
  const t = (Array.isArray(all) ? all : []).find((x) => x?.scheme === 'exact' && x.network?.startsWith('solana:') && x.asset === mint);
  if (!t || !address(t.payTo) || !address(t.extra?.feePayer) || !address(t.extra.recentBlockhash) || !/^[1-9]\d{0,15}$/.test(t.amount ?? '')) throw new Error('The site named no price this page can pay. Nothing was charged.');
  if (BigInt(t.amount!) > BigInt(Math.round(Number(usd) * 1e6))) throw new Error('The site asked for more than this page showed. Nothing was signed.');
  return t as Terms;
}

/** What the transfer may use of the network. It takes some 18,000 with its memo, and a wallet adds checks of its own to what
 * it signs, which use the rest. The price is the least there is, so more room costs nothing. */
const COMPUTE_UNITS = 100_000n;
/** The transfer for the wallet to sign: so much USDC to the desk, and a memo of its own. */
export function transferFor(t: Terms, payer: string, nonce: Uint8Array = crypto.getRandomValues(new Uint8Array(16))): Uint8Array {
  if (payer === t.payTo) throw new Error('This wallet is the one the site is paid into.');
  // A wallet with SOL pays the fee itself and is the only one to sign. Otherwise the desk pays it and stands first.
  const alone = payer === t.extra.feePayer, me = alone ? 0 : 1, keys = [...(alone ? [] : [t.extra.feePayer]), payer, tokenAccount(payer, t.asset), tokenAccount(t.payTo, t.asset), t.asset, TOKEN, COMPUTE, MEMO];
  const le = (n: bigint, bytes: number) => Array.from({ length: bytes }, (_, i) => Number((n >> BigInt(8 * i)) & 255n)), memo = utf8(Array.from(nonce, (x) => x.toString(16).padStart(2, '0')).join(''));
  const ix = (program: number, accounts: number[], data: ArrayLike<number>) => join([program, accounts.length], accounts, [data.length], data);
  const message = join(
    // Version 0. How many sign, how many of those are not written to, and how many others are not.
    [0x80, me + 1, me, 4, keys.length], ...keys.map(fromBase58), fromBase58(t.extra.recentBlockhash!),
    [4], ix(me + 5, [], [2, ...le(COMPUTE_UNITS, 4)]), ix(me + 5, [], [3, ...le(1n, 8)]), ix(me + 4, [me + 1, me + 3, me + 2, me], [12, ...le(BigInt(t.amount), 8), 6]), ix(me + 6, [], memo),
    [0],
  );
  return join([me + 1], new Uint8Array(64 * (me + 1)), message);
}

type SignFeature = { signTransaction(...inputs: { account: WalletAccount; transaction: Uint8Array; chain: string }[]): Promise<{ signedTransaction: Uint8Array }[]> };
/** A wallet that signs a transaction and gives it back, for the desk to sign and send. */
export const canBuy = (w: StandardWallet): boolean => 'solana:signTransaction' in w.features;
export async function signOnly(w: StandardWallet, account: WalletAccount, transaction: Uint8Array): Promise<Uint8Array> {
  const [out] = await (w.features['solana:signTransaction'] as SignFeature).signTransaction({ account, transaction, chain: SOLANA_MAINNET });
  return out.signedTransaction;
}

/** The site says that a key was not paid for. Only then may a page put one away. */
export class NotPaid extends Error {}
export type Step = 'making' | 'signing' | 'paying' | 'checking';
type Get = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;
/** `passes`: the list of the key, signed, as each travels with a question. */
export type Bought = { usd: string | null; transaction: string | null; passes: SentPass[] };

/** Has the list of a key signed, and pays for it when it was not paid for yet. What the site signed is checked against the
 * one key it names to everybody, so it cannot have marked this buyer's. */
export async function buy(k: NewKey, sale: OnSale, get: Get, pay: { address: string; sign(tx: Uint8Array): Promise<Uint8Array> } | null, on: (s: Step) => void = () => undefined, mint: string = USDC): Promise<Bought> {
  const pack = sale.packs.find((p) => p.answers === k.answers), url = '/api/key';
  if (!pack) throw new Error('There is no key of that size here.');
  on('making');
  // Which wallet would pay goes along with the first one, so that a wallet is not asked for what it doesn't hold.
  const mine = await listOf(k), wants = { answers: k.answers, list: mine.map((b) => b64(b.element)) }, body = JSON.stringify(wants), asks = JSON.stringify({ ...wants, ...(pay ? { from: pay.address } : {}) });
  const send = (payment?: string) => get(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(payment ? { 'payment-signature': payment } : {}) }, body: payment ? body : asks });
  let r = await send();
  if (r.status === 402 && !pay) throw new NotPaid('That key was never paid for, so nothing was taken and it was put away.');
  if (r.status === 402 && pay) {
    const terms = termsIn(r.headers.get('payment-required'), pack.usd, mint);
    on('signing');
    const signed = await pay.sign(transferFor(terms, pay.address));
    on('paying');
    r = await send(btoa(JSON.stringify({ x402Version: 2, resource: { url, description: '', mimeType: '' }, accepted: terms, payload: { transaction: b64(signed) } })));
  }
  const j = (await r.json().catch(() => null)) as { error?: unknown; signed?: { elements?: unknown[]; proof?: unknown }[] } | null;
  const why = typeof j?.error === 'string' ? j.error.slice(0, 300) : `Something went wrong (${r.status}).`;
  // Asked to pay once more: the payment was turned away or failed, so this key is nobody's and the next try makes its own.
  if (r.status === 402) throw new NotPaid(why);
  if (!r.ok) throw new Error(why);
  on('checking');
  const parts = Array.isArray(j?.signed) ? j.signed : [], passes: SentPass[] = [];
  if (parts.length !== Math.ceil(k.answers / AT_A_TIME)) throw new Error('The site did not sign the whole key. Ask for it again: it is not paid for twice.');
  for (const [i, p] of parts.entries()) {
    try { passes.push(...unblind(un(sale.key), mine.slice(i * AT_A_TIME, (i + 1) * AT_A_TIME), { elements: (p.elements ?? []).map(un), proof: un(p.proof) }).map((x) => ({ i: b64(x.input), o: b64(x.output) }))); } catch { throw new Error('The site signed this key with another one than it names to everybody, so it could tell yours apart. Don\u2019t use it.'); }
    await new Promise((go) => setTimeout(go));
  }
  try {
    const paid = JSON.parse(atob(r.headers.get('payment-response') ?? '')) as { transaction?: unknown; amount?: unknown };
    return { usd: pack.usd, transaction: typeof paid.transaction === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(paid.transaction) ? paid.transaction : null, passes };
  } catch {
    return { usd: null, transaction: null, passes };
  }
}

/** What a site signs with, short enough to read out: the same for everybody who buys there, so two buyers can compare. */
export const markOf = (sale: Pick<OnSale, 'key'>): string => Array.from(un(sale.key).slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('').replace(/(.{4})(?=.)/g, '$1 ');

/** Where they are written down. The page listens to it, for what another tab does. */
export const KEPT = 'orrery.keys/1';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** A key is written down in this browser before its wallet signs, and stays until its owner says they have it: closing the
 * page at the wrong moment loses nothing. Each by its own line, so two tabs that buy at once keep both. */
export type Kept = NewKey & { paid: boolean; transaction?: string | null };
export const keptKeys = (store: Store | null): Kept[] => {
  try {
    const all = JSON.parse(store?.getItem(KEPT) ?? '[]') as unknown;
    return (Array.isArray(all) ? (all as Kept[]) : []).filter((k) => typeof k?.line === 'string' && /^ork-\d+-/.test(k.line) && Number.isInteger(k.answers));
  } catch {
    return [];
  }
};
const write = (store: Store | null, all: Kept[]) => { try { if (all.length) store?.setItem(KEPT, JSON.stringify(all)); else store?.removeItem(KEPT); } catch { /* the page still shows it */ } };
export const keepKey = (store: Store | null, k: Kept): void => {
  const all = keptKeys(store);
  write(store, all.some((x) => x.line === k.line) ? all.map((x) => (x.line === k.line ? k : x)) : [...all, k]);
};
/** Forgets a key here, and the answers that were signed for it. */
export const dropKey = (store: Store | null, line: string): void => { write(store, keptKeys(store).filter((k) => k.line !== line)); dropList(store, line); };

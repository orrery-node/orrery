// A holder check any app on Orrery can use: POST /orrery/holder-check on the router. The wallet signs
//   orrery-holder-check|<app>|<time in ms>
// with its own key, the same kind of proof routers show each other's relays; the router checks the signature, that the
// time is within two minutes, and the wallet's $OREY on chain, read through the holder cache it already keeps. The app
// names itself in what is signed, so a proof made for one app does not open another.
import bs58 from 'bs58';
import { ed25519Verify } from '../keys.ts';
import { sharePct, type Standing } from '../holder.ts';

export const HOLDER_CHECK_WINDOW_MS = 120_000;
/** The share of the supply a wallet holds to count, unless the app asks for more: 0.01%, as the holder lanes. */
export const HOLDER_CHECK_MIN_BP = 1;
/** An app's name as signed: 1 to 64 letters, digits, dots, dashes or underscores. */
export const HOLDER_CHECK_APP = /^[A-Za-z0-9._-]{1,64}$/;

/** How many apps the router counts by name; a check from an app past these still counts in the totals. */
export const HOLDER_CHECK_APPS_KEPT = 100;
/** How many wallets the router has not read yet it answers holder checks for in a minute. */
export const HOLDER_CHECK_NEW_PER_MIN = 120;

export type HolderCheckApp = { app: string; answered: number; holders: number };

export type HolderCheck = { wallet: string; app: string; at: number; signature: string; minShareBp: number };
export type HolderCheckAnswer = { wallet: string; app: string; holder: boolean; share: string; needs: string; readAt?: string };

export function holderCheckMessage(app: string, at: number): Uint8Array {
  return new TextEncoder().encode(`orrery-holder-check|${app}|${at}`);
}

/** A check as sent, or what is wrong with it: 400 for a body that is not a check, 401 for a proof that does not hold. */
export function readHolderCheck(b: Record<string, unknown>, now = Date.now()): { check: HolderCheck } | { status: 400 | 401; code: string; message: string } {
  const bad = (message: string) => ({ status: 400 as const, code: 'bad_request', message });
  const { wallet, app, at, signature } = b;
  const minShareBp = b.minShareBp ?? HOLDER_CHECK_MIN_BP;
  let key: Uint8Array;
  try {
    key = typeof wallet === 'string' ? bs58.decode(wallet) : new Uint8Array();
  } catch {
    key = new Uint8Array();
  }
  if (key.length !== 32) return bad('wallet is the address of the wallet that signed (base58)');
  if (typeof app !== 'string' || !HOLDER_CHECK_APP.test(app)) return bad('app is your app’s name as signed: 1 to 64 letters, digits, dots, dashes or underscores');
  if (!Number.isSafeInteger(at)) return bad('at is the time signed, in milliseconds since 1970 (UTC)');
  const sig = typeof signature === 'string' && /^[A-Za-z0-9_-]+$/.test(signature) ? Buffer.from(signature, 'base64url') : Buffer.alloc(0);
  if (sig.length !== 64) return bad('signature is the wallet’s ed25519 signature over orrery-holder-check|<app>|<at>, in base64url');
  if (!Number.isSafeInteger(minShareBp) || (minShareBp as number) < 1 || (minShareBp as number) > 10_000) return bad('minShareBp is the share of the supply to hold, in basis points from 1 to 10000');
  if (Math.abs(now - (at as number)) > HOLDER_CHECK_WINDOW_MS) return { status: 401, code: 'bad_proof', message: 'the signed time is more than two minutes from now; sign a new one' };
  if (!ed25519Verify(key, holderCheckMessage(app, at as number), sig)) return { status: 401, code: 'bad_proof', message: `the signature is not this wallet’s over orrery-holder-check|${app}|${at}` };
  return { check: { wallet: wallet as string, app, at: at as number, signature: signature as string, minShareBp: minShareBp as number } };
}

/** Whether the wallet holds at least the share asked for, from what the chain says it holds. */
export function holderCheckAnswer(c: HolderCheck, s: Standing | null, readAt?: number | null): HolderCheckAnswer {
  const holder = !!s && s.supply > 0n && s.balance > 0n && s.balance * 10_000n >= s.supply * BigInt(c.minShareBp);
  return { wallet: c.wallet, app: c.app, holder, share: s ? sharePct(s) : '0%', needs: `${c.minShareBp / 100}%`, ...(s && readAt ? { readAt: new Date(readAt).toISOString() } : {}) };
}

/** Counts one answered check under its app's name, unless the router already counts as many apps as it keeps. */
export function countHolderCheck(byApp: Map<string, { answered: number; holders: number }>, app: string, holder: boolean): void {
  const was = byApp.get(app);
  if (!was && byApp.size >= HOLDER_CHECK_APPS_KEPT) return;
  const n = was ?? { answered: 0, holders: 0 };
  n.answered += 1;
  if (holder) n.holders += 1;
  byApp.set(app, n);
}

/** The apps that asked for holder checks, the busiest first, then by name. */
export function holderCheckApps(byApp: Map<string, { answered: number; holders: number }>): HolderCheckApp[] {
  return [...byApp].map(([app, n]) => ({ app, answered: n.answered, holders: n.holders })).sort((a, b) => b.answered - a.answered || (a.app < b.app ? -1 : a.app > b.app ? 1 : 0));
}

/** A share of the supply given in percent ("0.5" or "0.5%"), in basis points; null unless it is a whole number of
 * basis points from 0.01% to 100%. */
export function minShareBpOf(v: string): number | null {
  const n = Number(String(v).trim().replace(/%$/, ''));
  if (!Number.isFinite(n)) return null;
  const bp = Math.round(n * 100);
  return bp >= 1 && bp <= 10_000 && Math.abs(n * 100 - bp) < 1e-9 ? bp : null;
}

/** What `orrery holder-check` prints: the router's answer for this wallet and app, when the router read the wallet on
 * chain, and the two calls an app makes for the same answer. */
export function holderCheckText(a: HolderCheckAnswer, ticker: string, now = Date.now()): string {
  const who = a.wallet.length > 12 ? `${a.wallet.slice(0, 4)}\u2026${a.wallet.slice(-4)}` : a.wallet;
  const readAt = a.readAt ? Date.parse(a.readAt) : NaN;
  return [
    `${a.app}: ${who} holds ${a.share} of $${ticker}'s supply, ${a.holder ? 'a holder' : 'not a holder'} (this check needs ${a.needs}).`,
    ...(Number.isFinite(readAt) ? [`The router read this wallet's $${ticker} on chain at ${a.readAt!.slice(11, 19)} UTC, ${Math.max(0, Math.round((now - readAt) / 1000))} s before this answer, and answers from what it read until it reads again.`] : []),
    `An app gets the same answer with two calls from orrery-node: holderCheckProof(wallet, '${a.app}'), signed by the user's wallet, then checkHolder(routerUrl, proof).`,
  ].join('\n');
}

/** Holder checks for wallets the router has not read yet, counted a minute at a time: each one is a read on chain. */
export class NewWalletBudget {
  private start = -Infinity;
  private used = 0;
  constructor(readonly perMin = HOLDER_CHECK_NEW_PER_MIN) {}

  /** Takes one new wallet from this minute, or says in how many seconds the next minute starts. */
  take(now = Date.now()): { ok: true } | { ok: false; retryAfterS: number } {
    if (now - this.start >= 60_000) {
      this.start = now;
      this.used = 0;
    }
    if (this.used >= this.perMin) return { ok: false, retryAfterS: Math.max(1, Math.ceil((this.start + 60_000 - now) / 1000)) };
    this.used += 1;
    return { ok: true };
  }
}

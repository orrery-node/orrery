// Server only. The one HolderDay of this server. It is open when HOLDER_DAY_USD says how many dollars a day this site
// pays for holders' answers, and there is a demo wallet to pay them from.
import { createHash } from 'node:crypto';
import { HolderDay } from './holderday';

const held = globalThis as { __orreryHolders?: HolderDay | null };

/** Dollars a day as written, in millionths; nothing at all for anything that is not an amount up to $100. */
export function unitsOf(v: string | undefined): bigint {
  const n = Number(v);
  return v && Number.isFinite(n) && n > 0 && n <= 100 ? BigInt(Math.round(n * 1e6)) : 0n;
}

/** The secret comes from the demo wallet's key, so a server that starts again goes on with the same key for the day. */
export function holders(walletKey: Uint8Array | null): HolderDay | null {
  if (held.__orreryHolders === undefined) {
    const cap = unitsOf(process.env.HOLDER_DAY_USD);
    held.__orreryHolders = cap && walletKey ? new HolderDay(createHash('sha256').update('orrery-holder-pass/1').update(Buffer.from(walletKey)).digest(), cap) : null;
  }
  return held.__orreryHolders;
}

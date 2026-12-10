// Book the GPU before the job: a $OREY holder's router asks a node that keeps holders' places (keepPlaceSecs) to hold a
// free slot for it before the first step, so that step goes straight in. The router signs the booking with the channel's
// session key, the same key that signs its vouchers, so nobody can book in another wallet's name; the time in it keeps
// an old booking from being sent again.
import { PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import { ed25519Verify, type Sign } from '../keys.ts';

export const BOOK_PREFIX = Buffer.from('orrery/book/1');

/** How far a booking's time may be from the node's clock, either way, in seconds. */
export const BOOK_FRESH_SECS = 30;

export type Booking = { channel: string; at: number; signature: string };

/** The bytes a router's session key signs to book a slot: the prefix, the channel, the node's listing, and the time. */
export function bookMessage(channel: PublicKey, provider: PublicKey, at: number): Buffer {
  const t = Buffer.alloc(8);
  t.writeBigUInt64LE(BigInt(at));
  return Buffer.concat([BOOK_PREFIX, channel.toBuffer(), provider.toBuffer(), t]);
}

/** A booking for this channel at this node, signed now (or at `at`, seconds). */
export function signBooking(sign: Sign, channel: PublicKey, provider: PublicKey, at = Math.floor(Date.now() / 1000)): Booking {
  return { channel: channel.toBase58(), at, signature: bs58.encode(sign(bookMessage(channel, provider, at))) };
}

/** Why a booking cannot be taken, or null when it can: signed by the channel's session key for this node, its time
 * within BOOK_FRESH_SECS of `now`, and later than the last booking this node took from the channel (`lastAt`). */
export function bookingProblem(b: Booking, sessionKey: PublicKey, provider: PublicKey, now: number, lastAt?: number): string | null {
  if (!Number.isSafeInteger(b.at) || b.at < 0) return 'a booking carries its time in whole seconds';
  let sig: Uint8Array;
  try {
    sig = bs58.decode(b.signature);
  } catch {
    return 'the booking signature is not base58';
  }
  if (sig.length !== 64 || !ed25519Verify(sessionKey.toBytes(), bookMessage(new PublicKey(b.channel), provider, b.at), sig)) return 'the booking signature does not match the channel session key';
  if (Math.abs(now - b.at) > BOOK_FRESH_SECS) return `the booking was signed at ${b.at}, more than ${BOOK_FRESH_SECS} s from this node's clock (${now}); sign it again`;
  if (lastAt !== undefined && b.at <= lastAt) return 'this booking was already taken; sign a new one';
  return null;
}

/** How many bookings a node holds at once: its slots kept for holders, one when it keeps none. */
export function bookingCap(holderSlots: number): number {
  return Math.max(1, holderSlots);
}

/** What a node says when a wallet without its holder price asks to book. */
export function bookingHoldersOnly(firstShare: number, ticker: string): string {
  return `booking a slot ahead of a job on this node is for $${ticker} holders, from ${firstShare / 100}% of the supply; send the request when the job starts`;
}

/** What a node says when it has no slot to book now. */
export function bookingBusy(why: 'full' | 'capped', size: number, cap: number): string {
  if (why === 'capped') return `this node already holds ${cap === 1 ? 'a slot' : `${cap} slots`} booked by $OREY holders; ask another node`;
  return `every one of this node's ${size} slots is answering; ask another node`;
}

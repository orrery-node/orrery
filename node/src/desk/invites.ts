// A desk for some people and nobody else: `orrery desk --members ana,bo`. Each of them has an invite, which is their name and
// a code made of the desk's wallet and that name. The desk keeps no list of codes, it works one out again and compares, so a
// server with an empty disk still knows everybody, and a name taken out of --members closes its invite.
import { hkdfSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { writePrivate } from '../keys.ts';

const NAME = /^[a-z0-9][a-z0-9-]{0,31}$/, INVITE = /^[a-z0-9][a-z0-9-]{0,31}\.[1-9A-HJ-NP-Za-km-z]{16,24}$/;

/** The names of the people who may ask. None at all is a mistake, never a desk that is open to everybody. */
export function membersFrom(typed: readonly string[]): string[] {
  const names = [...new Set(typed.map((n) => n.trim().toLowerCase()).filter(Boolean))];
  if (!names.length) throw new Error('--members names the people who may ask, as in --members ana,bo');
  const odd = names.find((n) => !NAME.test(n));
  if (odd) throw new Error(`${odd.slice(0, 40)} does not work as a name here: letters from a to z, digits and dashes, 32 at the most`);
  return names;
}

/** What one person asks with: their name, and 16 bytes that only the holder of the desk's wallet can work out. */
export const inviteFor = (wallet: Keypair, name: string): string =>
  `${name}.${bs58.encode(new Uint8Array(hkdfSync('sha256', wallet.secretKey.subarray(0, 32), '', `orrery/invite/1/${name}`, 16)))}`;

/** Whose invite this is, or null when it opens nothing here. */
export function memberBy(wallet: Keypair, names: readonly string[]): (invite: string | null) => string | null {
  const invites = new Map(names.map((n) => [n, Buffer.from(inviteFor(wallet, n))]));
  return (invite) => {
    const given = Buffer.from(invite ?? ''), name = (invite ?? '').split('.')[0], right = invites.get(name);
    return right && right.length === given.length && timingSafeEqual(right, given) ? name : null;
  };
}

/** An invite as somebody typed it. */
export function inviteFrom(typed: string | undefined): string {
  const v = (typed ?? '').trim();
  if (!INVITE.test(v)) throw new Error('--invite takes the invite you were given: a name, a dot and a code');
  return v;
}

const kept = (path: string): Record<string, unknown> => {
  try {
    const j = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** The invite this computer keeps for a site, from the time it was typed. */
export function keptInvite(path: string, host: string): string | undefined {
  const v = kept(path)[host];
  return typeof v === 'string' && INVITE.test(v) ? v : undefined;
}

/** Keeps an invite a site has taken, in a file only its owner can read, so the next command needs no --invite. */
export function keepInvite(path: string, host: string, invite: string): void {
  if (keptInvite(path, host) !== invite) writePrivate(path, `${JSON.stringify({ ...kept(path), [host]: invite }, null, 1)}\n`);
}

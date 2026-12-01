// What a router on the same network shares at GET /orrery/lan, signed with its session key: the key the router signs
// its beacons there with, and the key a peer met on this network is pinned to. A reader takes the beacons only when the
// signature is that key's and recent, so nothing in between can swap the list or pass an old one off as new.
import bs58 from 'bs58';
import { ed25519Verify, type Sign } from '../keys.ts';
import { LAN_FRESH_MS, type Beacon } from '../lan.ts';

export type LanShare = { lan: 1; at: number; beacons: Beacon[]; by: string; sig: string };

/** The bytes a router signs: a fixed prefix, when, and the beacons in a fixed key order. */
export function lanShareMessage(at: number, beacons: Beacon[]): Uint8Array {
  const body = JSON.stringify({ at, beacons: beacons.map((b) => ({ lan: 1, listing: b.listing, url: b.url, at: b.at, sig: b.sig })) });
  return Buffer.concat([Buffer.from('orrery/lan-share/1'), Buffer.from(body)]);
}

export function signLanShare(beacons: Beacon[], at: number, by: string, sign: Sign): LanShare {
  return { lan: 1, at, beacons, by, sig: Buffer.from(sign(lanShareMessage(at, beacons))).toString('base64') };
}

/** Whether a share was signed by the given key, recently: the only kind a reader takes beacons from. */
export function lanShareSigned(j: unknown, key: string, now = Date.now()): boolean {
  const s = j as Partial<LanShare> | null;
  if (!s || s.lan !== 1 || s.by !== key || typeof s.at !== 'number' || typeof s.sig !== 'string' || !Array.isArray(s.beacons)) return false;
  if (Math.abs(now - s.at) > LAN_FRESH_MS) return false;
  try {
    return ed25519Verify(bs58.decode(key), lanShareMessage(s.at, s.beacons as Beacon[]), Buffer.from(s.sig, 'base64'));
  } catch {
    return false;
  }
}

/** The bytes a router's wallet signs to read what a router shares for $OREY holders only (--lan-share-holders): a fixed
 * prefix, the sharing router's key and the time, so a proof made for one router, or for a relay, is not good here. */
export function lanHolderProofMessage(routerKey: string, ms: number): Uint8Array {
  return new TextEncoder().encode(`orrery-lan-holder|${routerKey}|${ms}`);
}

/** Why a router started with --lan-share-holders does not share what it hears on its network with a reader. */
export const LAN_HOLDERS_ONLY = "this router shares what it hears on its network with routers that hold $OREY only: 0.01% of the supply, shown with the wallet's signature";

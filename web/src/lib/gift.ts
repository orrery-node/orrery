// Answers of a key, given to somebody as a link. The numbers that pay for them (lib/keybuy) come off the key's list and go
// into the link after the #, which a browser doesn't send, so this site neither keeps a gift nor sees one made or opened.
// Whoever opens the link has the numbers, and each is good for one answer. The key stays where it is.
//   The site can't tell from a number which key it came from, so it can't tell who gave it either.
import { sha256 } from '@noble/hashes/sha2.js';
import { keepSigned, listOfKey, takeFrom } from './allowance.ts';
import type { SentPass } from './holderday.ts';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const GIFT = '#gift=';
/** How many answers a link can carry. The longest of them still fits into one message of a chat app that stops at 2,000 characters. */
export const GIFTS = [5, 10, 15] as const;
/** A number and its signature, 32 bytes and 64, are 128 characters of a link and leave nothing over. */
const CHARS = 128, IN = /^#gift=((?:[A-Za-z0-9_-]{128}){1,15})$/;

const bytes = (b64: string): string => atob(b64), url = (s: string): string => btoa(s).replace(/\+/g, '-').replace(/\//g, '_');
export const linkOf = (passes: readonly SentPass[], site: string): string => `${site}/gift${GIFT}${passes.map((p) => url(bytes(p.i) + bytes(p.o))).join('')}`;
/** The numbers in a link's end, or null when it was cut short on the way or is something else. */
export function giftIn(hash: string): SentPass[] | null {
  const all = IN.exec(hash)?.[1], out: SentPass[] = [];
  if (!all) return null;
  for (let at = 0; at < all.length; at += CHARS) {
    const b = atob(all.slice(at, at + CHARS).replace(/-/g, '+').replace(/_/g, '/'));
    out.push({ i: btoa(b.slice(0, 32)), o: btoa(b.slice(32)) });
  }
  return new Set(out.map((p) => p.i)).size === out.length ? out : null;
}
/** What a gift is called in the browser that has it, next to the keys. The same link has the same name every time. */
export const nameOfGift = (passes: readonly SentPass[]): string => `gift-${passes.length}-${Array.from(sha256(new TextEncoder().encode(passes.map((p) => p.i).join(' '))).slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('')}`;
export const isGift = (line: string): boolean => line.startsWith('gift-');

/** Puts a gift into this browser and says how many of its answers are left here. The same link opened again brings none back
 * that were used from here. Null when this browser keeps nothing. */
export function takeGift(store: Store | null, passes: SentPass[]): number | null {
  const line = nameOfGift(passes);
  return keepSigned(store, line, passes) ? listOfKey(store, line)!.length : null;
}

/** The links made in this browser. A gift is off the key before its link is on the screen, so a tab that closes right then
 * has to find it again. */
export const MADE = 'orrery.gifts/1';
export type Made = { link: string; answers: number; when: string };
export function madeHere(store: Store | null): Made[] {
  try {
    const all = JSON.parse(store?.getItem(MADE) ?? '[]') as Made[];
    return Array.isArray(all) ? all.filter((m) => typeof m?.link === 'string' && Number.isInteger(m.answers) && typeof m.when === 'string') : [];
  } catch {
    return [];
  }
}
const write = (store: Store | null, all: Made[]): void => { try { if (all.length) store?.setItem(MADE, JSON.stringify(all)); else store?.removeItem(MADE); } catch { /* the link is still on the screen */ } };
export const forgetMade = (store: Store | null, link: string): void => write(store, madeHere(store).filter((m) => m.link !== link));
/** So many answers off a key, as a link. Null when the key has fewer than that. */
export function makeGift(store: Store | null, line: string, n: number, site: string, now: Date = new Date(), chance?: () => number): Made | null {
  const passes = takeFrom(store, line, n, chance);
  if (!passes.length) return null;
  const made = { link: linkOf(passes, site), answers: n, when: now.toISOString() };
  write(store, [made, ...madeHere(store)].slice(0, 20));
  return made;
}

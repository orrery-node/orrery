// Answers of a key, given to somebody as a link (lib/giftlink). The numbers that pay for them (lib/keybuy) come off the key's
// list in this browser, and a browser that opens the link keeps them. This site holds no gift and isn't sent one.
//   The site can't tell from a number which key it came from, so it can't tell who gave it either.
import { sha256 } from '@noble/hashes/sha2.js';
import { keepSigned, listOfKey, takeFrom } from './allowance.ts';
import { linkOf } from './giftlink.ts';
import type { SentPass } from './holderday.ts';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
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

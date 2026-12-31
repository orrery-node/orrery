// The link that hands some answers of a key to somebody else (orrerynode.com/gift, `orrery key give`). A key stands for a
// list of numbers a site has signed, each good for one answer. A few of them go into the link as they are, after the # that
// a browser doesn't send, and whoever has the link has those answers. It holds nothing of the key they came from.
export type Given = { i: string; o: string };

export const GIFT = '#gift=';
/** How many answers a link can carry. The longest of them still fits into one message of a chat app that stops at 2,000 characters. */
export const GIFTS = [5, 10, 15] as const;
/** A number and its signature, 32 bytes and 64, are 128 characters of a link and leave nothing over. */
const CHARS = 128, IN = /^#gift=((?:[A-Za-z0-9_-]{128}){1,15})$/;

const url = (s: string): string => btoa(s).replace(/\+/g, '-').replace(/\//g, '_');
export const linkOf = (passes: readonly Given[], site: string): string => `${site}/gift${GIFT}${passes.map((p) => url(atob(p.i) + atob(p.o))).join('')}`;
/** The numbers in a link's end, or null when it was cut short on the way or is something else. */
export function giftIn(hash: string): Given[] | null {
  const all = IN.exec(hash)?.[1], out: Given[] = [];
  if (!all) return null;
  for (let at = 0; at < all.length; at += CHARS) {
    const b = atob(all.slice(at, at + CHARS).replace(/-/g, '+').replace(/_/g, '/'));
    out.push({ i: btoa(b.slice(0, 32)), o: btoa(b.slice(32)) });
  }
  return new Set(out.map((p) => p.i)).size === out.length ? out : null;
}

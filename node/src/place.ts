// Where a node stands on the internet, as far as somebody who asks it can tell. A paper nobody is to have all of goes to
// nodes at different places, because a wallet costs nothing and an address of one's own costs a little.

/** One network per IPv4 address, and per /64 for IPv6, where a single home holds the whole block. */
export function networkOf(address: string): string {
  const a = address.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:(?=\d+\.)/, '').replace(/%.*$/, '');
  if (!a.includes(':')) return a || 'local';
  const [head, tail] = a.split('::') as [string, string?], left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '') || '0').join(':')}::/64`;
}

/** On what a node says through a carrier: the carrier's mark for the network that node dialed in from. Two nodes with one
 * mark stand at one address. Which address that is the mark does not say. */
export const FROM_HEADER = 'x-orrery-from';
export const markIn = (said: string | null | undefined): string | undefined => (/^[A-Za-z0-9_-]{12}$/.test(said ?? '') ? said! : undefined);

const ITSELF = /^(?:localhost|127\..*|\[::1\])$/, THROUGH = /\/n\/[1-9A-HJ-NP-Za-km-z]{32,44}\/?$/;
/** The place of a node that is asked at `endpoint`. One that is reached through another node stands where the carrier says
 * it dialed in from, never where the carrier stands. Without a mark all nodes of that carrier count as one place, since
 * nobody can tell them apart. On this computer itself every node has the same address, so there the port tells. */
export function placeOf(endpoint: string, from?: string): string {
  const u = URL.canParse(endpoint) ? new URL(endpoint) : null;
  if (!u) return endpoint;
  const host = ITSELF.test(u.hostname) ? u.host : u.hostname;
  return THROUGH.test(u.pathname) ? `${host}/n/${from ?? ''}` : host;
}

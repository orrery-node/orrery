// Who a request is from, for the limits these pages keep per visitor. One place, so every route counts the same way.

/** One visitor per IPv4 address, and per /64 for IPv6, where a single home holds the whole block. */
export function networkOf(address: string): string {
  const a = address.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:(?=\d+\.)/, '').replace(/%.*$/, '');
  if (!a.includes(':')) return a || 'local';
  const [head, tail] = a.split('::') as [string, string?], left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '') || '0').join(':')}::/64`;
}

/** Said once in the log, without any address: which of the two this site counts by. */
let told = false;

/**
 * The network a request came from. The edge in front of this site writes `cf-connecting-ip` itself and turns away a
 * request that brings its own. `x-forwarded-for` is a list anyone can start, so only its last entry, the one added by
 * the machine next to this one, counts, and only when the edge said nothing.
 */
export function visitorOf(headers: Pick<Headers, 'get'>): string {
  const edge = headers.get('cf-connecting-ip')?.trim();
  if (!told) console.log(`[demo] visitors are counted by ${edge ? 'the edge' : 'the last forwarded entry'}`);
  told = true;
  return networkOf(edge || (headers.get('x-forwarded-for') ?? '').split(',').pop()!);
}

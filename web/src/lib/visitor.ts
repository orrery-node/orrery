// Who a request is from, for the limits these pages keep per visitor. One place, so every route counts the same way.

import { networkOf } from './place.ts';

/** One visitor per network: an IPv4 address, or a /64 of IPv6. */
export { networkOf };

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

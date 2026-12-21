// A node with "paymentInsideOnly": true refused a request this router paid in headers (403 payment_inside_only). The node
// did what its setting says, so nothing is counted against it: the request goes on to the next node at once, and the
// node gets nothing more paid in headers from this router until the next read of the map, which may find it reading
// payment inside the seal. Requests paid inside the seal still go to it.

/** Whether a request to this node carries its channel and voucher inside the seal: the node showed a signed wire key that
 * says it reads payment there, and the request goes sealed (to its enclave, or to that key). */
export const paysInside = (entry: { wire?: unknown; wireInside?: boolean }, sealed: boolean): boolean => !!entry.wireInside && (sealed || !!entry.wire);

export class PaidInHeadersRefused extends Error {
  constructor() {
    super('provider answered 403 (payment_inside_only): it takes payment only inside the seal, and nothing more paid in headers goes to it until the next read of the map');
  }
}

/** The router's log line when a node turns away a request paid in headers. */
export const insideOnlyLine = (name: string) =>
  `${name} takes payment only inside the seal (403 payment_inside_only) and this request paid in headers: the next node is asked, nothing more paid in headers goes to ${name} until the next read of the map, and nothing is counted against the node`;

/** What a request skipped for it says among the nodes tried. */
export const INSIDE_ONLY_SKIPPED = 'takes payment only inside the seal; nothing paid in headers goes to it until the next read of the map';

/** The nodes that turned away a request paid in headers, each with the read of the map it did so after. */
export class InsideOnlyNodes {
  private seen = new Map<string, number>();

  mark(address: string, readAt: number): void {
    this.seen.set(address, readAt);
  }

  /** Since the read of the map at `readAt`: this node turned away a request paid in headers. */
  marked(address: string, readAt: number): boolean {
    return this.seen.get(address) === readAt;
  }

  /** A request that would pay this node in headers is not sent to it: it turned one away since this read of the map. */
  skips(address: string, readAt: number, inside: boolean): boolean {
    return !inside && this.marked(address, readAt);
  }
}

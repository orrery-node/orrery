// "paymentInsideOnly": true in provider.json: a node that serves a request only when the router sent the channel and the
// voucher inside the sealed body. A request that names its channel in headers (an older router, or one with no sealed
// path to this node) is refused before it is served or owed, so whatever sits in front of the node never learns which
// channel pays it. The router that sent it goes to another node.

/** Whether a request is to be refused for naming its channel in headers: only with paymentInsideOnly, and only when the
 * payment did not come inside the seal. */
export function paymentNamedInHeaders(o: { insideOnly?: boolean; inside: boolean }): boolean {
  return !!o.insideOnly && !o.inside;
}

/** The refusal (403, code payment_inside_only). */
export const PAYMENT_INSIDE_ONLY_REFUSAL = 'this node takes payment only inside the seal, so nothing in front of it sees which channel pays: send the request sealed, with the channel and the voucher inside the sealed body, as orrery router 0.1.16 and later do for a node that shows it reads payment there';

/** Said when the node starts with paymentInsideOnly. */
export const PAYMENT_INSIDE_ONLY_LINE = 'payment inside only: this node serves a request only when its channel and voucher come inside the seal; one that names its channel in headers is refused before it is served or owed';

/** What provider init --payment-inside-only says about the setting it wrote. */
export const paymentInsideOnlyInitNote = (out: string) =>
  `payment inside only: this node serves a request only when its channel and voucher come inside the seal, and refuses one that names its channel in headers before anything is owed, so nothing in front of it learns which channel pays; routers before 0.1.16 go to another node (drop "paymentInsideOnly" in ${out} to serve them too)`;

/** The node's log line for a request it refused: sealed but paid in headers, or not sealed at all. */
export const paymentInsideOnlyLog = (sealed: boolean) => `refused a request that named its channel in headers${sealed ? '' : ' and came in the clear'} (payment inside only)`;

/** Since a node with paymentInsideOnly started: answers paid inside the seal, and requests refused for naming their
 * channel in headers. In memory; a restart starts it again, as `answers since start` does. */
export type PaymentInsideOnlyCount = { inside: number; headers: number };

/** `orrery provider status` and the node console on a node with paymentInsideOnly; null without it. */
export function paymentInsideOnlyStatusSentence(c: PaymentInsideOnlyCount | null | undefined): string | null {
  if (!c) return null;
  const answered = `${c.inside.toLocaleString('en-US')} answer${c.inside === 1 ? '' : 's'} paid inside the seal since start`;
  if (!c.headers) return `${answered}, nothing refused`;
  return `${answered}; refused ${c.headers.toLocaleString('en-US')} that named ${c.headers === 1 ? 'its' : 'their'} channel in headers before anything was owed: routers before 0.1.16 send it there, and the router that sent ${c.headers === 1 ? 'it' : 'them'} went to another node`;
}

/** `orrery provider check` with paymentInsideOnly: on, and whether the price list lists paymentInside too, so routers keep
 * the channel out of headers from their first request rather than learning it from /v1/wire. Null when off. */
export function paymentInsideOnlyCheck(cfg: { paymentInsideOnly?: boolean; paymentInside?: boolean }): { ok: boolean | null; what: string; detail: string } | null {
  if (!cfg.paymentInsideOnly) return null;
  if (!cfg.paymentInside) return { ok: null, what: 'payment inside only', detail: 'on, but your price list does not say this node reads payment inside the seal, so a router learns it only from /v1/wire and anything in front of the node that strips it there sends every request elsewhere; set "paymentInside": true and run orrery provider register again' };
  return { ok: true, what: 'payment inside only', detail: 'serves a request only when its channel and voucher come inside the seal, and refuses one that names its channel in headers before it is served or owed' };
}

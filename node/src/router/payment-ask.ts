// x-orrery-payment on a request: inside asks that the payment ride inside the seal too, so the request goes only to a
// node that reads the channel and the voucher inside the sealed body. Every answer already says how its payment went
// under the same header (inside, or headers), so a client can send back the word it wants.

export const PAYMENT_HEADER = 'x-orrery-payment';

/** Whether a request asks for its payment inside the seal. Only inside is taken; anything else is refused before
 * anything is sent, since a word the router does not know would otherwise read as asked and not be kept. */
export function parsePaymentAsk(raw: unknown): boolean {
  if (raw === undefined) return false;
  const v = String(raw).trim().toLowerCase();
  if (v === 'inside') return true;
  throw new Error(`${PAYMENT_HEADER} takes inside: the request goes only to a node that reads the channel and the voucher inside the seal (every answer says which way its payment went under the same header), and nothing was sent`);
}

/** Whether a node reads payment inside the seal right now: it showed a signed wire key that says so. */
export const readsInside = (entry: { wire?: unknown; wireInside?: boolean }) => !!entry.wire && !!entry.wireInside;

/** The refusal when no node serving the model reads payment inside the seal, naming the ones that read it from headers. */
export function paymentInsideRefusal(model: string, names: string[]): string {
  const shown = names.slice(0, 5);
  const more = names.length > shown.length ? ` and ${names.length - shown.length} more` : '';
  const one = names.length === 1;
  return `${PAYMENT_HEADER}: inside asks for a node that reads payment inside the seal, and none serving ${model} does: ${shown.join(', ')}${more} ${one ? 'reads' : 'read'} the channel and the voucher from headers, where whatever is in front of ${one ? 'it' : 'them'} sees which channel pays. Nothing was sent`;
}

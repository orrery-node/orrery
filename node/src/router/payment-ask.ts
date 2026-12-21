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

/** Up to five names, then "and N more". */
const someNames = (names: string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''}`;

/** The refusal when no node serving the model reads payment inside the seal, naming the ones that read it from headers.
 * `by`: the request asked with the header, or the router was started with --payment-inside. */
export function paymentInsideRefusal(model: string, names: string[], by: 'header' | 'router' = 'header'): string {
  const one = names.length === 1;
  const asked = by === 'router' ? 'this router sends only to a node that reads payment inside the seal (--payment-inside)' : `${PAYMENT_HEADER}: inside asks for a node that reads payment inside the seal`;
  return `${asked}, and none serving ${model} does: ${someNames(names)} ${one ? 'reads' : 'read'} the channel and the voucher from headers, where whatever is in front of ${one ? 'it' : 'them'} sees which channel pays. Nothing was sent`;
}

/** What orrery router --payment-inside says as it starts: the promise, and how many nodes on its map keep it. */
export function paymentInsideStartLine(nodes: { name: string; inside: boolean }[]): string {
  const head = 'payment inside only: every request goes to a node that reads the channel and the voucher inside the seal, or is refused, so nothing in front of a node sees which channel pays';
  if (!nodes.length) return `${head}. No node is on the map yet`;
  const off = [...new Set(nodes.filter((n) => !n.inside).map((n) => n.name))];
  const tail = off.length ? `; ${someNames(off)} ${off.length === 1 ? 'reads' : 'read'} it from headers and ${off.length === 1 ? 'gets' : 'get'} nothing from this router` : '';
  return `${head}. ${nodes.length - nodes.filter((n) => !n.inside).length} of ${nodes.length} node${nodes.length === 1 ? '' : 's'} on the map read payment there${tail}`;
}

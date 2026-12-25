// Server only. The paid desk behind this site: `orrery desk --charge`, the command anybody can run, on a server of its own.
// A program that has had its free questions goes on by paying: its next one, box and all, is handed to that desk, which
// names a price, takes the payment (x402, USDC on Solana) and has the question answered. This site hands the answer back
// as it comes. It cannot open the box on either way, and it holds no key that could take the money.
// PAID_DESK says where the desk is. Without it nothing here is for sale.
const PRICE = 'payment-required', PAYMENT = 'payment-signature', RECEIPT = 'payment-response';
type Get = (url: URL, init: RequestInit) => Promise<Response>;

export function paidDesk(at: string | undefined = process.env.PAID_DESK): URL | null {
  if (!at || !URL.canParse(at)) return null;
  const u = new URL(at);
  return /^https?:$/.test(u.protocol) ? new URL('/api/try', u) : null;
}

/** The payment a request brought along. */
export const paymentIn = (headers: Pick<Headers, 'get'>): string | null => headers.get(PAYMENT);

/** The price as the desk wrote it, for the address it was asked at: whoever pays sees this site and not the server behind. */
function priceAt(header: string, at: string): string | null {
  try {
    const tag = JSON.parse(Buffer.from(header, 'base64').toString('utf8')) as { resource?: object };
    return Buffer.from(JSON.stringify({ ...tag, resource: { ...tag.resource, url: at } })).toString('base64');
  } catch {
    return null;
  }
}

/**
 * Hands one sealed question over. Without a payment it brings back what an answer costs, after the words in `first`, or
 * null when the desk names no price right now. With one it brings back the answer, or in words why there is none.
 */
export async function handOver(desk: URL, sealed: unknown, o: { payment: string | null; visitor: string; at: string; first?: string }, get: Get = fetch): Promise<Response | null> {
  const headers = { 'content-type': 'application/json', 'x-forwarded-for': o.visitor, ...(o.payment ? { [PAYMENT]: o.payment } : {}) };
  let r: Response;
  try {
    r = await get(desk, { method: 'POST', headers, body: JSON.stringify({ sealed }), redirect: 'error', cache: 'no-store', ...(o.payment ? {} : { signal: AbortSignal.timeout(8_000) }) });
  } catch {
    // Whether a payment that was on its way went through is on Solana. Saying that nothing was charged would be a guess.
    return o.payment ? Response.json({ error: 'The desk that takes payments could not be reached. Look at your wallet before you pay again.' }, { status: 502 }) : null;
  }
  const out = new Headers({ 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' });
  if (r.status === 402) {
    const price = priceAt(r.headers.get(PRICE) ?? '', o.at), said = (await r.json().catch(() => null)) as { error?: unknown } | null;
    if (!price) return null;
    out.set(PRICE, price);
    const why = typeof said?.error === 'string' ? said.error : 'An answer here is paid with x402.';
    return Response.json({ error: o.first ? `${o.first} ${why}` : why }, { status: 402, headers: out });
  }
  if (!o.payment) {
    void r.body?.cancel().catch(() => undefined);
    return null;
  }
  for (const h of ['content-type', RECEIPT]) if (r.headers.get(h)) out.set(h, r.headers.get(h)!);
  return new Response(r.body, { status: r.status, headers: out });
}

let seen: { at: number; charge: string | null } | null = null;
/** Dollars an answer costs once the free ones are used, or null. Asked of the desk at most once a minute. */
export async function priceNow(desk: URL, get: Get = fetch, now: number = Date.now()): Promise<string | null> {
  if (seen && now - seen.at < 60_000) return seen.charge;
  const said = await get(desk, { cache: 'no-store', signal: AbortSignal.timeout(3_000) }).then((r) => r.json(), () => null).catch(() => null) as { online?: unknown; charge?: unknown } | null;
  const charge = said?.online === true && typeof said.charge === 'string' && /^\d+(\.\d+)?$/.test(said.charge) ? said.charge : null;
  seen = { at: now, charge };
  return charge;
}

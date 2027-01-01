// Server only. The paid desk behind this site: `orrery desk --charge`, the command anybody can run, on a server of its own.
// A program that has had its free questions goes on by paying: its next one, box and all, is handed to that desk, which
// names a price, takes the payment (x402, USDC on Solana) and has the question answered. This site hands the answer back
// as it comes. It cannot open the box on either way, and it holds no key that could take the money.
// Whoever paid for many answers at once brings one of them along instead (`pass`), and the site hands that over too. A key
// is sold the same way (app/api/key): its list goes to the desk and comes back signed, and neither ever sees the key.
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

/** What the desk said, as it said it, with the receipt. */
function asSaid(r: Response, out: Headers): Response {
  for (const h of ['content-type', 'retry-after', RECEIPT]) if (r.headers.get(h)) out.set(h, r.headers.get(h)!);
  return new Response(r.body, { status: r.status, headers: out });
}

/** Whether a question was paid for in advance: what `orrery ask --key` sends along with it. */
export const inAdvance = (pass: unknown): boolean => (pass as { paid?: unknown } | null | undefined)?.paid === true;

/**
 * Hands one sealed question over. Without a payment it brings back what an answer costs, after the words in `first`, or
 * null when the desk names no price right now. With one, or with an answer that was paid for in advance, it brings back the
 * answer, or in words why there is none.
 */
export async function handOver(desk: URL, sealed: unknown, o: { payment: string | null; visitor: string; at: string; first?: string; pass?: unknown; /** The other answers of a key that go with a picture. */ and?: unknown; more?: boolean }, get: Get = fetch): Promise<Response | null> {
  const bought = o.payment !== null || inAdvance(o.pass);
  const headers = { 'content-type': 'application/json', 'x-forwarded-for': o.visitor, ...(o.payment ? { [PAYMENT]: o.payment } : {}) };
  let r: Response;
  try {
    r = await get(desk, { method: 'POST', headers, body: JSON.stringify({ sealed, ...(inAdvance(o.pass) ? { pass: o.pass, ...(Array.isArray(o.and) ? { and: o.and } : {}), ...(o.more ? { more: true } : {}) } : {}) }), redirect: 'error', cache: 'no-store', ...(bought ? {} : { signal: AbortSignal.timeout(8_000) }) });
  } catch {
    if (!o.payment && bought) return Response.json({ error: 'The desk that takes keys could not be reached. Ask again in a minute: an answer that never came can still be asked for.' }, { status: 503 });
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
  if (!bought) {
    void r.body?.cancel().catch(() => undefined);
    return null;
  }
  return asSaid(r, out);
}

/** What an answer costs, for a request with nothing in it: a list of paid services looks at a price that way. Null when there
 * is something in it, or when the desk names no price right now. */
export const priceFor = async (desk: URL | null, body: object | null, o: { payment: string | null; visitor: string; at: string }, get: Get = fetch): Promise<Response | null> => (desk && !Object.keys(body ?? {}).length ? handOver(desk, undefined, o, get) : null);

/** The computers the desk has pictures drawn by, each with what a picture takes in answers of a key, as the desk says it. Null
 * when it draws none. */
export async function drawnWithKeys(desk: URL, get: Get = fetch): Promise<Response | null> {
  const r = await get(desk, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: null, draw: true }), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8_000) }).catch(() => null);
  return r?.ok ? asSaid(r, new Headers({ 'cache-control': 'no-store' })) : null;
}

type Pack = { answers: number; usd: string };
const packsIn = (said: unknown): Pack[] => (Array.isArray(said) ? (said as Partial<Pack>[]) : []).flatMap((p) => (Number.isInteger(p?.answers) && typeof p.usd === 'string' && /^\d+(\.\d+)?$/.test(p.usd) ? [{ answers: p.answers!, usd: p.usd }] : []));

let shelf: { at: number; body: unknown } | null = null;
/** The keys the desk sells and what it signs them with, or null. Asked of it at most once a minute. */
export async function keysNow(desk: URL, get: Get = fetch, now: number = Date.now()): Promise<unknown> {
  if (shelf && now - shelf.at < 60_000) return shelf.body;
  const said = await get(new URL('key', desk), { cache: 'no-store', signal: AbortSignal.timeout(3_000) }).then((r) => (r.ok ? r.json() : null), () => null).catch(() => null) as { key?: unknown; charge?: unknown; packs?: unknown; models?: unknown } | null;
  const packs = packsIn(said?.packs), models = Array.isArray(said?.models) ? said.models.filter((m): m is string => typeof m === 'string' && /^[\w.:/-]{1,80}$/.test(m)).slice(0, 60) : [], body = typeof said?.key === 'string' && typeof said.charge === 'string' && packs.length ? { key: said.key, charge: said.charge, packs, ...(models.length ? { models } : {}) } : null;
  shelf = { at: now, body };
  return body;
}

/** The list of a key at its longest: a thousand blinded numbers. */
export const LIST_CHARS = 50_000;
/** Hands the list of a key over, with the payment when there is one, and brings back its price or the list signed. */
export async function sellKey(desk: URL, list: { answers?: unknown; list?: unknown; from?: unknown }, o: { payment: string | null; visitor: string; at: string }, get: Get = fetch): Promise<Response> {
  let r: Response;
  try {
    r = await get(new URL('key', desk), { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': o.visitor, ...(o.payment ? { [PAYMENT]: o.payment } : {}) }, body: JSON.stringify({ answers: list.answers, list: list.list, ...(typeof list.from === 'string' && list.from.length <= 44 ? { from: list.from } : {}) }), redirect: 'error', cache: 'no-store', ...(o.payment ? {} : { signal: AbortSignal.timeout(60_000) }) });
  } catch {
    // The desk writes a sale down before it takes the money, so the same key asked for again is not paid for twice.
    return Response.json({ error: o.payment ? 'The desk that sells keys could not be reached. Ask for the same key again in a few minutes. If its payment went through, nothing more is charged.' : 'No keys are sold here right now. Try again in a minute.' }, { status: 503 });
  }
  const out = new Headers({ 'cache-control': 'no-store' });
  if (r.status !== 402) return asSaid(r, out);
  const price = priceAt(r.headers.get(PRICE) ?? '', o.at);
  if (!price) return Response.json({ error: 'No keys are sold here right now. Try again in a minute.' }, { status: 503 });
  out.set(PRICE, price);
  return asSaid(r, out);
}

let seen: { at: number; charge: string | null; keys: Pack[]; picture: number | null } | null = null;
/** Dollars an answer costs once the free ones are used, or null, the keys there are, and how many answers of one a picture
 * takes, or null when none is drawn for them. Asked of the desk at most once a
 * minute. */
export async function forSale(desk: URL, get: Get = fetch, now: number = Date.now()): Promise<{ charge: string | null; keys: Pack[]; picture: number | null }> {
  if (seen && now - seen.at < 60_000) return seen;
  const said = await get(desk, { cache: 'no-store', signal: AbortSignal.timeout(3_000) }).then((r) => r.json(), () => null).catch(() => null) as { online?: unknown; charge?: unknown; keys?: unknown; pictures?: unknown } | null;
  const takes = (Array.isArray(said?.pictures) ? (said.pictures as { answers?: unknown }[]) : []).flatMap((p) => (Number.isInteger(p?.answers) && Number(p.answers) > 0 ? [Number(p.answers)] : []));
  const charge = said?.online === true && typeof said.charge === 'string' && /^\d+(\.\d+)?$/.test(said.charge) ? said.charge : null;
  seen = { at: now, charge, keys: charge === null ? [] : packsIn(said?.keys), picture: charge === null || !takes.length ? null : Math.min(...takes) };
  return seen;
}
export const priceNow = async (desk: URL, get: Get = fetch, now: number = Date.now()): Promise<string | null> => (await forSale(desk, get, now)).charge;

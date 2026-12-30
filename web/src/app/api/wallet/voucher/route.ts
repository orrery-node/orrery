// POST /api/wallet/voucher — the page's signed payment for its last answer, handed to the node its channel pays. The
// site only carries it: the voucher is signed in the browser with the page's own key.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { demo } from '@/lib/demo';
import { visitorOf } from '@/lib/visitor';
import { isAddress, isVoucher, limiter, listed, voucherReply, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const allow = limiter(60, 10 * 60_000);

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const b = (await req.json().catch(() => null)) as { channel?: unknown; node?: unknown; voucher?: unknown } | null;
  if (!isAddress(b?.channel) || !isAddress(b?.node) || !isVoucher(b?.voucher)) return json(400, { error: 'A channel, its node and a signed voucher are needed.' });
  const ip = visitorOf(req.headers);
  if (!allow(ip)) return json(429, { error: 'Too many payments from one address; wait a few minutes.' });
  const d = await demo();
  if (!d) return json(503, { error: 'The site cannot reach the network right now.' });
  const node = listed(d.registry.usable() as unknown as RelayEntry[], b.node);
  if (!node) return json(404, { error: 'That node is not on the list of nodes on Solana right now.' });
  const r = await voucherReply(fetch, node, b.channel, b.voucher);
  return json(r.status, r.body);
}

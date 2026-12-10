// POST /api/wallet/voucher — the page's signed payment for its last answer, handed to the node its channel pays. The
// site only carries it: the voucher is signed in the browser with the page's own key.
import { demo } from '@/lib/demo';
import { isAddress, isVoucher, limiter, listed, relayVoucher, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const allow = limiter(60, 10 * 60_000);

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { channel?: unknown; node?: unknown; voucher?: unknown } | null;
  if (!isAddress(b?.channel) || !isAddress(b?.node) || !isVoucher(b?.voucher)) return json(400, { error: 'A channel, its node and a signed voucher are needed.' });
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  if (!allow(ip)) return json(429, { error: 'Too many payments from one address; wait a few minutes.' });
  const d = await demo();
  if (!d) return json(503, { error: 'The site cannot reach the network right now.' });
  const node = listed(d.registry.usable() as unknown as RelayEntry[], b.node);
  if (!node) return json(404, { error: 'That node is not on the list of nodes on Solana right now.' });
  try {
    const r = await relayVoucher(fetch, node.account.endpoint, b.channel, b.voucher);
    return json(r.status === 200 ? 200 : 502, r);
  } catch {
    return json(504, { error: `${node.manifest!.name} did not take the payment in time; the page sends it again with the next question.` });
  }
}

// POST /api/wallet/ask — one question, sealed by the page and carried to the node the page's channel pays. The boxes of the
// answer come back with the node's bill in the last of them; the page opens both, signs the payment and hands it over at
// /api/wallet/voucher.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { readUpTo, parsed } from '@/lib/body';
import { demo } from '@/lib/demo';
import { isPicture, readSealed } from '@/lib/passon';
import { charsOf, LONG_BYTES } from '@/lib/sealbox';
import { visitorOf } from '@/lib/visitor';
import { carrySealed, isAddress, limiter, listed, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const allow = limiter(30, 10 * 60_000);

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const words = await readUpTo(req, charsOf(LONG_BYTES) + 4_096);
  if (words === null) return json(413, { error: 'That is more than one question holds.' });
  const b = parsed(words) as { channel?: unknown; node?: unknown; model?: unknown; sealed?: unknown } | null;
  if (!isAddress(b?.channel) || !isAddress(b?.node)) return json(400, { error: 'A channel and the node it pays are needed.' });
  const sealed = readSealed(b.sealed);
  // A page that was open since before questions were sealed here sends its words as they are. They go no further.
  if (!sealed || sealed.to !== b.node || isPicture(sealed)) return json(400, { error: 'That question was not sealed, so it was sent to nobody. Load the page again and ask once more.' });
  if (typeof b.model !== 'string' || !b.model) return json(400, { error: 'Pick a model first.' });
  const ip = visitorOf(req.headers);
  if (!allow(ip)) return json(429, { error: 'Thirty questions per ten minutes from one address here. Your own router has no such limit.' });
  const d = await demo();
  if (!d) return json(503, { error: 'The site cannot reach the network right now.' });
  const node = listed(d.registry.usable() as unknown as RelayEntry[], b.node);
  if (!node) return json(404, { error: 'That node is not on the list of nodes on Solana right now.' });
  if (!node.manifest!.models.some((m) => m.id === b.model)) return json(404, { error: `${node.manifest!.name} does not serve ${String(b.model).slice(0, 80)}.` });
  const r = await carrySealed(fetch, node, b.channel, sealed);
  return json(r.status, r.body);
}

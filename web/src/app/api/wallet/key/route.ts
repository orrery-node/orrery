// POST /api/wallet/key — the key of the node a page's channel pays, asked of that node now and signed by it. The page seals
// its question with it before the question goes anywhere.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { demo } from '@/lib/demo';
import { TEAM_NODES } from '@/lib/genesis-rows';
import { keyOfNode } from '@/lib/passon';
import { visitorOf } from '@/lib/visitor';
import { isAddress, limiter } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const allow = limiter(60, 10 * 60_000);

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const b = (await req.json().catch(() => null)) as { node?: unknown; model?: unknown } | null;
  if (!isAddress(b?.node) || typeof b.model !== 'string') return json(400, { error: 'A node and a model are needed.' });
  if (!allow(visitorOf(req.headers))) return json(429, { error: 'Too many questions from one address; wait a few minutes.' });
  const d = await demo();
  if (!d) return json(503, { error: 'The site cannot reach the network right now.' });
  const node = d.registry.usable().find((e) => e.address === b.node);
  if (!node) return json(404, { error: 'That node is not on the list of nodes on Solana right now.' });
  const to = await keyOfNode(node as never, b.model, (url, o) => fetch(url, { signal: AbortSignal.timeout(o?.timeoutMs ?? 4_000) }), TEAM_NODES);
  return to ? json(200, { to }) : json(503, { error: `${node.manifest?.name ?? 'The node'} gave no key to seal your question with, so nothing was sent. Try again in a minute.` });
}

// POST /api/wallet/ask — one question, carried to the node a page's channel pays. The answer comes back with the usage
// record the node bills; the page signs the payment for it and hands it over at /api/wallet/voucher.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { demo } from '@/lib/demo';
import { visitorOf } from '@/lib/visitor';
import { askReply, isAddress, limiter, listed, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_PROMPT = 2_000;
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const allow = limiter(30, 10 * 60_000);

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const b = (await req.json().catch(() => null)) as { channel?: unknown; node?: unknown; model?: unknown; prompt?: unknown } | null;
  if (!isAddress(b?.channel) || !isAddress(b?.node)) return json(400, { error: 'A channel and the node it pays are needed.' });
  const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : '';
  if (!prompt) return json(400, { error: 'Ask something first.' });
  if (prompt.length > MAX_PROMPT) return json(400, { error: `Keep it under ${MAX_PROMPT} characters here.` });
  if (typeof b.model !== 'string' || !b.model) return json(400, { error: 'Pick a model first.' });
  const ip = visitorOf(req.headers);
  if (!allow(ip)) return json(429, { error: 'Thirty questions per ten minutes from one address here. Your own router has no such limit.' });
  const d = await demo();
  if (!d) return json(503, { error: 'The site cannot reach the network right now.' });
  const node = listed(d.registry.usable() as unknown as RelayEntry[], b.node);
  if (!node) return json(404, { error: 'That node is not on the list of nodes on Solana right now.' });
  if (!node.manifest!.models.some((m) => m.id === b.model)) return json(404, { error: `${node.manifest!.name} does not serve ${String(b.model).slice(0, 80)}.` });
  const r = await askReply(fetch, node, b.channel, b.model, prompt);
  return json(r.status, r.body);
}

// POST /api/wallet/ask — one question, carried to the node a page's channel pays. The answer comes back with the usage
// record the node bills; the page signs the payment for it and hands it over at /api/wallet/voucher.
import { demo } from '@/lib/demo';
import { isAddress, limiter, listed, relayAsk, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_PROMPT = 2_000;
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const allow = limiter(30, 10 * 60_000);

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { channel?: unknown; node?: unknown; model?: unknown; prompt?: unknown } | null;
  if (!isAddress(b?.channel) || !isAddress(b?.node)) return json(400, { error: 'A channel and the node it pays are needed.' });
  const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : '';
  if (!prompt) return json(400, { error: 'Ask something first.' });
  if (prompt.length > MAX_PROMPT) return json(400, { error: `Keep it under ${MAX_PROMPT} characters here.` });
  if (typeof b.model !== 'string' || !b.model) return json(400, { error: 'Pick a model first.' });
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  if (!allow(ip)) return json(429, { error: 'Thirty questions per ten minutes from one address here. Your own router has no such limit.' });
  const d = await demo();
  if (!d) return json(503, { error: 'The site cannot reach the network right now.' });
  const node = listed(d.registry.usable() as unknown as RelayEntry[], b.node);
  if (!node) return json(404, { error: 'That node is not on the list of nodes on Solana right now.' });
  if (!node.manifest!.models.some((m) => m.id === b.model)) return json(404, { error: `${node.manifest!.name} does not serve ${String(b.model).slice(0, 80)}.` });
  try {
    const r = await relayAsk(fetch, node.account.endpoint, b.channel, b.model, prompt);
    return r.ok ? json(200, { ...r, node: node.manifest!.name }) : json(r.status, { error: r.message, code: r.code, ...(r.owed ? { owed: r.owed } : {}), ...(r.paid ? { paid: r.paid } : {}) });
  } catch {
    return json(504, { error: `${node.manifest!.name} did not answer in time. Nothing is owed for an answer that did not come.` });
  }
}

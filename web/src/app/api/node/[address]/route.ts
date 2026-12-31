// GET /api/node/<listing>: whether the network reaches a node, for an uptime monitor or a script. 200 while it is on, 503
// while it is off or its model server gives no answers (lib/standing). It answers from what the site's own router saw last.
import { genesis } from '@/lib/genesis';
import { monitorAnswer, standing } from '@/lib/standing';
import { validAddress } from '@/lib/wallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const address = validAddress((await params).address);
  const g = address ? await genesis() : null;
  const { status, body } = monitorAnswer(g && standing(g.rows, address!, g.pool.tokens, Date.now(), g.away.get(address!)), g?.checked ?? true), key = address && g?.keys.get(address);
  // The key in its listing: what its signature under an answer is held against (lib/signedtalk).
  return Response.json(key ? { ...body, key } : body, { status, headers: { 'cache-control': 'no-store' } });
}

// GET /api/node/<listing>: whether the network reaches a node, for an uptime monitor or a script. 200 while it is on, 503
// while it is off or its model server turns every question away (lib/standing). It answers from the list the site checks once an hour.
import { genesis } from '@/lib/genesis';
import { monitorAnswer, standing } from '@/lib/standing';
import { validAddress } from '@/lib/wallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const address = validAddress((await params).address);
  const g = address ? await genesis() : null;
  const { status, body } = monitorAnswer(g && standing(g.rows, address!, g.pool.tokens, Date.now(), g.away.get(address!)), g?.checked ?? true);
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

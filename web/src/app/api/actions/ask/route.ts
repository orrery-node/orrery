// GET /api/actions/ask — the card a blink unfurls in a post: pick a model, type a question. The models come from the
// node list the site already keeps and the grace from the value the close route keeps, so this reads nothing new.
import { SITE_URL } from '@/brand';
import { ACTION_HEADERS, askCard, askModels } from '@/lib/actions';
import { demo } from '@/lib/demo';
import { closeGraceSecs } from '@/lib/sitechain';
import type { RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const d = await demo().catch(() => null);
  const models = d ? askModels(d.registry.usable() as unknown as RelayEntry[]) : [];
  const graceSecs = await (closeGraceSecs() ?? Promise.resolve(null)).catch(() => null);
  return Response.json(askCard({ site: SITE_URL, models, graceSecs }), { headers: { ...ACTION_HEADERS, 'cache-control': 'public, max-age=60' } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}

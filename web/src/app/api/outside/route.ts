// POST /api/outside { address } — whether a node's address answers from outside its operator's network (lib/outside).
// The address is used for this one request and is neither logged nor kept.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { healthUrl, seenFromOutside, seenSentence, turns } from '@/lib/outside';
import { visitorOf } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const gate = turns({ each: 6, windowMs: 10 * 60_000, perDay: 600, atOnce: 4 });
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const body = (await req.json().catch(() => null)) as { address?: unknown } | null;
  const url = healthUrl(typeof body?.address === 'string' ? body.address : '');
  if (!url) return json(400, { ok: false, text: seenSentence({ kind: 'bad_address' }).text });
  const turn = gate(visitorOf(req.headers), Date.now());
  if ('no' in turn) return json(429, { ok: false, text: turn.no });
  try {
    return json(200, seenSentence(await seenFromOutside(url)));
  } finally {
    turn.done();
  }
}

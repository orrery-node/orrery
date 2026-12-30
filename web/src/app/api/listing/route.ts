// GET /api/listing — whether Orrery still pays for a new node's Solana listing, and for how many more.
// POST /api/listing { tx } — a listing built and signed by `orrery join`: checked, paid for and sent (lib/paylisting).
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { demo } from '@/lib/demo';
import { turns } from '@/lib/outside';
import { visitorOf } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const gate = turns({ each: 6, windowMs: 10 * 60_000, perDay: 200, atOnce: 4 });
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const failed = (e: unknown) => console.log(`[demo] listing: ${(e as Error).message.split('\n')[0].replace(/https?:\/\/\S+/g, 'the RPC')}`);

export async function GET() {
  try {
    const d = await demo();
    return d ? json(200, await d.listings.offer()) : json(503, { open: false, left: 0 });
  } catch (e) {
    failed(e);
    return json(503, { open: false, left: 0 });
  }
}

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const body = (await req.json().catch(() => null)) as { tx?: unknown } | null;
  const from = visitorOf(req.headers);
  const turn = gate(from, Date.now());
  if ('no' in turn) return json(429, { ok: false, text: turn.no });
  try {
    const d = await demo();
    if (!d) return json(503, { ok: false, text: 'The wallet that pays for listings is offline right now.' });
    return json(200, await d.listings.pay(body?.tx, from, Date.now()));
  } catch (e) {
    failed(e);
    return json(502, { ok: false, text: 'Solana could not be asked just now.' });
  } finally {
    turn.done();
  }
}

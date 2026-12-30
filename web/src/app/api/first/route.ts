// POST /api/first { node } — the demo asks one node its own question now and pays it for the answer (lib/firstask).
// `node` is the node's wallet, its listing, or the link to its page here.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { demo } from '@/lib/demo';
import { addressIn, NOT_AN_ADDRESS } from '@/lib/firstask';
import { turns } from '@/lib/outside';
import { visitorOf } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const gate = turns({ each: 6, windowMs: 10 * 60_000, perDay: 300, atOnce: 4 });
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const body = (await req.json().catch(() => null)) as { node?: unknown } | null;
  const typed = typeof body?.node === 'string' ? body.node.slice(0, 200) : '';
  if (!addressIn(typed)) return json(400, { ok: false, text: NOT_AN_ADDRESS });
  const turn = gate(visitorOf(req.headers), Date.now());
  if ('no' in turn) return json(429, { ok: false, text: turn.no });
  try {
    const d = await demo();
    if (!d) return json(503, { ok: false, text: 'The demo is offline right now. Try again in a minute.' });
    return json(200, await d.first(typed, Date.now()));
  } catch (e) {
    console.log(`[demo] first question: ${(e as Error).message.split('\n')[0].replace(/https?:\/\/\S+/g, 'the RPC')}`);
    return json(502, { ok: false, text: 'This page could not read Solana just now. Try again in a minute.' });
  } finally {
    turn.done();
  }
}

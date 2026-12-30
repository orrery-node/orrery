// GET  /api/pass — whether holders of $OREY have daily questions here, how many, and the key that signs today's passes.
// POST /api/pass { proof, list? } — `proof` is a wallet's signature over orrery-holder-check|orrerynode.com|<time in ms>.
//   Alone it says how many questions a day that wallet has. With `list`, blinded numbers from the visitor's browser, it
//   gives today's passes, signed without seeing them (lib/holderday, lib/blindpass).
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { DEMO_PORT, demo, demoWalletKey } from '@/lib/demo';
import { holders } from '@/lib/holderpool';
import type { Check } from '@/lib/holderday';
import { turns } from '@/lib/outside';
import { visitorOf } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const gate = turns({ each: 12, windowMs: 10 * 60_000, perDay: 2_000, atOnce: 2 });
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** The router this site runs reads the wallet, and answers from what it read for an hour. */
const check: Check = async (body) => {
  const r = await fetch(`http://127.0.0.1:${DEMO_PORT}/orrery/holder-check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Awaited<ReturnType<Check>>['body'] };
};

export async function GET() {
  return json(200, holders(demoWalletKey())?.state() ?? { open: false });
}

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const club = holders(demoWalletKey());
  if (!club) return json(404, { error: 'There are no daily questions for holders right now.' });
  const text = await req.text();
  if (text.length > 20_000) return json(413, { error: 'That is not a list of blinded passes.' });
  const turn = gate(visitorOf(req.headers), Date.now());
  if ('no' in turn) return json(429, { error: turn.no });
  try {
    const body = JSON.parse(text) as { proof?: unknown; list?: unknown };
    if (!(await demo())) return json(503, { error: 'The demo is offline right now. Try again in a minute.' });
    const told = await club.give(body.proof, body.list, check);
    return json(told.status, told.body);
  } catch (e) {
    if (e instanceof SyntaxError) return json(400, { error: 'That is not a signature for this site.' });
    return json(503, { error: 'Your balance could not be read just now. Try again in a moment.' });
  } finally {
    turn.done();
  }
}

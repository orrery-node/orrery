// Answers paid for in advance: one payment, and a key that is good for 50, 250 or 1,000 of them.
// GET  /api/key — the keys there are, what they cost, and what their lists are signed with, the same for everybody. `picture`:
//   how many answers one takes, when keys draw here.
// POST /api/key { answers, list } — `list` is as many blinded numbers, made by the buyer's computer out of a key this site
//   never sees. It is told a price (402, x402), and with the payment it gets the list back signed. A list that was paid for
//   is signed again whenever it is asked for, so the key alone is enough on another computer.
// The paid desk behind this site does both (lib/paiddesk). A question then comes to /api/try with one of the numbers.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { forSale, keysNow, LIST_CHARS, paidDesk, paymentIn, sellKey } from '@/lib/paiddesk';
import { visitorOf } from '@/lib/visitor';
import { SITE_URL } from '@/brand';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const NONE = 'No keys are sold here right now.';

export async function GET() {
  const desk = paidDesk(), keys = desk && await keysNow(desk), picture = desk && keys ? (await forSale(desk)).picture : null;
  return keys ? json(200, { ...keys, ...(picture ? { picture } : {}) }) : json(404, { error: NONE });
}

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const desk = paidDesk();
  if (!desk || !(await keysNow(desk))) return json(404, { error: NONE });
  const text = await req.text().catch(() => '');
  if (text.length > LIST_CHARS) return json(413, { error: 'That is not the list of a key.' });
  let list: unknown;
  try { list = JSON.parse(text); } catch { return json(400, { error: 'That is not the list of a key.' }); }
  if (!list || typeof list !== 'object') return json(400, { error: 'That is not the list of a key.' });
  return sellKey(desk, list, { payment: paymentIn(req.headers), visitor: visitorOf(req.headers), at: new URL('/api/key', SITE_URL).href });
}

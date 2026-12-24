// GET /api/channel?at=<address>,<address>… — what the program keeps on Solana about those payment channels, for the page
// that checks a bill: what was put in, what was cashed, and the hash of the bill. Nothing about the bill itself comes here.
import { MOST_CHANNELS } from '@/lib/bill';
import { turns } from '@/lib/outside';
import { channelsOf } from '@/lib/sitechain';
import { visitorOf } from '@/lib/visitor';
import { isAddress } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const gate = turns({ each: 20, windowMs: 10 * 60_000, perDay: 2_000, atOnce: 8 });
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function GET(req: Request) {
  const at = [...new Set((new URL(req.url).searchParams.get('at') ?? '').split(',').filter(Boolean))];
  if (!at.length || at.length > MOST_CHANNELS || !at.every(isAddress)) return json(400, { error: `Give ?at= one to ${MOST_CHANNELS} channel addresses, separated by commas.` });
  const turn = gate(visitorOf(req.headers), Date.now());
  if ('no' in turn) return json(429, { error: turn.no });
  try {
    const channels = await channelsOf(at);
    return channels ? json(200, { channels }) : json(503, { error: 'This site cannot read Solana right now.' });
  } catch {
    return json(502, { error: 'Solana could not be asked just now.' });
  } finally {
    turn.done();
  }
}

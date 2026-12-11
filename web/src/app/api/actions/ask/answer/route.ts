// POST /api/actions/ask/answer — where a blink client posts once the wallet's transaction has landed. The site takes
// the key it kept for that channel, asks the node through the same relay as the try page, pays what the node billed
// and lets the key go; the card it returns holds the answer. It reads nothing new: the node list the site already keeps.
import { webcrypto } from 'node:crypto';
import { SITE_URL } from '@/brand';
import { ACTION_HEADERS } from '@/lib/actions';
import { answerReply, BLINK_MAX_TOKENS, blinkAsks } from '@/lib/actionpay';
import { demo } from '@/lib/demo';
import { closeGraceSecs } from '@/lib/sitechain';
import { askReply, voucherReply, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { account?: unknown } | null;
  const d = await demo().catch(() => null);
  const graceSecs = await (closeGraceSecs() ?? Promise.resolve(null)).catch(() => null);
  const r = await answerReply({
    channel: new URL(req.url).searchParams.get('channel'), account: b?.account, asks: blinkAsks(),
    entries: d ? (d.registry.usable() as unknown as RelayEntry[]) : [], site: SITE_URL, graceSecs,
    ask: (node, channel, model, prompt) => askReply(fetch, node, channel, model, prompt, BLINK_MAX_TOKENS),
    voucher: (node, channel, voucher) => voucherReply(fetch, node, channel, voucher),
    subtle: webcrypto.subtle as unknown as SubtleCrypto,
  });
  return Response.json(r.body, { status: r.status, headers: { ...ACTION_HEADERS, 'cache-control': 'no-store' } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}

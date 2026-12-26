// GET /api/actions/ask — the card a blink unfurls in a post: pick a model, type a question. The models come from the
// node list the site already keeps and the grace from the value the close route keeps, so this reads nothing new.
// POST /api/actions/ask — the one transaction the wallet signs for that question: open a channel to the node and start
// closing it. The session key that pays the answer is made here, for this answer, and kept in memory only.
import { randomBytes, webcrypto } from 'node:crypto';
import { SITE_URL } from '@/brand';
import { ACTION_HEADERS, askCard, askModels } from '@/lib/actions';
import { askTxReply, blinkAsks } from '@/lib/actionpay';
import { demo } from '@/lib/demo';
import { closeGraceSecs, programConfig, siteBlockhash } from '@/lib/sitechain';
import { visitorOf } from '@/lib/visitor';
import { newSessionKey } from '@/lib/walletpay';
import { limiter, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const d = await demo().catch(() => null);
  const models = d ? askModels(d.notNow.offered(d.registry.usable()) as unknown as RelayEntry[]) : [];
  const graceSecs = await (closeGraceSecs() ?? Promise.resolve(null)).catch(() => null);
  return Response.json(askCard({ site: SITE_URL, models, graceSecs }), { headers: { ...ACTION_HEADERS, 'cache-control': 'public, max-age=60' } });
}

const allow = limiter(10, 10 * 60_000);

export async function POST(req: Request) {
  const url = new URL(req.url);
  const b = (await req.json().catch(() => null)) as { account?: unknown } | null;
  const ip = visitorOf(req.headers);
  const headers = { ...ACTION_HEADERS, 'cache-control': 'no-store' };
  if (!allow(ip)) return Response.json({ message: 'Ten questions per ten minutes from one address.' }, { status: 429, headers });
  const d = await demo().catch(() => null);
  const hash = siteBlockhash();
  const cfg = await (programConfig() ?? Promise.resolve(null)).catch(() => null);
  const session = await newSessionKey(webcrypto.subtle as unknown as SubtleCrypto);
  const { USDC_MAINNET } = await import('orrery-node/dist/brand.js');
  const r = askTxReply({
    wallet: b?.account, model: url.searchParams.get('model'), question: url.searchParams.get('question'),
    entries: d ? (d.notNow.offered(d.registry.usable()) as unknown as RelayEntry[]) : [], blockhash: hash ? await hash.catch(() => null) : null,
    minDeposit: cfg?.minDeposit ?? null, graceSecs: cfg?.closeGraceSecs ?? null, mint: USDC_MAINNET, session: session.address, id: randomBytes(8).readBigUInt64LE(),
  });
  if (r.open) {
    const n = r.open.node;
    blinkAsks().put({
      wallet: String(b?.account), channel: r.open.channel, node: { address: n.address, name: n.name }, model: n.model, price: n.price, holderTiers: n.holderTiers,
      deposit: r.open.deposit.toString(), question: r.open.question, session, at: Date.now(),
    });
  }
  return Response.json(r.reply.body, { status: r.reply.status, headers });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}

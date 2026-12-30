// POST /api/wallet/close — the transaction that starts closing a page's channel ("start"), or the one that sends the rest
// of the deposit back to the wallet once the node's grace period is over ("finish"). The wallet signs and sends each.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { demo } from '@/lib/demo';
import { closeReply } from '@/lib/closechannel';
import { closeGraceSecs, nodeAuthority, siteBlockhash } from '@/lib/sitechain';
import { visitorOf } from '@/lib/visitor';
import { authorityOf, isAddress, limiter, listed, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const allow = limiter(10, 10 * 60_000);

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const b = (await req.json().catch(() => null)) as { wallet?: unknown; channel?: unknown; node?: unknown; step?: unknown } | null;
  if (!isAddress(b?.wallet) || !isAddress(b?.channel) || !isAddress(b?.node)) return json(400, { error: 'A wallet, its channel and the node it pays are needed.' });
  if (b.step !== 'start' && b.step !== 'finish') return json(400, { error: 'Say which step: start or finish.' });
  const ip = visitorOf(req.headers);
  if (!allow(ip)) return json(429, { error: 'Ten closes per ten minutes from one address.' });
  const d = await demo();
  const hash = siteBlockhash();
  if (!d || !hash) return json(503, { error: 'The site cannot reach Solana right now.' });
  const { USDC_MAINNET } = await import('orrery-node/dist/brand.js');
  try {
    const blockhash = await hash;
    if (b.step === 'start') {
      const r = closeReply({ step: 'start', wallet: b.wallet, channel: b.channel, node: b.node, blockhash, graceSecs: await (closeGraceSecs() ?? Promise.resolve(undefined)), mint: USDC_MAINNET });
      return json(r.status, r.body);
    }
    const authority = authorityOf(listed(d.registry.usable() as unknown as RelayEntry[], b.node)) ?? (await nodeAuthority(b.node));
    const r = closeReply({ step: 'finish', wallet: b.wallet, channel: b.channel, node: b.node, blockhash, providerAuthority: authority, mint: USDC_MAINNET });
    return json(r.status, r.body);
  } catch {
    return json(503, { error: 'The site cannot reach Solana right now. Try again in a moment.' });
  }
}

// POST /api/wallet/open — for a model and a wallet, the node to pay and the one transaction that opens a channel there.
// The wallet signs and sends it itself; the page's own key (the session) signs every payment after it.
import { randomBytes } from 'node:crypto';
import { Connection } from '@solana/web3.js';
import { demo } from '@/lib/demo';
import { openChannelTx, PAGE_DEPOSIT_MAX } from '@/lib/openchannel';
import { Blockhashes, isAddress, limiter, pickNode, type RelayEntry } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const allow = limiter(10, 10 * 60_000);
let hashes: Blockhashes | null = null;

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { wallet?: unknown; session?: unknown; model?: unknown; deposit?: unknown } | null;
  if (!isAddress(b?.wallet) || !isAddress(b?.session)) return json(400, { error: 'A wallet address and the page’s session key are needed.' });
  if (typeof b.model !== 'string' || !b.model) return json(400, { error: 'Pick a model first.' });
  const deposit = typeof b.deposit === 'string' && /^\d{1,9}$/.test(b.deposit) ? BigInt(b.deposit) : 0n;
  if (deposit <= 0n || deposit > PAGE_DEPOSIT_MAX) return json(400, { error: 'A deposit is more than $0 and at most $5 in USDC.' });
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  if (!allow(ip)) return json(429, { error: 'Ten channels per ten minutes from one address.' });
  const d = await demo();
  const rpc = process.env.SOLANA_RPC_URL;
  if (!d || !rpc) return json(503, { error: 'The site cannot reach Solana right now.' });
  const node = pickNode(d.registry.usable() as unknown as RelayEntry[], b.model);
  if (!node) return json(404, { error: `No node on the network serves ${b.model.slice(0, 80)} right now.` });
  hashes ??= new Blockhashes(async () => (await new Connection(rpc, 'confirmed').getLatestBlockhash()).blockhash);
  const { USDC_MAINNET } = await import('orrery-node/dist/brand.js');
  try {
    const open = openChannelTx({ payer: b.wallet, provider: node.address, mint: USDC_MAINNET, deposit, session: b.session, blockhash: await hashes.get(), id: randomBytes(8).readBigUInt64LE() });
    return json(200, { ...open, node: { address: node.address, name: node.name }, model: node.model, price: node.price, holderTiers: node.holderTiers, holdersFirst: node.holdersFirst, deposit: deposit.toString() });
  } catch (e) {
    return json(400, { error: (e as Error).message.slice(0, 200) });
  }
}

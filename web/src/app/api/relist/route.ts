// GET /api/relist?node=<listing>  — the new price list a node offers and its wallet has not signed yet, next to today's.
// POST /api/relist { node, wallet, hash } — the transaction that puts it on Solana, for that wallet to sign and send.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { askOutside, healthUrl } from '@/lib/outside';
import { providers } from '@/lib/providers';
import { relistReply, waiting, type Owned } from '@/lib/relist';
import { siteBlockhash } from '@/lib/sitechain';
import { visitorOf } from '@/lib/visitor';
import { isAddress, limiter } from '@/lib/walletrelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const looks = limiter(60, 10 * 60_000), signs = limiter(10, 10 * 60_000);

type Entry = { address: string; account: { authority: { toBase58(): string }; nodeKey: { toBase58(): string }; endpoint: string; active: boolean } };

/** What the node serves now and what it offers next, each asked of the address in its listing. */
async function lists(node: string): Promise<{ owned: Owned; now: string | null; next: string | null } | null> {
  const url = process.env.SOLANA_RPC_URL;
  if (!url) return null;
  const e = (await providers<{ entries: Map<string, Entry> }>(url)).entries.get(node);
  const at = e?.account.active ? healthUrl(e.account.endpoint) : null;
  if (!e || !at) return null;
  const get = async (path: string) => {
    const u = new URL(at);
    u.pathname = u.pathname.replace(/\/health$/, path);
    const a = await askOutside(u, { headers: { 'x-orrery-own-check': '1' } });
    return 'body' in a && a.status === 200 ? a.body : null;
  };
  const next = await get('/v1/manifest/next');
  return { owned: { authority: e.account.authority.toBase58(), nodeKey: e.account.nodeKey.toBase58() }, next, now: next === null ? null : await get('/v1/manifest') };
}

export async function GET(req: Request) {
  const node = new URL(req.url).searchParams.get('node');
  if (!isAddress(node)) return json(400, { error: 'Which node? Add ?node=<its listing>.' });
  if (!looks(visitorOf(req.headers))) return json(429, { error: 'That is a lot of looks from one place. Try again in a few minutes.' });
  const l = await lists(node).catch(() => null);
  if (!l) return json(404, { error: 'No open listing at that address.' });
  const r = waiting(l);
  // Nothing waits on nearly every node, and that is no error on the page of its owner.
  return r.status === 404 ? new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } }) : json(r.status, r.body);
}

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const b = (await req.json().catch(() => null)) as { node?: unknown; wallet?: unknown; hash?: unknown } | null;
  if (!isAddress(b?.node) || !isAddress(b?.wallet) || typeof b?.hash !== 'string') return json(400, { error: 'A node, the wallet that owns it and the hash of its new price list are needed.' });
  if (!signs(visitorOf(req.headers))) return json(429, { error: 'Ten in ten minutes is the most from one place.' });
  const hash = siteBlockhash();
  if (!hash) return json(503, { error: 'The site cannot reach Solana right now.' });
  try {
    const [l, blockhash] = await Promise.all([lists(b.node), hash]);
    if (!l) return json(404, { error: 'No open listing at that address.' });
    const r = relistReply({ ...l, node: b.node, wallet: b.wallet, hash: b.hash, blockhash });
    return json(r.status, r.body);
  } catch {
    return json(503, { error: 'The site cannot reach Solana right now. Try again in a moment.' });
  }
}

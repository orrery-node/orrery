// A node whose provider.json changed goes on selling by the price list Solana names and offers the new one beside it.
// Here the wallet that owns the listing puts the new one on Solana: what is different is worked out from the two
// lists the node serves, and the transaction does one thing, name the hash of the new list. The wallet signs it in the
// browser; no key comes here, and nothing here reads the chain.
/// <reference path="../types/orrery-node.d.ts" />
import { PublicKey, Transaction } from '@solana/web3.js';
import { ins, pda } from 'orrery-node/dist/chain/program.js';
import { checkManifest, manifestHash } from 'orrery-node/dist/manifest.js';
import type { Reply } from './walletrelay.ts';

export type Price = { input: number; output: number };
export type Change = { id: string; was: Price | null; now: Price | null; /** It draws: its price is for a picture. */ picture?: true };
/** The listing as the site last read it. */
export type Owned = { authority: string; nodeKey: string };
type Listed = { name: string; authority: string; nodeKey: string; models: { id: string; kind?: string; price: Price }[] };

/** What the new list adds, drops and prices anew, model by model: new ones first, then new prices, then what goes. */
export function changes(was: Listed['models'], now: Listed['models']): { rows: Change[]; same: number } {
  const price = (p: Price): Price => ({ input: p.input, output: p.output });
  const picture = (m: { kind?: string }) => (m.kind === 'image' ? { picture: true as const } : {});
  const before = new Map(was.map((m) => [m.id, m])), after = new Map(now.map((m) => [m.id, m]));
  const added = now.filter((m) => !before.has(m.id)).map((m): Change => ({ id: m.id, was: null, now: price(m.price), ...picture(m) }));
  const kept = now.filter((m) => before.has(m.id)).map((m) => ({ id: m.id, was: price(before.get(m.id)!.price), now: price(m.price), ...picture(m) }));
  const priced = kept.filter((c) => c.was.input !== c.now.input || c.was.output !== c.now.output);
  const gone = was.filter((m) => !after.has(m.id)).map((m): Change => ({ id: m.id, was: price(m.price), now: null, ...picture(m) }));
  return { rows: [...added, ...priced, ...gone], same: kept.length - priced.length };
}

/** The price list a node served, if it is one and it belongs to this listing. */
function read(body: string, of: Owned): { list: Listed; hash: string } | null {
  if (body.includes('\ufffd')) return null;
  try {
    const list = checkManifest(JSON.parse(body)) as unknown as Listed;
    if (list.authority !== of.authority || list.nodeKey !== of.nodeKey) return null;
    return { list, hash: Buffer.from(manifestHash(Buffer.from(body, 'utf8'))).toString('hex') };
  } catch {
    return null;
  }
}

/** The one transaction: this listing names the new price list. It moves no money and changes nothing else. */
export function relistTx(o: { wallet: string; node: string; hash: string; blockhash: string }): string {
  const wallet = new PublicKey(o.wallet);
  if (!pda.provider(wallet).equals(new PublicKey(o.node))) throw new Error('that wallet does not own this listing');
  if (!/^[0-9a-f]{64}$/.test(o.hash)) throw new Error('that is not the hash of a price list');
  const tx = new Transaction({ feePayer: wallet, recentBlockhash: o.blockhash }).add(ins.updateProvider(wallet, { manifestHash: Buffer.from(o.hash, 'hex') }));
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
}

/** What the page is told about a node: the new list that waits, or that none does. */
export function waiting(o: { owned: Owned; now: string | null; next: string | null }): Reply {
  if (o.next === null) return { status: 404, body: { error: 'No new price list is waiting on this node.' } };
  const next = read(o.next, o.owned), now = o.now === null ? null : read(o.now, o.owned);
  if (!next || !now) return { status: 502, body: { error: 'This node did not give a price list this page can read.' } };
  const { rows, same } = changes(now.list.models, next.list.models);
  return { status: 200, body: { hash: next.hash, wallet: o.owned.authority, name: next.list.name, rows, same } };
}

/** The transaction for the wallet that owns the listing. `hash` is what the page showed: a list that changed since is
 * shown again before anyone signs it. */
export function relistReply(o: { node: string; wallet: string; hash: string; owned: Owned; now: string | null; next: string | null; blockhash: string }): Reply {
  if (o.wallet !== o.owned.authority) return { status: 403, body: { error: `This listing belongs to ${o.owned.authority.slice(0, 4)}\u2026${o.owned.authority.slice(-4)}. Pick that wallet and sign again.` } };
  const w = waiting(o);
  if (w.status !== 200) return w;
  if (w.body.hash !== o.hash) return { status: 409, body: { error: 'The node has another new price list by now. Look at it once more, then sign.' } };
  try {
    return { status: 200, body: { transaction: relistTx({ wallet: o.wallet, node: o.node, hash: o.hash, blockhash: o.blockhash }) } };
  } catch (e) {
    return { status: 400, body: { error: (e as Error).message.slice(0, 200) } };
  }
}

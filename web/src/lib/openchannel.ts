// Server only. The one transaction a wallet signs to pay nodes from the page: it opens a channel from that wallet to
// one node, with a deposit in USDC and the page's session key as the key that signs vouchers. The wallet signs and sends
// it itself; the site only puts it together, with the program's own encoder from orrery-node. Nothing is read here: the
// caller brings a recent blockhash.
/// <reference path="../types/orrery-node.d.ts" />
import { PublicKey, Transaction } from '@solana/web3.js';
import { ins, pda } from 'orrery-node/dist/chain/program.js';

/** The most a page channel may hold: a few dollars, the size of a router's own first deposit. */
export const PAGE_DEPOSIT_MAX = 5_000_000n;

export type OpenChannel = { transaction: string; channel: string; id: string };

export function openChannelTx(o: { payer: string; provider: string; mint: string; deposit: bigint; session: string; blockhash: string; id: bigint }): OpenChannel {
  if (o.deposit <= 0n || o.deposit > PAGE_DEPOSIT_MAX) throw new Error(`a deposit is more than 0 and at most ${PAGE_DEPOSIT_MAX} (5 USDC)`);
  if (o.id < 0n || o.id >= 1n << 64n) throw new Error('a channel id is a u64');
  const payer = new PublicKey(o.payer);
  const provider = new PublicKey(o.provider);
  const session = new PublicKey(o.session);
  if (session.equals(payer)) throw new Error('the session key is the page’s own, not the wallet');
  const tx = new Transaction({ feePayer: payer, recentBlockhash: o.blockhash }).add(ins.openChannel(payer, provider, new PublicKey(o.mint), o.id, o.deposit, session));
  return {
    transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64'),
    channel: pda.channel(payer, provider, o.id).toBase58(),
    id: o.id.toString(),
  };
}

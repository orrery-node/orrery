// Server only. The two transactions that close a page's channel, put together for the wallet that opened it to sign:
// the first starts the close (the node then keeps the program's grace period to redeem what the page signed), the
// second, after it, sends everything the node did not redeem back to the wallet. Nothing is read here: the caller
// brings a recent blockhash, the grace period and the node's wallet.
/// <reference path="../types/orrery-node.d.ts" />
import { PublicKey, Transaction } from '@solana/web3.js';
import { ins, pda } from 'orrery-node/dist/chain/program.js';
import type { Reply } from './walletrelay.ts';

const unsigned = (tx: Transaction) => tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');

export function requestCloseTx(o: { payer: string; channel: string; blockhash: string }): string {
  const payer = new PublicKey(o.payer);
  return unsigned(new Transaction({ feePayer: payer, recentBlockhash: o.blockhash }).add(ins.requestClose(payer, new PublicKey(o.channel))));
}

export function closeChannelTx(o: { payer: string; provider: string; providerAuthority: string; channel: string; mint: string; blockhash: string }): string {
  const authority = new PublicKey(o.providerAuthority);
  if (!pda.provider(authority).equals(new PublicKey(o.provider))) throw new Error('that wallet does not run this node');
  const payer = new PublicKey(o.payer);
  return unsigned(new Transaction({ feePayer: payer, recentBlockhash: o.blockhash }).add(ins.closeChannel(payer, authority, new PublicKey(o.channel), payer, new PublicKey(o.mint))));
}

export type CloseStep = 'start' | 'finish';

/** What /api/wallet/close answers the page: the transaction for this step, and for the start, the grace period. */
export function closeReply(o: { step: CloseStep; wallet: string; channel: string; node: string; blockhash: string; graceSecs?: number; providerAuthority?: string | null; mint: string }): Reply {
  try {
    if (o.step === 'start') {
      if (typeof o.graceSecs !== 'number' || !(o.graceSecs > 0)) return { status: 503, body: { error: 'The site cannot read how long nodes have to redeem right now. Try again in a moment.' } };
      return { status: 200, body: { transaction: requestCloseTx({ payer: o.wallet, channel: o.channel, blockhash: o.blockhash }), graceSecs: o.graceSecs } };
    }
    if (!o.providerAuthority) return { status: 404, body: { error: 'That node is not on Solana.' } };
    return { status: 200, body: { transaction: closeChannelTx({ payer: o.wallet, provider: o.node, providerAuthority: o.providerAuthority, channel: o.channel, mint: o.mint, blockhash: o.blockhash }) } };
  } catch (e) {
    return { status: 400, body: { error: (e as Error).message.slice(0, 200) } };
  }
}

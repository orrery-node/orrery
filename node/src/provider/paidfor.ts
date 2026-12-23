// Orrery pays the Solana listing of the next nodes that join. `orrery join` asks orrerynode.com whether it still does,
// builds the one transaction itself, signs it with the node's wallet and hands it over; the site pays, signs and sends.
// The wallet never signs what it did not build, and the site signs only that same transaction built again on its side
// (web/src/lib/paylisting.ts). Whatever goes wrong here, the operator is asked for the SOL as before.
import { type Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { ATA_PROGRAM, ins, pda, TOKEN_PROGRAM } from '../chain/program.ts';

export const PAYS_AT = 'https://orrerynode.com/api/listing';

/** What the site says it pays: whether it still does, for how many more nodes, from which wallet, and the two amounts. */
export type Offer = { open: boolean; left: number; payer: string; rent: number; fees: number };

const amount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

/** The site's answer, or null when it is not one: an older site, an error page, something else. */
export function readOffer(j: unknown): Offer | null {
  const o = (j ?? {}) as Partial<Offer>;
  if (typeof o.open !== 'boolean' || !Number.isSafeInteger(o.left) || typeof o.payer !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(o.payer) || !amount(o.rent) || !amount(o.fees)) return null;
  return { open: o.open, left: o.left!, payer: o.payer, rent: o.rent, fees: o.fees };
}

/** The one transaction: the payer gives the wallet the rent of its listing, the wallet lists the node, and the payer
 * opens the wallet's USDC account and gives the node's key the fees of its first payouts. All of it happens or none. */
export function paidListing(o: { payer: PublicKey; wallet: PublicKey; nodeKey: PublicKey; endpoint: string; manifestHash: Uint8Array; mint: PublicKey; rent: number; fees: number; blockhash: string }): Transaction {
  const account = (pubkey: PublicKey, isSigner = false, isWritable = false) => ({ pubkey, isSigner, isWritable });
  const tx = new Transaction();
  tx.feePayer = o.payer;
  tx.recentBlockhash = o.blockhash;
  return tx.add(
    SystemProgram.transfer({ fromPubkey: o.payer, toPubkey: o.wallet, lamports: o.rent }),
    ins.registerProvider(o.wallet, o.nodeKey, o.endpoint, o.manifestHash),
    // Create the associated token account unless it is there already.
    new TransactionInstruction({
      programId: ATA_PROGRAM, data: Buffer.from([1]),
      keys: [account(o.payer, true, true), account(pda.ata(o.wallet, o.mint), false, true), account(o.wallet), account(o.mint), account(SystemProgram.programId), account(TOKEN_PROGRAM)],
    }),
    SystemProgram.transfer({ fromPubkey: o.payer, toPubkey: o.nodeKey, lamports: o.fees }),
  );
}

export type Paid = { tx: string; left: number } | { no: string } | null;

/** Asks the site to pay for this node's listing. Null when it pays for none now or cannot be asked; `no` is the site's
 * own reason, in words for the operator. */
export async function askToPay(o: {
  at: string; ask: (url: string, init?: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
  wallet: Keypair; build: (offer: Offer) => Promise<Transaction>;
}): Promise<Paid> {
  try {
    const got = await o.ask(o.at);
    const offer = got.ok ? readOffer(await got.json()) : null;
    if (!offer?.open) return null;
    const tx = await o.build(offer);
    tx.partialSign(o.wallet);
    const r = await o.ask(o.at, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tx: tx.serialize({ requireAllSignatures: false }).toString('base64') }) });
    const said = (await r.json()) as { ok?: unknown; tx?: unknown; left?: unknown; text?: unknown };
    if (said.ok === true && typeof said.tx === 'string') return { tx: said.tx, left: Number.isSafeInteger(said.left) ? (said.left as number) : 0 };
    return typeof said.text === 'string' ? { no: said.text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').slice(0, 300) } : null;
  } catch {
    return null;
  }
}

/** Said when the listing was paid for. */
export const paidForLine = (left: number): string => `Orrery paid for this node\u2019s listing on Solana, its USDC account and the fees of its first payouts. You send nothing${left > 0 ? `. It does the same for the next ${left === 1 ? 'node' : `${left} nodes`}` : ''}`;
export const FIRST_IS_COMING = 'orrerynode.com asks it a first question in a moment and pays for the answer';

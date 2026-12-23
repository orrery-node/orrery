// Orrery pays the Solana listing of the next nodes that join. Until now a node could not be listed before its operator
// had found some SOL and sent it, which is where most people who only wanted to try it stopped. `orrery join
// --paid-by orrerynode.com` builds the one transaction, signs it with the node's wallet and posts it here; it is built again on this side from what it says,
// and only when the two are the same, byte for byte, does the demo's wallet sign it and send it. What goes out is the
// rent of one listing, one USDC account and the fees of a node's first payouts, to a node that answers from outside.
import { type Connection, type Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { ATA_PROGRAM, ins, IX, pda, programId, TOKEN_PROGRAM } from 'orrery-node/dist/chain/program.js';
import { healthUrl, seenSentence, type Seen } from './outside.ts';

/** The last place on the list that is paid for. Three were taken when this began, so it is the next twenty. */
export const PAID_TO = 23;
/** What a node's key gets: about 600 payouts' fees. Well over the 0.002 SOL under which a node asks its operator for more,
 * so one that was told "you send nothing" is not asked for SOL a line later. */
export const NODE_FEES = 3_000_000;
/** The demo pays its own way out of the same wallet, so it never goes under this for a listing. */
export const DEMO_KEEPS = 20_000_000;
export const LISTING_BYTES = 419;
export const USDC_ACCOUNT_BYTES = 165;
/** One place pays for one listing a day. */
export const ONE_EACH_MS = 86_400_000;
/** Solana changes what an account costs now and then, so what was read is asked again after this long. */
export const RENT_MS = 3_600_000;

export type Offered = { open: boolean; left: number; payer: string; rent: number; fees: number };
export type Answer = { ok: true; tx: string; left: number; listing: string; next?: string } | { ok: false; text: string };
export type Desk = {
  conn: Pick<Connection, 'getMinimumBalanceForRentExemption' | 'getBalance' | 'sendRawTransaction' | 'getSignatureStatuses'>;
  payer: Keypair;
  mint: PublicKey;
  /** The address of every listing this server has read. */
  listed(): Iterable<string>;
  /** What a node's address says from here (lib/outside). */
  seen(url: URL): Promise<Seen>;
  log(line: string): void;
  /** Said to the operator once the listing is paid for: what happens next here. */
  next?: string;
  pauseMs?: number;
  now?: () => number;
};

type Asked = { wallet: PublicKey; nodeKey: PublicKey; endpoint: string; manifestHash: Uint8Array };

/** The transaction this pays for, and no other. The same as node/src/provider/paidfor.ts builds. */
export function listingTx(o: Asked & { payer: PublicKey; mint: PublicKey; rent: number; fees: number; blockhash: string }): Transaction {
  const account = (pubkey: PublicKey, isSigner = false, isWritable = false) => ({ pubkey, isSigner, isWritable });
  const tx = new Transaction();
  tx.feePayer = o.payer;
  tx.recentBlockhash = o.blockhash;
  return tx.add(
    SystemProgram.transfer({ fromPubkey: o.payer, toPubkey: o.wallet, lamports: o.rent }),
    ins.registerProvider(o.wallet, o.nodeKey, o.endpoint, o.manifestHash),
    new TransactionInstruction({
      programId: ATA_PROGRAM, data: Buffer.from([1]),
      keys: [account(o.payer, true, true), account(pda.ata(o.wallet, o.mint), false, true), account(o.wallet), account(o.mint), account(SystemProgram.programId), account(TOKEN_PROGRAM)],
    }),
    SystemProgram.transfer({ fromPubkey: o.payer, toPubkey: o.nodeKey, lamports: o.fees }),
  );
}

/** What a posted transaction asks to list, read from its register instruction. Null when it has none. */
export function askedToList(tx: Transaction): Asked | null {
  const reg = tx.instructions.find((i) => i.programId.equals(programId()) && Buffer.from(i.data.subarray(0, 8)).equals(Buffer.from(IX.register_provider)));
  const wallet = reg?.keys[0]?.pubkey;
  if (!reg || !wallet || reg.data.length < 44) return null;
  const n = reg.data.readUInt32LE(40);
  if (n > 200 || reg.data.length !== 44 + n + 32) return null;
  return { wallet, nodeKey: new PublicKey(reg.data.subarray(8, 40)), endpoint: reg.data.subarray(44, 44 + n).toString('utf8'), manifestHash: Uint8Array.from(reg.data.subarray(44 + n)) };
}

const no = (text: string): Answer => ({ ok: false, text });
const NOT_THIS = 'That is not a listing orrerynode.com pays for.';

/** How many places a list of this length leaves. */
const placesLeft = (listed: number): number => Math.max(0, PAID_TO - listed);

/** What the page says is left. The desk's own count once it is up; while it is still starting (`null`, the first moments
 * after a deploy) the same count from the list the page has read, so nobody is told to bring SOL they do not need; and
 * nothing where there is no desk to pay. */
export const placesNow = (desk: { left(): number } | null | undefined, listed: number): number | null => (desk ? desk.left() : desk === null ? placesLeft(listed) : null);

/** One server's desk for this: how many places are left, and whom it has paid for. */
export function payListings(w: Desk): { offer(): Promise<Offered>; pay(posted: unknown, from: string, nowMs: number): Promise<Answer>; left(): number } {
  const paid = new Set<string>();
  const last = new Map<string, number>();
  let most = 0;
  let rents: { at: number; read: Promise<{ rent: number; account: number }> } | null = null;
  let turn: Promise<unknown> = Promise.resolve();
  // A reading of the list that came back short never opens places that were taken.
  const left = () => {
    most = Math.max(most, new Set([...w.listed(), ...paid]).size);
    return placesLeft(most);
  };
  const costs = () => {
    const now = w.now?.() ?? Date.now();
    if (!rents || now - rents.at >= RENT_MS) {
      const read = Promise.all([w.conn.getMinimumBalanceForRentExemption(LISTING_BYTES), w.conn.getMinimumBalanceForRentExemption(USDC_ACCOUNT_BYTES)]).then(([rent, account]) => ({ rent, account }));
      rents = { at: now, read };
      read.catch(() => { rents = null; });
    }
    return rents.read;
  };

  async function one(posted: unknown, from: string, nowMs: number, about: (listing: string) => void): Promise<Answer> {
    if (typeof posted !== 'string' || posted.length > 2_000) return no(NOT_THIS);
    let tx: Transaction;
    let asked: Asked | null;
    try {
      tx = Transaction.from(Buffer.from(posted, 'base64'));
      asked = askedToList(tx);
    } catch {
      return no(NOT_THIS);
    }
    if (!asked || !tx.recentBlockhash) return no(NOT_THIS);
    const { rent, account } = await costs();
    const mine = listingTx({ ...asked, payer: w.payer.publicKey, mint: w.mint, rent, fees: NODE_FEES, blockhash: tx.recentBlockhash });
    if (!mine.serializeMessage().equals(tx.serializeMessage())) return no(NOT_THIS);
    const listing = pda.provider(asked.wallet).toBase58();
    about(listing);
    if (paid.has(listing) || [...w.listed()].includes(listing)) return no('This wallet has a listing already.');
    if (left() === 0) return no('Every listing Orrery pays for is taken.');
    if (nowMs - (last.get(from) ?? -Infinity) < ONE_EACH_MS) return no('Orrery paid for a listing from this network in the last day, and pays for one a day from each.');
    const url = healthUrl(asked.endpoint);
    if (!url) return no(seenSentence({ kind: 'bad_address' }).text);
    const seen = await w.seen(url);
    if (seen.kind !== 'node' || seen.upstream !== 'up') return no(`Orrery pays for a node it can reach. ${seenSentence(seen).text}`);
    if (seen.provider !== listing) return no('Another node answers at that address.');
    if (seen.models === 0) return no('That node serves no model yet.');
    if ((await w.conn.getBalance(w.payer.publicKey, 'confirmed')) < rent + account + NODE_FEES + DEMO_KEEPS) {
      w.log('the wallet that pays for listings is nearly empty');
      return no('The wallet that pays for listings is being filled.');
    }
    tx.partialSign(w.payer);
    // Nothing goes out without the wallet's own signature over the same bytes.
    if (!tx.verifySignatures()) return no(NOT_THIS);
    const sig = await w.conn.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed' });
    // From here on it may land, whatever is heard back: it is counted now, and taken back only when the chain refused it.
    paid.add(listing);
    last.set(from, nowMs);
    for (let i = 0; i < 60; i++) {
      const st = (await w.conn.getSignatureStatuses([sig]).catch(() => null))?.value[0];
      if (st?.err) {
        paid.delete(listing);
        last.delete(from);
        return no('Solana refused the listing. Try again in a minute.');
      }
      if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') {
        w.log(`paid for the listing of ${listing.slice(0, 6)}: ${sig}; ${left()} left`);
        return { ok: true, tx: sig, left: left(), listing, ...(w.next ? { next: w.next } : {}) };
      }
      await new Promise((r) => setTimeout(r, w.pauseMs ?? 1_000));
    }
    return no('The listing was sent and is not on Solana yet. It can still arrive in the next minute.');
  }

  return {
    left,
    offer: async () => ({ open: left() > 0, left: left(), payer: w.payer.publicKey.toBase58(), rent: (await costs()).rent, fees: NODE_FEES }),
    // One at a time, so two posted together cannot both take the last place.
    pay: (posted, from, nowMs) => {
      let who = 'something else';
      const mine = turn.then(() => one(posted, from, nowMs, (listing) => { who = listing.slice(0, 6); }));
      turn = mine.catch(() => { rents = null; });
      // What an operator was told instead of a listing, so whoever runs the site sees where people get stuck. Not where they are.
      return mine.then((r) => {
        if (!r.ok) w.log(`asked to pay for the listing of ${who}, answered: ${r.text}`);
        return r;
      });
    },
  };
}

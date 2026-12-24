// `orrery join --paid-by <site>`: a site pays for this node's listing on Solana. This package names no such site and asks
// none by itself; the operator types the one that offered. The node builds the one transaction, signs it with its wallet
// and hands it over; the site pays, signs and sends. The wallet never signs what it did not build. Whatever goes wrong
// here, the operator is asked for the SOL as before.
import { type Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { ATA_PROGRAM, ins, pda, TOKEN_PROGRAM } from '../chain/program.ts';
import { privateAddress } from '../address.ts';

/** Where a site that pays is asked, when only its name was typed. */
const DESK_PATH = '/api/listing';

/** The address --paid-by means: a name alone is that site over https, and plain http only on this computer or its network.
 * `path`: where that site is asked. `what`: what it pays for, for the person who typed something else. */
export function payerAt(typed: string | undefined, path = DESK_PATH, what = 'offered to pay for the listing'): URL {
  const v = (typed ?? '').trim();
  const at = /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
  // Not URL.parse: Node.js has it from 22, and npx starts this on an older one too, with only a warning.
  const u = v && !v.startsWith('-') && URL.canParse(at) ? new URL(at) : null;
  if (!u || !u.hostname) throw new Error(`--paid-by takes the site that ${what}, as in --paid-by example.com`);
  if (u.username || u.password) throw new Error('--paid-by takes an address without a user name or a password in it');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && privateAddress(u.href))) throw new Error('--paid-by takes an https address');
  if (u.pathname === '/') u.pathname = path;
  return u;
}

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

/** Paid, with how many more it pays for and what the site does next, in its words; or why not, in words for the operator. */
export type Paid = { tx: string; left: number; next?: string } | { no: string };

const words = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, 300) : undefined);

/** Asks the site to pay for this node's listing. */
export async function askToPay(o: {
  at: URL; ask: (url: string, init?: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
  wallet: Keypair; build: (offer: Offer) => Promise<Transaction>;
}): Promise<Paid> {
  const site = o.at.host, silent = { no: `${site} could not be asked to pay for the listing just now.` };
  try {
    const got = await o.ask(o.at.href);
    const offer = got.ok ? readOffer(await got.json()) : null;
    if (!offer) return silent;
    if (!offer.open) return { no: `${site} pays for no listing right now.` };
    // The one who pays is somebody else: this wallet signs for its own listing and for no money of its own.
    if (offer.payer === o.wallet.publicKey.toBase58()) return silent;
    const tx = await o.build(offer);
    tx.partialSign(o.wallet);
    const r = await o.ask(o.at.href, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tx: tx.serialize({ requireAllSignatures: false }).toString('base64') }) });
    const said = (await r.json()) as { ok?: unknown; tx?: unknown; left?: unknown; next?: unknown; text?: unknown };
    if (said.ok === true && typeof said.tx === 'string') {
      const next = words(said.next);
      return { tx: said.tx, left: Number.isSafeInteger(said.left) ? (said.left as number) : 0, ...(next ? { next } : {}) };
    }
    const no = words(said.text);
    return no ? { no } : silent;
  } catch {
    return silent;
  }
}

/** Said when the listing was paid for. */
export const paidForLine = (site: string, left: number): string => `${site} paid for this node\u2019s listing on Solana, its USDC account and the fees of its first payouts. You send nothing${left > 0 ? `. It does the same for the next ${left === 1 ? 'node' : `${left} nodes`}` : ''}`;

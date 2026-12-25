// Burn on every answer: a provider may pledge, in the price list it pins on chain, to spend a share of every USDC it
// redeems on buying the network token and burning it. The settlement program is not involved and still takes nothing;
// the pledge is the provider's own, and anyone can check it: redeemed USDC is on the provider's account, and each burn
// is a token burn signed by the provider's wallet.
import { existsSync, readFileSync } from 'node:fs';
import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { Sheet } from './book.ts';
import { pda } from './chain/program.ts';
import { sendNoted, type Sending } from './chain/send.ts';
import { burnChecked } from './chain/token.ts';
import { writePrivate } from './keys.ts';

/** One buy-and-burn: USDC spent (base units), tokens burned (base units), and the two transactions that prove it. */
export type BurnReceipt = { at: number; usdc: string; burned: string; swapTx: string; burnTx: string };

/** Turns USDC into the network token in the provider's own wallet. Jupiter on mainnet; a local desk in the rehearsal. */
export type Swapper = (usdcUnits: bigint, sending?: Sending) => Promise<{ tx: string; tokens: bigint }>;
/** Burns tokens from the provider's wallet and returns the transaction. */
export type Burner = (tokens: bigint, sending?: Sending) => Promise<string>;
/** What became of a transaction that was sent: what it bought and burned, or null when it failed or can no longer land.
 * Throws while nobody can say yet. */
export type Fate = (tx: string, until: number) => Promise<{ bought: bigint; burned: bigint } | null>;

type Sent = { tx: string; until: number };
/** `buying`: a buy that was sent and not heard of. `bought`: tokens already paid for whose burn is not known to have
 * landed, with the burn that was sent for them, if one was. */
export type BurnBook = {
  spent: bigint;
  burned: bigint;
  receipts: BurnReceipt[];
  buying?: Sent & { usdc: string };
  bought?: { usdc: string; tokens: string; swapTx: string; burning?: Sent };
};

/** USDC the pledge owes right now: the share of everything redeemed so far, minus what has already been spent. */
export function burnDue(redeemed: bigint, shareBps: number, spent: bigint): bigint {
  const owed = (redeemed * BigInt(shareBps)) / 10_000n;
  return owed > spent ? owed - spent : 0n;
}

/** How much of its pledge a provider has kept, 0 to 1, from numbers a router reads on chain itself. A provider with
 * nothing redeemed has nothing to keep yet. */
export function pledgeKept(redeemed: bigint, shareBps: number, verifiedSpent: bigint): number {
  const owed = (redeemed * BigInt(shareBps)) / 10_000n;
  if (owed <= 0n) return 1;
  return Math.min(1, Number((verifiedSpent * 1_000_000n) / owed) / 1_000_000);
}

export const loadBook = (path: string): BurnBook => bookIn(existsSync(path) ? readFileSync(path, 'utf8') : null);
function bookIn(text: string | null): BurnBook {
  if (text === null) return { spent: 0n, burned: 0n, receipts: [] };
  const raw = JSON.parse(text) as { spent: string; burned: string; receipts: BurnReceipt[] } & Pick<BurnBook, 'buying' | 'bought'>;
  return { spent: BigInt(raw.spent), burned: BigInt(raw.burned), receipts: raw.receipts ?? [], ...(raw.buying ? { buying: raw.buying } : {}), ...(raw.bought ? { bought: raw.bought } : {}) };
}

const bookText = (b: BurnBook) => JSON.stringify({ ...b, spent: b.spent.toString(), burned: b.burned.toString() }, null, 1);

export const saveBook = (path: string, b: BurnBook) => writePrivate(path, bookText(b));

/** Buys and burns what the pledge owes, if it is at least `minUnits` (swaps below a few cents are not worth their
 * fee). Each transaction is written in the book before it is sent, and what became of it is asked before anything is
 * sent again: a crash or a connection that goes away in the middle neither buys twice nor burns twice. */
export async function burnOnce(o: { path: string; redeemed: bigint; shareBps: number; minUnits: bigint; swap: Swapper; burn: Burner; fate?: Fate; now?: () => number }): Promise<BurnReceipt | null> {
  const sheet = new Sheet(o.path), book = bookIn(sheet.read()), save = () => sheet.write(bookText(book));
  const became = async ({ tx, until }: Sent) => {
    // Without a way to ask, money that may have moved is left alone rather than moved a second time.
    if (!o.fate) throw new Error(`${tx} was sent and is not known to have landed`);
    return o.fate(tx, until);
  };
  const hold = (usdc: string, tokens: bigint, swapTx: string) => {
    delete book.buying;
    book.spent += BigInt(usdc);
    book.bought = { usdc, tokens: tokens.toString(), swapTx };
    save();
    return book.bought;
  };
  if (book.buying) {
    const { usdc, tx } = book.buying, did = await became(book.buying);
    if (did?.bought) hold(usdc, did.bought, tx);
    else {
      delete book.buying;
      save();
    }
  }
  let holding = book.bought;
  if (!holding) {
    const due = burnDue(o.redeemed, o.shareBps, book.spent), usdc = due.toString();
    if (due < o.minUnits || due === 0n) return null;
    const { tx, tokens } = await o.swap(due, (sent, until) => {
      book.buying = { usdc, tx: sent, until };
      save();
    });
    holding = hold(usdc, tokens, tx);
  }
  const { usdc, swapTx, burning } = holding, tokens = BigInt(holding.tokens);
  const landed = burning && (await became(burning))?.burned === tokens ? burning.tx : null;
  const burnTx = landed ?? (await o.burn(tokens, (tx, until) => {
    book.bought = { usdc, tokens: tokens.toString(), swapTx, burning: { tx, until } };
    save();
  }));
  const receipt: BurnReceipt = { at: (o.now ?? Date.now)(), usdc, burned: tokens.toString(), swapTx, burnTx };
  delete book.bought;
  book.burned += tokens;
  book.receipts.push(receipt);
  save();
  return receipt;
}

/** A token burn from the wallet's own token account: the supply goes down by exactly that much, on chain. */
export function splBurner(conn: Connection, wallet: Keypair, mint: PublicKey, decimals: number, tokenProgram?: PublicKey): Burner {
  return (tokens, sending) => {
    const from = pda.ata(wallet.publicKey, mint, tokenProgram);
    return sendNoted(conn, new Transaction().add(burnChecked({ from, mint, owner: wallet.publicKey, units: tokens, decimals, program: tokenProgram })), wallet, sending);
  };
}

/** Asks Solana what became of a transaction this wallet sent. */
export function fateOn(conn: Pick<Connection, 'getBlockHeight' | 'getSignatureStatuses' | 'getParsedTransaction'>, wallet: PublicKey, usdcMint: PublicKey, mint: PublicKey): Fate {
  return async (tx, until) => {
    // The height first: a transaction that lands between the two questions is then seen by the second.
    const height = await conn.getBlockHeight('confirmed'), at = (await conn.getSignatureStatuses([tx], { searchTransactionHistory: true })).value[0];
    if (!at && height > until) return null;
    const seen = at ? ((await conn.getParsedTransaction(tx, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 })) as ParsedTx) : null;
    if (!seen) throw new Error(`Solana does not say yet whether ${tx} landed`);
    if (seen.meta?.err) return null;
    const me = wallet.toBase58(), token = mint.toBase58();
    return { bought: boughtIn(seen, usdcMint.toBase58(), token, me).tokens, burned: burnedIn(seen, token, me) };
  };
}

type Bal = { mint: string; owner?: string; uiTokenAmount: { amount: string } };
type ParsedIx = { parsed?: { type?: string; info?: { mint?: string; authority?: string; amount?: string; tokenAmount?: { amount: string } } } };
export type ParsedTx = { meta: { err: unknown; preTokenBalances?: Bal[] | null; postTokenBalances?: Bal[] | null; innerInstructions?: { instructions: ParsedIx[] }[] | null } | null; transaction: { message: { instructions: ParsedIx[] } } } | null;

const held = (list: Bal[] | null | undefined, owner: string, mint: string) => (list ?? []).filter((b) => b.owner === owner && b.mint === mint).reduce((n, b) => n + BigInt(b.uiTokenAmount.amount), 0n);

/** Tokens a transaction burned from `owner`'s account of `mint`: 0 unless it succeeded and the wallet itself signed the burn. */
export function burnedIn(tx: ParsedTx, mint: string, owner: string): bigint {
  if (!tx?.meta || tx.meta.err) return 0n;
  const all = [...tx.transaction.message.instructions, ...(tx.meta.innerInstructions ?? []).flatMap((x) => x.instructions)];
  let n = 0n;
  for (const i of all) {
    const p = i.parsed;
    if ((p?.type === 'burnChecked' || p?.type === 'burn') && p.info?.mint === mint && p.info.authority === owner) n += BigInt(p.info.tokenAmount?.amount ?? p.info.amount ?? '0');
  }
  return n;
}

/** What a buy did to `owner`'s balances: settlement tokens that left and network tokens that arrived. */
export function boughtIn(tx: ParsedTx, usdcMint: string, mint: string, owner: string): { usdc: bigint; tokens: bigint } {
  if (!tx?.meta || tx.meta.err) return { usdc: 0n, tokens: 0n };
  const usdc = held(tx.meta.preTokenBalances, owner, usdcMint) - held(tx.meta.postTokenBalances, owner, usdcMint);
  const tokens = held(tx.meta.postTokenBalances, owner, mint) - held(tx.meta.preTokenBalances, owner, mint);
  return { usdc: usdc > 0n ? usdc : 0n, tokens: tokens > 0n ? tokens : 0n };
}

/** A receipt counts for what the chain shows, never for what it claims: the burn must be the wallet's own burn of the
 * network token, and the spend is the USDC that left the wallet in the buy, as long as the buy brought in at least
 * the tokens that were burned. */
export function verifyReceipt(r: BurnReceipt, swap: ParsedTx, burn: ParsedTx, usdcMint: string, mint: string, owner: string): { usdc: bigint; burned: bigint } {
  const burned = burnedIn(burn, mint, owner);
  const b = boughtIn(swap, usdcMint, mint, owner);
  if (burned === 0n || r.swapTx === r.burnTx || b.tokens < burned) return { usdc: 0n, burned: 0n };
  const claimed = BigInt(r.usdc);
  return { usdc: b.usdc < claimed ? b.usdc : claimed, burned };
}

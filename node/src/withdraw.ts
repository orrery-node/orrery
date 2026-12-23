// `orrery withdraw`: what a node earns is paid to its wallet, and the wallet `orrery join` makes is a file on this
// computer, often with no SOL in it at all. This sends the money on to an address its operator chose, and the node's own
// key pays for the transfer when the wallet cannot.
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { TOKEN_PROGRAM } from './chain/program.ts';
import { TOKEN_2022_PROGRAM } from './meteora.ts';

/** What Solana takes for each signature on a transaction. */
const SIGNATURE_FEE = 5_000;

/** The address that was typed. What is no Solana address is said before anything is read. */
export function whereTo(typed: string | undefined): PublicKey {
  const v = (typed ?? '').trim();
  if (!v || v.startsWith('-')) throw new Error('withdraw takes the address to send to: --to <a Solana address of yours>, the one your wallet app shows under Receive');
  if (/^0x[0-9a-f]+$/i.test(v)) throw new Error(`${v} is an address on another chain, such as Ethereum or Base. This sends on Solana, so it takes a Solana address`);
  try {
    const at = new PublicKey(v);
    if (at.toBase58() === v) return at;
  } catch {
    // Said below.
  }
  throw new Error(`${v} is not a Solana address. Copy it from your wallet app rather than typing it`);
}

/** Why money must not go to this address, or null. A transfer cannot be taken back, so an address that no wallet stands
 * behind is refused. `on` is what Solana has there now: nothing yet, for a new wallet. */
export function badDestination(to: PublicKey, o: { wallet: PublicKey; nodeKey?: PublicKey; on: { owner: PublicKey; executable: boolean } | null }): string | null {
  const at = to.toBase58();
  if (to.equals(o.wallet)) return `${at} is the wallet the money is in already`;
  if (o.nodeKey && to.equals(o.nodeKey)) return `${at} is this node\u2019s own key, which only pays fees. Give the address of a wallet of yours`;
  if (o.on && (o.on.owner.equals(TOKEN_PROGRAM) || o.on.owner.equals(TOKEN_2022_PROGRAM))) return `${at} is a token or a token account, not a wallet. Give the address of the wallet itself`;
  if (o.on && (o.on.executable || !o.on.owner.equals(SystemProgram.programId))) return `${at} belongs to a program, not to a wallet. Give the address of a wallet of yours`;
  // An address no key can sign for is a vault some program looks after, or a mistake. One that is in use is the first.
  if (!o.on && !PublicKey.isOnCurve(to.toBytes())) return `${at} is an address no key belongs to, and nothing is there. Give the address of a wallet of yours`;
  return null;
}

/** How much to send, in the token's smallest units: everything unless an amount was typed. */
export function howMuch(typed: string | undefined, held: bigint, token: { symbol: string; decimals: number }): bigint {
  const v = (typed ?? 'all').trim();
  if (v === 'all') return held;
  const m = /^\$?(\d{1,15})(?:\.(\d+))?$/.exec(v);
  if (!m) throw new Error(`--amount takes a number of ${token.symbol}, such as 12.5, not ${v}`);
  const part = (m[2] ?? '').replace(/0+$/, '');
  if (part.length > token.decimals) throw new Error(`${token.symbol} has ${token.decimals} decimals, and ${v} has more`);
  const units = BigInt(m[1]) * 10n ** BigInt(token.decimals) + BigInt(part.padEnd(token.decimals, '0') || '0');
  if (units === 0n) throw new Error('--amount takes more than nothing');
  if (units > held) throw new Error(`the wallet has ${amountText(held, token)}, less than ${amountText(units, token)}`);
  return units;
}

/** 12500000 as "12.5 USDC". */
export function amountText(units: bigint, token: { symbol: string; decimals: number }): string {
  const s = units.toString().padStart(token.decimals + 1, '0'), cut = s.length - token.decimals;
  const part = s.slice(cut).replace(/0+$/, '');
  return `${s.slice(0, cut).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${part ? `.${part}` : ''} ${token.symbol}`;
}

/** Who pays for the transfer: the wallet when it can, else the node's own key, else nobody. Solana refuses a payer that
 * would be left with something, but less than the least an account may hold (`keep`). `opens` is the rent of the token
 * account the address does not have yet. */
export function whoPays(o: { wallet: number; key: number | null; opens: number; keep: number }): { by: 'wallet' | 'key' | null; cost: number } {
  const can = (have: number, cost: number) => have === cost || have >= cost + o.keep;
  const alone = SIGNATURE_FEE + o.opens, both = 2 * SIGNATURE_FEE + o.opens;
  if (can(o.wallet, alone)) return { by: 'wallet', cost: alone };
  return o.key !== null && can(o.key, both) ? { by: 'key', cost: both } : { by: null, cost: alone };
}

const sol = (lamports: number) => (Math.ceil(lamports / 1_000) / 1_000_000).toFixed(6);

/** Said when neither can pay: what it costs, where to send it, and the way around it. */
export function nobodyPays(o: { wallet: string; have: number; cost: number; opens: number; keep: number; symbol: string }): string {
  const short = sol(o.cost + o.keep - o.have);
  return o.opens
    ? `that address has never held ${o.symbol} on Solana, and opening its account costs ${sol(o.opens)} SOL, more than this node has left. Send ${short} SOL to the node\u2019s wallet ${o.wallet} and try again, or give an address that has held ${o.symbol} before`
    : `sending costs ${sol(o.cost)} SOL, and neither the wallet nor the node\u2019s key has it. Send ${short} SOL to the node\u2019s wallet ${o.wallet} and try again`;
}

export type Token = { mint: PublicKey; program: PublicKey; symbol: string; decimals: number };

/** The account that holds this token for an owner. */
export const tokenAccount = (owner: PublicKey, t: Pick<Token, 'mint' | 'program'>): PublicKey => getAssociatedTokenAddressSync(t.mint, owner, true, t.program);

/** The transfer: the address's token account is opened when it has none, and the amount goes from the wallet to it. */
export function withdrawal(o: { wallet: PublicKey; payer: PublicKey; to: PublicKey; token: Token; units: bigint }): Transaction {
  const { mint, program, decimals } = o.token, into = tokenAccount(o.to, o.token);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(o.payer, into, o.to, mint, program),
    createTransferCheckedInstruction(tokenAccount(o.wallet, o.token), mint, into, o.wallet, o.units, decimals, [], program),
  );
  tx.feePayer = o.payer;
  return tx;
}

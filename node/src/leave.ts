// `orrery leave`: the way out, as short as the way in. A node that is only switched off stays on the list, where routers
// keep asking for it, and what was signed to it waits on this computer. This closes the listing first, so nothing new is
// sent, then lets the node finish, then has it paid. Each step can be stopped at: typed again, it goes on from there.
import { Transaction, type PublicKey } from '@solana/web3.js';
import { ins } from './chain/program.ts';
import { usd } from './pricing.ts';
import { whoPays } from './withdraw.ts';

/** Where the node runs: the computer keeps it on (`join --always-on`), somewhere this command cannot stop it from, or
 * nowhere. */
export type Runs = 'kept' | 'elsewhere' | 'no';
export type Standing = { listing: 'open' | 'closed' | 'none'; runs: Runs; waiting: bigint };

/** Whether this node has left already. */
export const hasLeft = (s: Standing): boolean => s.listing !== 'open' && s.runs === 'no' && s.waiting === 0n;

/** What leaving does, before it is asked for. Only what is still to be done. */
export function leaveLines(name: string, listing: string, s: Standing): string[] {
  const paid = s.runs !== 'no' ? 'what routers have signed to it is paid out to its wallet' : `$${usd(s.waiting)} signed to it is paid out to its wallet`;
  const steps = [
    ...(s.listing === 'open' ? ['its listing on Solana closes, so routers send it nothing new'] : []),
    ...(s.runs === 'kept' ? ['it finishes the answers it is giving and stops, and no longer starts with this computer'] : []),
    ...(s.runs === 'elsewhere' ? ['it finishes the answers it is giving, once you stop it where it runs'] : []),
    ...(s.runs !== 'no' || s.waiting > 0n ? [paid] : []),
  ];
  return [`"${name}" leaves the network${s.listing === 'none' ? '' : `, listed as ${listing}`}:`, ...steps.map((l, i) => `  ${i + 1}. ${l}`)];
}

/** Said when the node runs where only its operator can stop it. */
export const STOP_IT = 'now stop the node where it runs: Ctrl-C in its window, or the program that keeps it on. It finishes its answers first. Waiting for it';

/** Closes the listing. Its wallet signs, and whoever can pays the fee: that wallet, else the node's own key. Null when
 * neither can. */
export function closing(o: { wallet: PublicKey; nodeKey: PublicKey; inWallet: number; onKey: number; keep: number }): { tx: Transaction; by: 'wallet' | 'key' } | null {
  const { by } = whoPays({ wallet: o.inWallet, key: o.onKey, opens: 0, keep: o.keep });
  if (!by) return null;
  const tx = new Transaction().add(ins.updateProvider(o.wallet, { active: false }));
  tx.feePayer = by === 'key' ? o.nodeKey : o.wallet;
  return { tx, by };
}

/** Said when neither can pay: a payer Solana leaves with less than the least an account may hold is refused. */
export const cannotClose = (wallet: string, have: number, keep: number): string =>
  `closing the listing costs 0.000005 SOL, and neither the wallet nor the node\u2019s key has it to spare. Send ${(Math.ceil((keep + 5_000 - have) / 1_000) / 1e6).toFixed(6)} SOL to the wallet ${wallet} and try again. Nothing was changed`;

/** The end: what the node earned while it was here, where the money is, and the way back. */
export function leftLines(o: { earned: bigint; held: bigint; wallet: string; dir: string; typed: string }): string[] {
  return [
    `left.${o.earned > 0n ? ` This node earned $${usd(o.earned)} while it was listed` : ''}`,
    ...(o.held > 0n ? [`$${usd(o.held)} is in its wallet ${o.wallet}. To send it to a wallet of yours: ${o.typed} withdraw --to <its Solana address>`] : []),
    `nothing on this computer was deleted: its wallet, its keys and its settings are in ${o.dir}. To come back: ${o.typed} join, which opens the same listing again and pays no rent for it`,
  ];
}

// The demo signs a payment for every answer, and the node takes the money out when it adds up to five cents: at a few
// questions a day that is weeks. The program lets anyone hand in a signed payment, and pays it only to the wallet the
// node is listed under. So once a day the demo hands in its own, whatever the amount, and pays the fee: what a node
// earned here reaches its wallet, whichever version it runs and whether or not its key holds any SOL. A node that has
// stopped answering does not wait for its day: after a restart this server asks each node for the last payment it holds,
// and one that is off could not say.
import { PublicKey, Transaction, type Connection, type Keypair } from '@solana/web3.js';
import { decodeChannel } from 'orrery-node/dist/chain/program.js';
import { sendFresh } from 'orrery-node/dist/chain/send.js';
import { decodeVoucher, redeemInstructions } from 'orrery-node/dist/chain/voucher.js';

export const PAYDAY_MS = 86_400_000;
/** At most this many a round, so a long list never holds the demo up; the rest go out the next round. */
export const MOST_A_ROUND = 20;

export type Signed = { provider: string; channel: string; cumulative: bigint; voucher: string | null; openedAt: number };

/** Nodes that have stopped answering, and how much of each channel has been handed in, so that one is looked at once. */
export type Away = { is(provider: string): boolean; handed: Map<string, bigint> };

/** The channels whose node is due its money: something signed, and a day since the demo last looked at paying it out, or
 * since the channel opened; or at once when its node has gone off with something not handed in yet. The longest waiting
 * first. `team` are nodes the demo's own people run. */
export function duePayouts(list: readonly Signed[], lookedAt: ReadonlyMap<string, number>, team: readonly string[], nowMs: number, away?: Away): Signed[] {
  const since = (c: Signed) => lookedAt.get(c.channel) ?? c.openedAt;
  const left = (c: Signed) => !!away?.is(c.provider) && c.cumulative > (away.handed.get(c.channel) ?? 0n);
  return list
    .filter((c) => c.voucher !== null && c.cumulative > 0n && !team.includes(c.provider) && (nowMs - since(c) >= PAYDAY_MS || left(c)))
    .sort((a, b) => since(a) - since(b))
    .slice(0, MOST_A_ROUND);
}

/** Why a payout did not go through, in one line: what the chain's check said and its last log line, never an address of ours. */
export function whyNot(e: unknown): string {
  const m = (e as Error)?.message ?? String(e);
  const said = /^Message: (.*?)\.? *$/m.exec(m)?.[1] ?? m.split('\n')[0].trim();
  const logs = (e as { logs?: unknown })?.logs;
  const last = Array.isArray(logs) ? logs.at(-1) : undefined;
  return [said, last].filter(Boolean).join(' | ').replace(/https?:\/\/\S+/g, 'the RPC').slice(0, 300);
}

/** Sends every node that is due what the demo has signed to it. One read for all of them and one transaction each; a
 * node that has already taken its money costs nothing more than the read. Returns what went out. */
export async function payOut(o: {
  conn: Connection; wallet: Keypair; session: PublicKey; mint: PublicKey; list: readonly Signed[]; lookedAt: Map<string, number>; team: readonly string[];
  walletOf(provider: string): PublicKey | undefined; nowMs: number; log(line: string): void; away?: Away;
}): Promise<{ provider: string; units: bigint; tx: string }[]> {
  const due = duePayouts(o.list, o.lookedAt, o.team, o.nowMs, o.away);
  if (!due.length) return [];
  const infos = await o.conn.getMultipleAccountsInfo(due.map((c) => new PublicKey(c.channel)), 'confirmed');
  const sent: { provider: string; units: bigint; tx: string }[] = [];
  for (const [i, c] of due.entries()) {
    const info = infos[i];
    const to = o.walletOf(c.provider);
    if (!info || !to) continue;
    const ch = decodeChannel(info.data);
    const voucher = decodeVoucher(c.voucher!);
    const units = (voucher.cumulative < ch.deposit ? voucher.cumulative : ch.deposit) - ch.redeemed;
    if (units > 0n) {
      try {
        const ixs = redeemInstructions({ caller: o.wallet.publicKey, providerAuthority: to, channel: new PublicKey(c.channel), mint: o.mint, sessionKey: o.session, voucher });
        const tx = await sendFresh(o.conn, () => new Transaction().add(...ixs), [o.wallet]);
        sent.push({ provider: c.provider, units, tx });
        o.log(`paid out ${units} units to the wallet of ${c.provider.slice(0, 6)}: ${tx}`);
      } catch (e) {
        o.log(`payout to ${c.provider.slice(0, 6)}: ${whyNot(e)}; it is tried again within the hour`);
        continue;
      }
    }
    o.lookedAt.set(c.channel, o.nowMs);
    o.away?.handed.set(c.channel, voucher.cumulative);
  }
  return sent;
}

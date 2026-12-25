// A desk that charges can send a share of what it is paid to $OREY: `orrery desk --charge 0.01 --burn 50` buys the token
// on the market with half of every payment and burns it. The desk's owner chooses the share, and the program on Solana
// still takes nothing. Buys wait until they are worth their two network fees, and no answer waits for one.
import { existsSync, readFileSync } from 'node:fs';
import { PublicKey, type Connection, type Keypair } from '@solana/web3.js';
import { burnDue, burnOnce, loadBook, fateOn, splBurner, type Burner, type BurnReceipt, type Fate, type Swapper } from '../burn.ts';
import { jupiterSwapper } from '../burn-jupiter.ts';
import { decodeConfig, pda } from '../chain/program.ts';
import { writePrivate } from '../keys.ts';
import { usdOf } from '../x402.ts';

/** The smallest buy, in millionths of a dollar: ten cents, so the fees of a buy and a burn stay a few percent of it. */
export const SMALLEST_BUY = 100_000n;

export type Market = { swap: Swapper; burn: Burner; fate?: Fate };
/** What the desk tells anybody who asks, dollars and tokens as people write them. */
export type ShareState = {
  percent: number;
  since: string;
  paid: string;
  spent: string;
  waiting: string;
  burned: string;
  last: { at: string; usd: string; burned: string; buy: string; burn: string }[];
};

/** The percent somebody typed, in basis points: 50 is 5000, 2.5 is 250. */
export const shareOf = (percent: number): number => partOf(percent, '--burn');
export function partOf(percent: number, option: string): number {
  const bps = Math.round(percent * 100);
  if (!Number.isFinite(percent) || bps < 1 || bps > 10_000 || Math.abs(bps - percent * 100) > 1e-6) throw new Error(`${option} is a percent of what each answer is paid, from 0.01 to 100`);
  return bps;
}

/** The address of $OREY, as the program on Solana has it. */
export async function networkToken(conn: Connection, without: string): Promise<PublicKey> {
  const config = await conn.getAccountInfo(pda.config()), token = config ? decodeConfig(config.data).bondMint : PublicKey.default;
  if (token.equals(PublicKey.default)) throw new Error(`the network token is not set on this program, so ${without}`);
  return token;
}

/** Buys and burns with the desk's own wallet, on the market the network token trades on. */
export async function marketOf(conn: Connection, wallet: Keypair, paidIn: PublicKey): Promise<{ market: Market; decimals: number }> {
  const token = await networkToken(conn, '--burn has nothing to buy');
  const info = (await conn.getParsedAccountInfo(token)).value, tokenProgram = info?.owner;
  const decimals = (info?.data as { parsed?: { info?: { decimals?: number } } } | undefined)?.parsed?.info?.decimals ?? 6;
  return {
    decimals,
    market: {
      swap: jupiterSwapper(conn, wallet, paidIn, token, { tokenProgram }),
      burn: splBurner(conn, wallet, token, decimals, tokenProgram),
      fate: fateOn(conn, wallet.publicKey, paidIn, token),
    },
  };
}

export class BurnShare {
  private paid = 0n;
  private since: number;
  private working: Promise<void> | null = null;
  private readonly now: () => number;
  private readonly ledger: string;
  private readonly book: string;

  constructor(private readonly o: { dir: string; bps: number; market: Market; decimals?: number; smallest?: bigint; log: (line: string) => void; now?: () => number }) {
    this.now = o.now ?? Date.now;
    this.since = this.now();
    this.ledger = `${o.dir}/paid.json`;
    this.book = `${o.dir}/burns.json`;
    if (!existsSync(this.ledger)) return;
    const kept = JSON.parse(readFileSync(this.ledger, 'utf8')) as { paid: string; since: number };
    this.paid = BigInt(kept.paid);
    this.since = kept.since;
  }

  /** An answer was paid for on Solana. Whoever paid gets it whatever happens here. */
  took(units: bigint): void {
    this.paid += units;
    try {
      writePrivate(this.ledger, JSON.stringify({ paid: this.paid.toString(), since: this.since }));
    } catch (e) {
      this.o.log(`what answers were paid could not be written down, and is with the next one: ${(e as Error).message}`);
    }
    void this.work();
  }

  /** Waits for a buy that is on its way, so a desk that stops does not forget it. */
  async idle(): Promise<void> {
    await this.working;
  }

  /** Buys and burns what is due. One at a time: a payment that arrives meanwhile is counted by the next. */
  work(): Promise<void> {
    this.working ??= this.once().finally(() => (this.working = null));
    return this.working;
  }

  private async once(): Promise<void> {
    try {
      // Again after each one: what an earlier buy left behind comes first, and what is due since then after it.
      for (;;) {
        const r = await burnOnce({ path: this.book, redeemed: this.paid, shareBps: this.o.bps, minUnits: this.o.smallest ?? SMALLEST_BUY, now: this.now, ...this.o.market });
        if (!r) return;
        this.o.log(`bought ${this.tokens(r.burned)} $OREY with $${usdOf(BigInt(r.usdc))} of what answers were paid, and burned it (buy ${r.swapTx}, burn ${r.burnTx})`);
      }
    } catch (e) {
      this.o.log(`the share for $OREY waits for the next payment: ${(e as Error).message.split('\n')[0].slice(0, 160)}`);
    }
  }

  private tokens(units: string): string {
    return (Number(units) / 10 ** (this.o.decimals ?? 6)).toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  /** What anybody who asks the desk is told, with the transactions to check it by. */
  state(): ShareState {
    const b = loadBook(this.book);
    const row = (r: BurnReceipt) => ({ at: new Date(r.at).toISOString(), usd: usdOf(BigInt(r.usdc)), burned: this.tokens(r.burned), buy: r.swapTx, burn: r.burnTx });
    return {
      percent: this.o.bps / 100,
      since: new Date(this.since).toISOString(),
      paid: usdOf(this.paid),
      spent: usdOf(b.spent),
      waiting: usdOf(burnDue(this.paid, this.o.bps, b.spent)),
      burned: this.tokens(b.burned.toString()),
      last: b.receipts.slice(-5).reverse().map(row),
    };
  }
}

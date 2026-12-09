// How many requests a node takes from one wallet a minute (provider.json "perWalletPerMinute"), and the higher number
// it takes from a wallet that gets its $OREY holder price ("holderPerWalletPerMinute"). A request past it is turned
// away as busy before anything is signed or owed, so its router asks the next node. The count is the requests the node
// let in over the last 60 seconds; one it turned away does not count, so a wallet is never held back longer than that.

/** The most requests a minute a node may set for one wallet. */
export const MAX_PER_MINUTE = 100_000;

/** A node's "perWalletPerMinute" and "holderPerWalletPerMinute" from provider.json: nothing (no cap), or how many
 * requests a minute it takes from one wallet and from one that gets its holder price (the same when not set). The
 * holder number is above the other and needs holder tiers, to know who a holder is. */
export function checkWalletCap(n: unknown, holders: unknown, holderPrices: boolean): { perMinute: number; holders: number } | null {
  if (n === undefined) {
    if (holders !== undefined) throw new Error('"holderPerWalletPerMinute" lets $OREY holders send more requests a minute than "perWalletPerMinute": set "perWalletPerMinute" too');
    return null;
  }
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_PER_MINUTE) throw new Error(`"perWalletPerMinute" must be a whole number from 1 to ${MAX_PER_MINUTE} (how many requests the node takes from one wallet a minute), not ${JSON.stringify(n)}`);
  if (holders === undefined) return { perMinute: n, holders: n };
  if (!holderPrices) throw new Error('"holderPerWalletPerMinute" is for wallets that get your holder price: set "holder" tiers too');
  if (typeof holders !== 'number' || !Number.isInteger(holders) || holders <= n || holders > MAX_PER_MINUTE) throw new Error(`"holderPerWalletPerMinute" must be a whole number above "perWalletPerMinute" (${n}) and at most ${MAX_PER_MINUTE}, not ${JSON.stringify(holders)}`);
  return { perMinute: n, holders };
}

/** What a node says when it turns a request away for its wallet's cap: how many it takes from one wallet a minute, and
 * the higher number for a wallet with its $OREY holder price when it has one. */
export function walletCapMessage(sent: number, holder: boolean, perMinute: number, holders: number): string {
  const head = `this wallet sent ${sent} ${sent === 1 ? 'request' : 'requests'} to this node in the last minute, the most it takes from one wallet`;
  if (holders <= perMinute) return `${head}; ask another node`;
  return holder ? `${head}, even with its $OREY holder price; ask another node` : `${head} (${holders} from a wallet that gets its $OREY holder price); ask another node`;
}

export type WalletCapState = { perMinute: number; holders: number; turnedAway: number; holdersPast: number };

/** "up to 2 requests a minute from one wallet, 5 from a wallet that gets the $OREY holder price; answered 3 from holders
 * past the 2 everyone else gets; turned away 1 over the cap". `provider status` and the node's console both say it; the
 * console carries this function's own source, so it refers to nothing outside itself. */
export function walletCapSentence(s: WalletCapState): string {
  const head = 'up to ' + s.perMinute.toLocaleString('en-US') + ' ' + (s.perMinute === 1 ? 'request' : 'requests') + ' a minute from one wallet';
  const parts = [s.holders > s.perMinute ? head + ', ' + s.holders.toLocaleString('en-US') + ' from a wallet that gets the $OREY holder price' : head];
  if (s.holdersPast) parts.push('answered ' + s.holdersPast + ' from holders past the ' + s.perMinute.toLocaleString('en-US') + ' everyone else gets');
  if (s.turnedAway) parts.push('turned away ' + s.turnedAway + ' over the cap');
  return parts.join('; ');
}

/** `orrery provider status`: "  per wallet            up to 2 requests a minute from one wallet, 5 from …". */
export function walletCapLine(s: WalletCapState): string {
  return `  per wallet            ${walletCapSentence(s)}`;
}

export class WalletCap {
  /** When each wallet's requests the node let in arrived, over the last window, the wallet used longest ago first. */
  private seen = new Map<string, number[]>();
  private away = 0;
  private past = 0;

  constructor(readonly perMinute: number, readonly holders: number, readonly maxWallets = 10_000, readonly windowMs = 60_000) {}

  /** Whether a request from this wallet at this holder discount (basis points, 0 for none) may come in now. `past`: a
   * holder let in past the number everyone else gets. Turned away: the cap it met, how many it sent, and when to ask
   * again, in seconds. */
  admit(wallet: string, off: number, now = Date.now()): { ok: true; past: boolean } | { ok: false; cap: number; sent: number; retryAfterS: number } {
    const times = (this.seen.get(wallet) ?? []).filter((t) => t > now - this.windowMs);
    this.seen.delete(wallet);
    const cap = off > 0 ? this.holders : this.perMinute;
    if (times.length >= cap) {
      this.seen.set(wallet, times);
      this.away += 1;
      return { ok: false, cap, sent: times.length, retryAfterS: Math.max(1, Math.ceil((times[times.length - cap] + this.windowMs - now) / 1000)) };
    }
    const past = off > 0 && times.length >= this.perMinute;
    if (past) this.past += 1;
    times.push(now);
    this.seen.set(wallet, times);
    while (this.seen.size > this.maxWallets) this.seen.delete(this.seen.keys().next().value!);
    return { ok: true, past };
  }

  get state(): WalletCapState {
    return { perMinute: this.perMinute, holders: this.holders, turnedAway: this.away, holdersPast: this.past };
  }
}

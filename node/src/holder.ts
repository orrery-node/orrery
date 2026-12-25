// Holder pricing. A provider may publish tiers in its manifest: a wallet that holds at least `share` basis points of
// the network token's supply pays `off` basis points less than the list price. The network token is the program's
// bond mint, which the admin sets once on chain, so a tier always means the same token for every provider. Router
// and provider read the same two numbers from chain (the wallet's balance and the mint's supply) and apply the same
// integer formula, so they agree on the price without trusting each other.
import { Connection, PublicKey } from '@solana/web3.js';
import { ATA_PROGRAM, decodeConfig, pda } from './chain/program.ts';
import type { Price } from './pricing.ts';
import { type DammPool, heldInPools } from './meteora.ts';

export type HolderTier = { share: number; off: number };
/** balance counts what the wallet holds itself and what it holds in Meteora DAMM v2 liquidity positions; inPools is
 * that second part, with how many positions it is in. */
export type Standing = { mint: string; balance: bigint; supply: bigint; inPools?: { amount: bigint; positions: number } };

export const MAX_TIERS = 4;
/** How many wallets' standings a holder cache keeps; past these the one read longest ago is let go. */
export const HOLDER_WALLETS_KEPT = 10_000;
export const MAX_OFF = 9_000;

/** Tiers must rise together: holding more never gets a smaller discount. */
export function checkTiers(t: unknown): HolderTier[] {
  if (!Array.isArray(t) || t.length === 0 || t.length > MAX_TIERS) throw new Error(`holder tiers: 1 to ${MAX_TIERS} tiers`);
  let prev: HolderTier | null = null;
  for (const x of t as HolderTier[]) {
    if (!Number.isSafeInteger(x?.share) || x.share < 1 || x.share > 10_000) throw new Error('holder tiers: share is basis points of supply, 1 to 10000');
    if (!Number.isSafeInteger(x?.off) || x.off < 1 || x.off > MAX_OFF) throw new Error(`holder tiers: off is basis points of the list price, 1 to ${MAX_OFF}`);
    if (prev && (x.share <= prev.share || x.off <= prev.off)) throw new Error('holder tiers: each tier needs a larger share and a larger discount than the one before');
    prev = x;
  }
  return t as HolderTier[];
}

/** The discount a wallet earns: the best tier whose share of supply it holds, in basis points. */
export function tierOff(tiers: HolderTier[] | undefined, balance: bigint, supply: bigint): number {
  if (!tiers?.length || supply <= 0n || balance <= 0n) return 0;
  let off = 0;
  for (const t of tiers) if (balance * 10_000n >= supply * BigInt(t.share) && t.off > off) off = t.off;
  return off;
}

export function discounted(p: Price, off: number): Price {
  if (!off) return p;
  const keep = 10_000 - off;
  const cut = (n: number) => Math.floor((n * keep) / 10_000);
  return { input: cut(p.input), output: cut(p.output), ...(p.cachedInput === undefined ? {} : { cachedInput: cut(p.cachedInput) }) };
}

/** One of the manifest's own discounts, or 0. Anything else a provider reports is ignored. */
export function knownOff(tiers: HolderTier[] | undefined, off: unknown): number {
  return typeof off === 'number' && tiers?.some((t) => t.off === off) ? off : 0;
}

export function sharePct(s: Standing): string {
  if (s.supply <= 0n) return '0%';
  const pct = Number((s.balance * 1_000_000n) / s.supply) / 10_000;
  return `${pct >= 1 ? pct.toFixed(2) : pct.toFixed(4)}%`;
}

/** Where a wallet stands at the nodes that list holder prices, in one line for the router's status and console: its
 * share of the supply, the best holder price it gets and where, and how much more of the supply would get it the
 * nearest bigger discount (the smallest step up at any node). Null when no node lists holder prices.
 *   You hold 0.5000% of $OREY's supply: 20% off at Halo Compute. 0.5000% more gets you 35% off there.
 *   You hold 0.0000% of $OREY's supply: no holder price yet. 0.1000% more gets you 20% off at Halo Compute and Lantern.
 *   You hold 3.00% of $OREY's supply, counting 3.00% in a Meteora pool position: 35% off at Halo Compute. … */
export function standingLine(s: Standing, nodes: { name: string; tiers?: HolderTier[] }[], ticker: string): string | null {
  const priced = nodes.filter((n) => n.tiers?.length);
  if (!priced.length || s.supply <= 0n) return null;
  const pct = (bp: number) => `${bp / 100}%`;
  const names = (list: string[]) => (list.length <= 2 ? list.join(' and ') : `${list.slice(0, 2).join(', ')} and ${list.length - 2} more`);
  const now = priced.map((n) => ({ name: n.name, tiers: n.tiers!, off: tierOff(n.tiers, s.balance, s.supply) }));
  const best = Math.max(...now.map((x) => x.off));
  const at = now.filter((x) => best > 0 && x.off === best).map((x) => x.name);
  const pooled = s.inPools && s.inPools.positions > 0
    ? `, counting ${sharePct({ mint: s.mint, balance: s.inPools.amount, supply: s.supply })} in ${s.inPools.positions === 1 ? 'a Meteora pool position' : `${s.inPools.positions} Meteora pool positions`}`
    : '';
  const head = `You hold ${sharePct(s)} of $${ticker}'s supply${pooled}: ${best ? `${pct(best)} off at ${names(at)}` : 'no holder price yet'}.`;
  let next: { need: bigint; off: number; at: string[] } | null = null;
  for (const x of now) {
    for (const t of x.tiers) {
      if (t.off <= x.off) continue;
      const want = (s.supply * BigInt(t.share) + 9_999n) / 10_000n;
      if (want <= s.balance) continue;
      const need = want - s.balance;
      if (!next || need < next.need || (need === next.need && t.off > next.off)) next = { need, off: t.off, at: [x.name] };
      else if (need === next.need && t.off === next.off && !next.at.includes(x.name)) next.at.push(x.name);
    }
  }
  if (!next) return `${head} That is the top holder price at every node that lists one.`;
  const more = (next.need * 1_000_000n) / s.supply === 0n ? 'Under 0.0001%' : sharePct({ mint: s.mint, balance: next.need, supply: s.supply });
  const where = next.at.length === 1 && at.length === 1 && next.at[0] === at[0] ? 'there' : `at ${names(next.at)}`;
  return `${head} ${more} more gets you ${pct(next.off)} off ${where}.`;
}

/** Reads the bond mint from the program's Config, the mint's supply and wallets' balances, each cached briefly. A
 * wallet's balance is its associated token account for the mint (the account every wallet and DEX uses), read
 * directly so it works on any RPC, including public ones that refuse token-account scans by mint, plus what it holds
 * in Meteora DAMM v2 liquidity positions, so a holder who puts $OREY in a pool keeps the holder price. Positions are
 * read ten times less often than the balance (the wallet's Token-2022 accounts, then the positions and pools they
 * name); an RPC that will not answer that read leaves the wallet's own balance as it was. */
export class HolderBook {
  private mintAt = 0;
  private mint: PublicKey | null = null;
  private tokenProgram: PublicKey | null = null;
  private supply = { v: 0n, at: 0 };
  private balances = new Map<string, { v: bigint; at: number }>();
  private pooled = new Map<string, { v: bigint; n: number; at: number }>();
  private pools = new Map<string, { pool: DammPool | null; at: number }>();
  /** How many times this cache has read a wallet's Meteora positions. */
  poolReads = 0;
  private reading = new Map<string, Promise<void>>();
  private supplyReading: Promise<void> | null = null;
  private mintReading: Promise<PublicKey | null> | null = null;
  /** What this cache has read on chain since it started: the supply, and wallets' balances. */
  readonly reads = { supply: 0, wallets: 0 };

  /** `serveStale` is for a router: a standing past its minute is answered from memory while a new read runs in the
   * background, so no request waits on the RPC for it. Past ten times that age it is read before answering. A node
   * leaves it off: what it bills is decided on a read no older than a minute, shared by the requests that wait on it.
   * `mint` reads another token than the network's own. */
  constructor(private conn: Connection, private ttlMs = 60_000, private config = pda.config(), private o: { serveStale?: boolean; keep?: number; mint?: PublicKey } = {}) {}

  /** Whether this wallet's standing is kept, so asking for it reads nothing new on chain. */
  knows(owner: PublicKey): boolean {
    return this.balances.has(owner.toBase58());
  }

  /** When the standing kept for this wallet was read on chain: the older of its balance and the supply (ms), or null
   * when it is not kept. */
  readAt(owner: PublicKey): number | null {
    const b = this.balances.get(owner.toBase58());
    return b && this.supply.at > 0 ? Math.min(b.at, this.supply.at) : null;
  }

  /** How many wallets' standings are kept now. */
  get walletsKept(): number {
    return this.balances.size;
  }

  /** Keeps a wallet's balance as the newest read, and lets go of the oldest past what the cache keeps. */
  private keepBalance(key: string, v: bigint): void {
    this.balances.delete(key);
    this.balances.set(key, { v, at: Date.now() });
    const keep = Math.max(1, this.o.keep ?? HOLDER_WALLETS_KEPT);
    for (const old of this.balances.keys()) {
      if (this.balances.size <= keep) break;
      this.balances.delete(old);
      this.pooled.delete(old);
    }
  }

  /** The bond mint, read once and shared by everyone who asks while it is in flight; a program with none set is asked
   * again after a minute. */
  async bondMint(): Promise<PublicKey | null> {
    if (this.mint) return this.mint;
    if (this.mintReading) return this.mintReading;
    if (Date.now() - this.mintAt < this.ttlMs) return null;
    this.mintAt = Date.now();
    this.mintReading = this.readMint().finally(() => {
      this.mintReading = null;
    });
    return this.mintReading;
  }

  private async readMint(): Promise<PublicKey | null> {
    const info = this.o.mint ? null : await this.conn.getAccountInfo(this.config);
    if (!info && !this.o.mint) return null;
    const m = this.o.mint ?? decodeConfig(info!.data).bondMint;
    if (m.equals(PublicKey.default)) return (this.mint = null);
    const mintInfo = await this.conn.getAccountInfo(m);
    if (!mintInfo) return (this.mint = null);
    this.tokenProgram = mintInfo.owner;
    this.mint = m;
    return this.mint;
  }

  async standing(owner: PublicKey, force = false): Promise<Standing | null> {
    const mint = await this.bondMint();
    if (!mint) return null;
    const now = Date.now();
    if (this.o.serveStale) {
      const key = owner.toBase58();
      const have = this.balances.get(key);
      const age = have ? now - Math.min(have.at, this.supply.at) : Infinity;
      if (force || !have || age > this.ttlMs * 10) await this.read(owner, mint, force);
      else if (age > this.ttlMs) void this.read(owner, mint, false).catch(() => undefined);
      return this.held(key, mint);
    }
    const key = owner.toBase58();
    const b = this.balances.get(key);
    if (force || !b || now - b.at > this.ttlMs || now - this.supply.at > this.ttlMs || this.poolsDue(key)) await this.read(owner, mint, force);
    return this.held(key, mint);
  }

  private held(key: string, mint: PublicKey): Standing {
    const own = this.balances.get(key)!.v;
    const p = this.pooled.get(key);
    return { mint: mint.toBase58(), balance: own + (p?.v ?? 0n), supply: this.supply.v, ...(p && p.n > 0 ? { inPools: { amount: p.v, positions: p.n } } : {}) };
  }

  private poolsDue(key: string): boolean {
    const p = this.pooled.get(key);
    return !p || Date.now() - p.at > this.ttlMs * 10;
  }

  /** One wallet's balance and the supply, each read only when it is past its minute (or when forced), and shared by
   * everyone who asks while it is in flight. */
  private read(owner: PublicKey, mint: PublicKey, force: boolean): Promise<void> {
    const key = owner.toBase58();
    let p = this.reading.get(key);
    if (!p) {
      const have = this.balances.get(key);
      const ata = PublicKey.findProgramAddressSync([owner.toBuffer(), this.tokenProgram!.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];
      const wallet = force || !have || Date.now() - have.at > this.ttlMs ? (this.reads.wallets += 1, this.conn.getAccountInfo(ata)) : Promise.resolve(undefined);
      const before = this.pooled.get(key);
      const pooled = force || this.poolsDue(key)
        ? (this.poolReads += 1, heldInPools(this.conn, owner, mint, this.pools, this.ttlMs).catch(() => (before ? { amount: before.v, positions: before.n } : { amount: 0n, positions: 0 })))
        : Promise.resolve(undefined);
      p = Promise.all([this.readSupply(mint, force), wallet, pooled])
        .then(([, info, held]) => {
          if (held !== undefined) this.pooled.set(key, { v: held.amount, n: held.positions, at: Date.now() });
          if (info !== undefined) this.keepBalance(key, info && info.data.length >= 72 ? info.data.readBigUInt64LE(64) : 0n);
        })
        .finally(() => this.reading.delete(key));
      this.reading.set(key, p);
    }
    return p;
  }

  /** The supply, read again only past its minute or when forced; one read shared by every wallet that waits on it. */
  private readSupply(mint: PublicKey, force: boolean): Promise<void> {
    if (!force && Date.now() - this.supply.at <= this.ttlMs) return Promise.resolve();
    if (!this.supplyReading) {
      this.reads.supply += 1;
      this.supplyReading = this.conn.getTokenSupply(mint)
        .then((s) => {
          this.supply = { v: BigInt(s.value.amount), at: Date.now() };
        })
        .finally(() => {
          this.supplyReading = null;
        });
    }
    return this.supplyReading;
  }

  async off(tiers: HolderTier[] | undefined, owner: PublicKey): Promise<number> {
    if (!tiers?.length) return 0;
    try {
      const s = await this.standing(owner);
      return s ? tierOff(tiers, s.balance, s.supply) : 0;
    } catch {
      return 0;
    }
  }
}

/** What `orrery models` says beside a model some nodes keep for $OREY holders: at how many of the nodes that serve it. */
export function holdersOnlyNote(holders: number, providers: number, until?: string | null): string {
  if (!holders) return '';
  // `until`: when the first of those nodes opens it to every wallet, where a holders-first window is what keeps it.
  if (holders >= providers) return `  \u00b7 for $OREY holders only${until ? ` until ${until}` : ''} (${holders === 1 ? 'its node keeps it' : `all ${holders} nodes keep it`} for them)`;
  return `  \u00b7 kept for $OREY holders at ${holders} of ${providers} nodes${until ? `, ${holders === 1 ? 'until' : 'the first until'} ${until}` : ''}`;
}

/** What `orrery provider status` says of the models a node keeps for $OREY holders: what each answered for holders and
 * turned away without the holder price since the node started. Nothing for a node that keeps none. */
export function holderFirstLine(rows: { model: string; answered: number; refused: number }[] | undefined): string | null {
  if (!rows || !rows.length) return null;
  const each = rows.map((r) => `${r.model} answered ${r.answered} for $OREY holders, turned away ${r.refused} without the holder price`);
  return `kept for holders: ${each.join('; ')} (since the node started)`;
}

/** The models nodes keep for $OREY holders, from a router's provider rows: which, at how many nodes, and at how many of
 * those its wallet gets in. Empty when no node keeps one. The doctor and the MCP status tool both say it. */
/** The nodes on the map that keep slots for $OREY holders, from their /health, in one line for orrery doctor and the MCP
 * status tool; empty when none does.
 *   Beacon Lanes keeps 1 of 2 slots for $OREY holders
 *   3 nodes keep slots for $OREY holders: Beacon Lanes (1 of 2), Halo Compute (2 of 8) and 1 more */
export function holderSlotsSummary(providers: { name?: string | null; address?: string; holderSlots?: { kept: number; of: number } }[] | undefined): string {
  const keeping = (providers ?? []).filter((p) => p.holderSlots && p.holderSlots.kept > 0);
  if (!keeping.length) return '';
  const nameOf = (p: { name?: string | null; address?: string }) => p.name ?? `${(p.address ?? '?').slice(0, 6)}\u2026`;
  if (keeping.length === 1) return `${nameOf(keeping[0])} keeps ${keeping[0].holderSlots!.kept} of ${keeping[0].holderSlots!.of} slots for $OREY holders`;
  const shown = keeping.slice(0, 2).map((p) => `${nameOf(p)} (${p.holderSlots!.kept} of ${p.holderSlots!.of})`);
  return `${keeping.length} nodes keep slots for $OREY holders: ${shown.join(', ')}${keeping.length > 2 ? ` and ${keeping.length - 2} more` : ''}`;
}

/** What /v1/models says under holder_slots: the nodes serving a model that keep slots for $OREY holders, at how many
 * this router's wallet takes them, and of those the ones running in an enclave this router verified, which are the
 * nodes a :private request goes to. */
export type HolderSlotsSeen = { nodes: number; open_to_you: number; private?: { nodes: number; open_to_you: number } };

/** holder_slots for every model, from the nodes a router can use: a node counts when its /health says it keeps slots
 * for holders; it counts under private as well when the router verified its enclave. */
export function holderSlotsAt<E extends { holderSlots?: unknown; tee?: { verified: boolean } | null; manifest?: { models: { id: string }[] } | null }>(entries: E[], offOf: (e: E) => number): Map<string, HolderSlotsSeen> {
  const at = new Map<string, HolderSlotsSeen>();
  for (const e of entries) if (e.holderSlots) for (const m of e.manifest?.models ?? []) {
    const h = at.get(m.id) ?? { nodes: 0, open_to_you: 0 };
    const takes = offOf(e) > 0;
    h.nodes += 1;
    if (takes) h.open_to_you += 1;
    if (e.tee?.verified) {
      const p = h.private ?? { nodes: 0, open_to_you: 0 };
      p.nodes += 1;
      if (takes) p.open_to_you += 1;
      h.private = p;
    }
    at.set(m.id, h);
  }
  return at;
}

/** holder_slots as orrery models and the MCP models tool say it, with the enclave nodes among them for :private.
 *   ·  3 nodes keep slots for $OREY holders: your wallet takes them at 2  ·  for :private, 1 of them runs in a verified enclave, your wallet takes them there */
export function holderSlotsNote(h: HolderSlotsSeen | undefined, sep = '  \u00b7  '): string {
  if (!h || !h.nodes) return '';
  const all = `${sep}${h.nodes} node${h.nodes === 1 ? ' keeps' : 's keep'} slots for $OREY holders${h.open_to_you ? (h.open_to_you >= h.nodes ? ': your wallet takes them' : `: your wallet takes them at ${h.open_to_you}`) : ''}`;
  const p = h.private;
  if (!p?.nodes) return all;
  const where = p.nodes === h.nodes
    ? (h.nodes === 1 ? 'it runs in a verified enclave' : `all ${h.nodes} run in verified enclaves`)
    : p.nodes === 1 ? '1 of them runs in a verified enclave' : `${p.nodes} of them run in verified enclaves`;
  const same = p.nodes === h.nodes && p.open_to_you === h.open_to_you;
  const takes = same || !p.open_to_you ? '' : p.open_to_you >= p.nodes ? ', your wallet takes them there' : `, your wallet takes them at ${p.open_to_you} of those`;
  return `${all}${sep}for :private, ${where}${takes}`;
}

type PerkFields = { holders_only?: { nodes: number; open_to_you: number }; holder_slots?: { nodes: number; open_to_you: number }; holder_price?: { nodes: number; best_off: number } };

/** Whether this router's wallet gets anything for holding $OREY on a model in /v1/models: its holder price at a node
 * serving it, a node that keeps the model for holders and lets it in, or slots kept for holders that it takes. */
export function givesHolderPerk(m: PerkFields): boolean {
  return ((m.holder_price?.nodes ?? 0) > 0 && (m.holder_price?.best_off ?? 0) > 0) || (m.holders_only?.open_to_you ?? 0) > 0 || (m.holder_slots?.open_to_you ?? 0) > 0;
}

/** /v1/models?holder_perks=1: only the models where this wallet gets something for holding $OREY, and how many of the
 * network's models they are. */
export function keepHolderPerks<T extends PerkFields>(rows: T[]): { rows: T[]; perks: { models: number; of: number } } {
  const kept = rows.filter(givesHolderPerk);
  return { rows: kept, perks: { models: kept.length, of: rows.length } };
}

export function holderModelsSummary(providers: { holdersOnly?: { models: string[]; youGetIn: boolean } }[] | undefined): string {
  const keeping = (providers ?? []).filter((p) => p.holdersOnly && p.holdersOnly.models.length);
  if (!keeping.length) return '';
  const models = [...new Set(keeping.flatMap((p) => p.holdersOnly!.models))];
  const inAt = keeping.filter((p) => p.holdersOnly!.youGetIn).length;
  const where = `${keeping.length} node${keeping.length === 1 ? '' : 's'}`;
  return `${models.join(', ')} at ${where}; your wallet gets in at ${inAt === keeping.length ? (keeping.length === 1 ? 'it' : 'all of them') : `${inAt} of them`}`;
}

/** The nodes on the map open to $OREY holders first, until when, and whether this router's wallet gets in, as orrery
 * doctor says it: "Dawn Works until 8 Dec 14:00 UTC; your wallet gets in at it". Empty when none is. */
export function holdersFirstSummary(providers: { name?: string | null; address?: string; holdersFirst?: { until: string; youGetIn: boolean } }[] | undefined): string {
  const open = (providers ?? []).filter((p) => p.holdersFirst && Number.isFinite(Date.parse(p.holdersFirst.until)));
  if (!open.length) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const at = (iso: string) => { const d = new Date(iso); return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`; };
  const where = open.map((p) => `${p.name || (p.address ?? '').slice(0, 8)} until ${at(p.holdersFirst!.until)}`).join(', ');
  const inAt = open.filter((p) => p.holdersFirst!.youGetIn).length;
  return `${where}; ${inAt === 0 ? 'your wallet does not get in yet' : `your wallet gets in at ${inAt === open.length ? (open.length === 1 ? 'it' : 'all of them') : `${inAt} of them`}`}`;
}

/** The nodes on the map that take more requests a minute from a wallet at their $OREY holder price than from others,
 * from the price lists the router holds: how many each takes from holders and from others, and at how many this
 * router's wallet gets the higher cap. Empty when no node does. */
type HolderLimit = { models: { model: string; upTo: number; others: number }[]; youGetIt: boolean };
type HolderLimitRow = { name?: string | null; address?: string; holderRoom?: HolderLimit; holderLonger?: HolderLimit };

/** The nodes on the map that take longer prompts from a wallet at their $OREY holder price (holderContext), from the
 * price lists the router holds, as orrery doctor says it: "Long Bench takes up to 4,096 tokens in on qwen3-roomy (1,024
 * from others); your wallet can send that many at it". Empty when no node does. */
export function holderRoomSummary(providers: HolderLimitRow[] | undefined): string {
  return holderLimitSummary(providers, 'holderRoom');
}

/** The same for longer answers (holderMaxOutput): "Long Bench gives up to 8,192 tokens out on qwen3-long (2,048 to
 * others); your wallet gets that many at it". */
export function holderLongerSummary(providers: HolderLimitRow[] | undefined): string {
  return holderLimitSummary(providers, 'holderLonger');
}

function holderLimitSummary(providers: HolderLimitRow[] | undefined, key: 'holderRoom' | 'holderLonger'): string {
  const room = key === 'holderRoom';
  const n = (x: number) => x.toLocaleString('en-US');
  const rows = (providers ?? []).map((p) => ({ p, models: (p[key]?.models ?? []).filter((m) => Number.isSafeInteger(m.upTo) && Number.isSafeInteger(m.others) && m.upTo > m.others) })).filter((r) => r.models.length);
  if (!rows.length) return '';
  const shown = rows.slice(0, 3).map((r) => `${r.p.name || (r.p.address ?? '').slice(0, 8)} ${room ? 'takes' : 'gives'} ${r.models.map((m) => `up to ${n(m.upTo)} tokens ${room ? 'in' : 'out'} on ${m.model} (${n(m.others)} ${room ? 'from' : 'to'} others)`).join(' and ')}`).join(', ');
  const getIt = rows.filter((r) => r.p[key]!.youGetIt).length;
  const where = getIt === rows.length ? (rows.length === 1 ? 'it' : 'all of them') : `${getIt} of them`;
  const tail = getIt === 0 ? (room ? 'your wallet cannot send that many yet' : 'your wallet does not get that many yet') : `your wallet ${room ? 'can send' : 'gets'} that many at ${where}`;
  return `${shown}${rows.length > 3 ? ` and ${rows.length - 3} more` : ''}; ${tail}`;
}

export function holderWalletCapSummary(providers: { name?: string | null; address?: string; walletCap?: { perMinute: number; holders?: number; yours: number } }[] | undefined): string {
  const more = (providers ?? []).filter((p) => p.walletCap && Number.isSafeInteger(p.walletCap.perMinute) && Number.isSafeInteger(p.walletCap.holders) && p.walletCap.holders! > p.walletCap.perMinute);
  if (!more.length) return '';
  const n = (x: number) => x.toLocaleString('en-US');
  const shown = more.slice(0, 3).map((p, i) => `${p.name || (p.address ?? '').slice(0, 8)} takes ${n(p.walletCap!.holders!)}${i ? '' : ' requests a minute from holders'} (${n(p.walletCap!.perMinute)} from others)`).join(', ');
  const getIt = more.filter((p) => p.walletCap!.yours >= p.walletCap!.holders!).length;
  return `${shown}${more.length > 3 ? ` and ${more.length - 3} more` : ''}; ${getIt === 0 ? 'your wallet does not get the higher cap yet' : `your wallet gets the higher cap at ${getIt === more.length ? (more.length === 1 ? 'it' : 'all of them') : `${getIt} of them`}`}`;
}

type HoursRow = { name?: string | null; address?: string; holderHours?: { from: string; to: string; youGetIn: boolean } };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Whether `now` is inside a node's holder hours of the day, both ends in UTC, wrapping past midnight. */
function inHolderHours(h: { from: string; to: string }, now: number): boolean {
  const minute = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const d = new Date(now), at = d.getUTCHours() * 60 + d.getUTCMinutes(), from = minute(h.from), to = minute(h.to);
  return from < to ? at >= from && at < to : at >= from || at < to;
}

/** The nodes on the map that keep every model for $OREY holders at set hours of every day (holderHours), from the
 * running router's status, as orrery doctor says it: "Hour Glass keeps every model for $OREY holders from 13:00 to
 * 15:00 UTC every day (in them now); your wallet gets in then". Empty when no node does. */
export function holderHoursSummary(providers: HoursRow[] | undefined, now = Date.now()): string {
  const keeping = (providers ?? []).filter((p) => p.holderHours && HHMM.test(p.holderHours.from) && HHMM.test(p.holderHours.to));
  if (!keeping.length) return '';
  const nameOf = (p: HoursRow) => p.name || (p.address ?? '').slice(0, 8);
  const hours = (p: HoursRow) => `from ${p.holderHours!.from} to ${p.holderHours!.to} UTC`;
  const nowMark = (p: HoursRow) => (inHolderHours(p.holderHours!, now) ? ' (in them now)' : '');
  const inAt = keeping.filter((p) => p.holderHours!.youGetIn).length;
  if (keeping.length === 1) {
    const p = keeping[0];
    return `${nameOf(p)} keeps every model for $OREY holders ${hours(p)} every day${nowMark(p)}; your wallet ${inAt ? 'gets in then' : 'does not get in then yet'}`;
  }
  const shown = keeping.slice(0, 3).map((p) => `${nameOf(p)} ${hours(p)}${nowMark(p)}`).join(', ');
  const tail = inAt === 0 ? 'your wallet does not get in at any of them yet' : `your wallet gets in at ${inAt === keeping.length ? 'all of them' : `${inAt} of them`}`;
  return `${keeping.length} nodes keep every model for $OREY holders at set hours of every day: ${shown}${keeping.length > 3 ? ` and ${keeping.length - 3} more` : ''}; ${tail}`;
}

/** What `orrery providers` says beside a node that keeps every model for $OREY holders at set hours of every day: the
 * hours, whether it is in them now, and whether this router's wallet gets in then; nothing for a node without them. */
export function holderHoursNodeText(h: { from: string; to: string; youGetIn: boolean } | undefined, now = Date.now()): string {
  if (!h || !HHMM.test(h.from) || !HHMM.test(h.to)) return '';
  return `keeps every model for $OREY holders from ${h.from} to ${h.to} UTC every day${inHolderHours(h, now) ? ' (in them now)' : ''}, ${h.youGetIn ? 'your wallet gets in' : 'not open to your wallet then'}  `;
}

/** What `orrery providers` says beside a node while it is open to $OREY holders first: until when, and whether this
 * router's wallet gets in there; nothing for a node that is not, from the running router's status. */
export function holdersFirstNodeText(h: { until: string; youGetIn: boolean } | undefined): string {
  if (!h || !Number.isFinite(Date.parse(h.until))) return '';
  const d = new Date(h.until);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const at = `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
  return `open to $OREY holders first until ${at}, ${h.youGetIn ? 'your wallet gets in' : 'not open to your wallet yet'}  `;
}

/** What `orrery providers` says beside a node whose operator the running router has read to hold $OREY: asked first
 * when it ties at the top of a route, and when the router read it; nothing otherwise. */
export function operatorTieNodeText(o: { holds: boolean; readAt: string } | undefined): string {
  if (!o || !o.holds || !Number.isFinite(Date.parse(o.readAt))) return '';
  return `its operator holds $OREY, asked first on a tie (read ${new Date(o.readAt).toISOString().slice(11, 16)} UTC)  `;
}

/** The line the status tool of orrery mcp and orrery doctor give a router whose answers today came at list price, on what the $OREY holder price would
 * have taken off the ones paid in full at nodes that list one (`couldToday` in the router's status). Nothing when
 * holding took something off today's answers, or without a sane amount. */
export function couldTodayText(held: { answers: number } | undefined, c: { answers: number; usd: string } | undefined): string {
  if ((held && held.answers) || !c || !c.answers || !/^\d+(\.\d+)?$/.test(String(c.usd)) || !(Number(c.usd) > 0)) return '';
  return `holder price today: up to $${c.usd} would have come off ${c.answers === 1 ? "one of today's answers (UTC), at its node's $OREY holder price" : `${c.answers.toLocaleString('en-US')} of today's answers (UTC), at their nodes' $OREY holder prices`}`;
}

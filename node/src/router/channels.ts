// The router's side of each payment channel. The wallet signs once to open (and to top up); after that a session
// key on this computer signs a running total after every request, and nothing else is needed per request.
import { BillBook } from '../bill.ts';
import { signCard, type AnswerCard } from '../card.ts';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { ACCOUNT, decodeChannel, decodeConfig, decodeProvider, ins, pda, programId } from '../chain/program.ts';
import { sendFresh } from '../chain/send.ts';
import { decodeVoucher, encodeVoucher, signVoucher, verifyVoucher } from '../chain/voucher.ts';
import { fetchNode } from '../proxy.ts';
import { doorTo, nodeOf, numberOf } from './doors.ts';
import { decrypt, padRequest, sealRequest } from '../seal.ts';
import { signerOf, writePrivate, type Sign } from '../keys.ts';
import { nextUsageHash, ZERO_HASH, type UsageRecord } from '../usage.ts';

export type ChannelState = {
  provider: string;
  channel: string;
  id: string;
  deposit: bigint;
  cumulative: bigint;
  usageHash: Buffer;
  voucher: string | null;
  openedAt: number;
  checkedAt: number;
  /** Which of this router's channels to the node this is, when it keeps several (doors.ts): 2 for the second. */
  door?: number;
};

export type Spend = { day: string; units: bigint };

type OnChain = { address: PublicKey; ch: ReturnType<typeof decodeChannel> };

/** There is an open channel from this wallet to the node on chain, under this session key, but where it stands could
 * not be learned: the node did not answer. Opening a second channel on that guess would lock another deposit beside
 * the first, so the request fails for this node and the next one asks again. */
export class ChannelUnknown extends Error {}

/** A request that could not be paid for because of this router's own wallet: none, or one without the money a channel
 * takes. Not the node's doing, so it is not counted against the node, and the caller is told what to do. */
export class PayerProblem extends Error {}

/** Why this wallet cannot open a channel, in words, or null when it can (and the failure was something else). */
export function walletProblem(o: { wallet: string | null; lamports: number; usdc: bigint; deposit: bigint }): string | null {
  // A router picks up the wallet `orrery wallet new` makes in its home folder, so making one is the first way out.
  if (!o.wallet) return 'this router has no wallet, so it cannot open a payment channel. Make one with orrery wallet new and start the router again (it uses that wallet), or start it with orrery router --wallet <keypair.json> for a keypair file you have';
  if (o.usdc >= o.deposit && o.lamports >= 5_000_000) return null;
  const dollars = (u: bigint) => `$${(Number(u) / 1e6).toFixed(2)}`;
  return `your wallet ${o.wallet} has ${dollars(o.usdc)} USDC and ${(o.lamports / 1e9).toFixed(4)} SOL. Opening a channel locks ${dollars(o.deposit)} of USDC and takes about 0.005 SOL for rent and fees. Send it both and ask again`;
}

/** Why a deposit this small cannot open a channel (the program refuses one below its minimum), or null. */
export function depositProblem(deposit: bigint, min: bigint): string | null {
  if (deposit >= min) return null;
  const shown = (u: bigint) => `$${(Number(u) / 1e6).toFixed(u % 10_000n === 0n ? 2 : 6)}`;
  return `a payment channel needs a deposit of at least ${shown(min)} on this network and this router is set to ${shown(deposit)}, so it opened none. Start it with --deposit ${Number(min) / 1e6} or more; what you do not spend comes back when the channel closes`;
}

/** Every method that takes a `provider` takes a door to it too (doors.ts): the node's address is its first. */
export class Channels {
  private map = new Map<string, ChannelState>();
  private opening = new Map<string, Promise<ChannelState>>();
  /** Per node, the last search for or opening of a channel: one at a time, so no two doors end up on one channel. */
  private looking = new Map<string, Promise<unknown>>();
  /** Open channels to a node that a search found beside the one it went on with: the next door needs no search. */
  private spare = new Map<string, OnChain[]>();
  private sign: Sign;
  private bills: BillBook;
  spend: Spend = { day: '', units: 0n };
  /** A node's wire key and whether it reads payment inside the seal, as the router's registry has it. Set by the router. */
  /** 'missing': the node showed a signed wire key before and shows none now, so it is not asked about a channel in the clear. */
  wireOf: ((provider: string) => { key: Buffer; inside: boolean; mlkem?: Buffer | null } | 'missing' | null) | null = null;
  /** Reads a node's wire key again, after the node said a question was encrypted to a key it no longer holds. */
  rewire: ((provider: string) => Promise<void>) | null = null;
  /** Where the router's lines go (its log). */
  note: ((line: string) => void) | null = null;

  constructor(
    private conn: Connection,
    private wallet: Keypair | null,
    readonly session: Keypair,
    private mint: PublicKey,
    private path: string,
    /** `owedUpTo`: what a node may say it is still owed on a channel that is picked up again. An answer that was under way
     * when its record was lost is signed for with the next question, instead of leaving the deposit where it is. */
    private opts: { deposit: bigint; topUpBelow: bigint; dailyCap: bigint; owedUpTo?: bigint },
  ) {
    this.sign = signerOf(session);
    this.bills = new BillBook(join(dirname(path), 'bills'));
    this.load();
  }

  /** An answer card for an answer this router paid for, signed by the wallet that pays its channels; null when it has
   * none. Only card bytes (they start with orrery/card/1) are signed this way. */
  cardFor(c: Omit<AnswerCard, 'payer'>): string | null {
    if (!this.wallet) return null;
    return signCard({ ...c, payer: this.wallet.publicKey.toBase58() }, this.wallet.secretKey);
  }

  private load() {
    if (!existsSync(this.path)) return;
    const raw = JSON.parse(readFileSync(this.path, 'utf8'));
    for (const c of raw.channels ?? []) {
      this.map.set(doorTo(c.provider, c.door ?? 1), { ...c, deposit: BigInt(c.deposit), cumulative: BigInt(c.cumulative), usageHash: Buffer.from(c.usageHash, 'hex'), checkedAt: 0 });
    }
    if (raw.spend) this.spend = { day: raw.spend.day, units: BigInt(raw.spend.units) };
  }

  private save() {
    const channels = [...this.map.values()].map((c) => ({ ...c, deposit: c.deposit.toString(), cumulative: c.cumulative.toString(), usageHash: c.usageHash.toString('hex') }));
    writePrivate(this.path, JSON.stringify({ channels, spend: { day: this.spend.day, units: this.spend.units.toString() } }, null, 1));
  }

  owner(): PublicKey | null {
    return this.wallet?.publicKey ?? null;
  }

  /** Signs with the wallet, for a holder proof to a peer's relay; null without a wallet. */
  walletSigner(): Sign | null {
    return this.wallet ? signerOf(this.wallet) : null;
  }

  list(): ChannelState[] {
    return [...this.map.values()];
  }

  /** Lets go of the channel to `provider`: the node said it is gone or closing. The next request finds or opens one. */
  forget(provider: string): void {
    if (this.map.delete(provider)) this.save();
  }

  get(provider: string): ChannelState | undefined {
    return this.map.get(provider);
  }

  remaining(provider: string): bigint {
    const c = this.map.get(provider);
    return c ? c.deposit - c.cumulative : 0n;
  }

  todaySpent(): bigint {
    const day = new Date().toISOString().slice(0, 10);
    if (this.spend.day !== day) this.spend = { day, units: 0n };
    return this.spend.units;
  }

  overBudget(next: bigint): boolean {
    return this.todaySpent() + next > this.opts.dailyCap;
  }

  /** The open channel to `provider`, opening one with the wallet if there is none or the old one is closing. `deposit`
   * is what a new one holds, when that is less than this router's own deposit. */
  async ensure(provider: string, need: bigint, deposit = this.opts.deposit): Promise<ChannelState> {
    const have = this.map.get(provider);
    if (have && Date.now() - have.checkedAt < 5 * 60_000 && have.deposit - have.cumulative >= need) return have;
    if (have) {
      const info = await this.conn.getAccountInfo(new PublicKey(have.channel));
      if (info) {
        const ch = decodeChannel(info.data);
        // Opened under another session key (its session.json was replaced): the node refuses every voucher this router
        // signs now, so the channel is let go and the wallet's owner is told how to take the deposit back.
        if (ch.closingAt === 0n && !ch.sessionKey.equals(this.session.publicKey)) {
          this.note?.(`channel ${have.channel} to ${provider} was opened under another session key, so this router cannot pay through it and finds or opens one under its own. Its deposit stays in it until you close it: orrery close ${have.channel} --wallet <keypair.json>`);
          this.forget(provider);
        } else if (ch.closingAt === 0n) {
          have.deposit = ch.deposit;
          have.checkedAt = Date.now();
          if (have.deposit - have.cumulative < need) await this.topUp(provider, need);
          return have;
        }
      }
      this.map.delete(provider);
    }
    const pending = this.opening.get(provider);
    if (pending) return pending;
    const node = nodeOf(provider), before = this.looking.get(node) ?? Promise.resolve();
    const p = before.then(() => this.recover(provider))
      // Not knowing is not the same as there being none: only a search that found nothing leads to a new channel.
      .catch((e) => {
        if (e instanceof ChannelUnknown) throw e;
        return null;
      })
      .then(async (found) => {
        const holds = deposit < this.opts.deposit ? deposit : this.opts.deposit;
        if (!found) return this.open(provider, need > holds ? need : holds);
        if (found.deposit - found.cumulative < need) await this.topUp(provider, need);
        return found;
      })
      .finally(() => {
        this.opening.delete(provider);
        if (this.looking.get(node) === over) this.looking.delete(node);
      });
    const over = p.then(() => undefined, () => undefined);
    this.looking.set(node, over);
    this.opening.set(provider, p);
    return p;
  }

  /** A router that lost its own record of a channel (a new machine, a wiped home folder, a server that restarted) but
   * still has the session key can pick the channel up where it left off. It looks on chain for an open channel from
   * this wallet to the provider with this session key, asks the node for the latest voucher it holds, and carries on
   * from that voucher only if the signature is its own and the node is owed nothing beyond it. Otherwise it opens a
   * new channel as before. */
  private async recover(provider: string): Promise<ChannelState | null> {
    const node = nodeOf(provider), used = new Set([...this.map.values()].map((c) => c.channel));
    // The next door goes on with a channel an earlier search found; the first one is always looked for.
    const found = (numberOf(provider) > 1 && this.spare.get(node)) || await this.openOnChain(node), mine = found.filter((c) => !used.has(c.address.toBase58()));
    this.spare.set(node, []);
    if (!mine.length) return null;
    const info = await this.conn.getAccountInfo(new PublicKey(node));
    return info ? this.pickUp(provider, decodeProvider(info.data).endpoint, mine) : null;
  }

  /** Every channel this wallet has open under this session key and that is not in the record yet, picked up: for a
   * router that starts with nothing on its disk. One look at the chain finds them all, then each node is asked where its
   * own stands. One that does not say keeps its channel, and is asked again when it is next needed. */
  async reclaim(): Promise<ChannelState[]> {
    const by = new Map<string, OnChain[]>();
    for (const c of await this.openOnChain()) {
      const provider = c.ch.provider.toBase58();
      if (!this.map.has(provider)) by.set(provider, [...(by.get(provider) ?? []), c]);
    }
    const nodes = [...by.keys()].slice(0, 100);
    if (!nodes.length) return [];
    const infos = await this.conn.getMultipleAccountsInfo(nodes.map((n) => new PublicKey(n)));
    const found = await Promise.all(nodes.map((n, i) => (infos[i] ? this.pickUp(n, decodeProvider(infos[i]!.data).endpoint, by.get(n)!).catch(() => null) : null)));
    return found.filter((c) => c !== null);
  }

  /** This wallet's open channels under this session key, the newest first: those to one node, or all of them. */
  private async openOnChain(provider?: string): Promise<OnChain[]> {
    if (!this.wallet) return [];
    const wallet = this.wallet.publicKey.toBase58();
    const list = () => this.conn.getProgramAccounts(programId(), {
      filters: [
        { memcmp: { offset: 0, bytes: Buffer.from(ACCOUNT.Channel).toString('base64'), encoding: 'base64' } },
        { memcmp: { offset: 8, bytes: wallet } },
        ...(provider ? [{ memcmp: { offset: 40, bytes: provider } }] : []),
      ],
    });
    // One more try before giving up on the search: an RPC that hiccups once should not cost a second deposit.
    const accounts = await list().catch(async () => {
      await new Promise((r) => setTimeout(r, 400));
      return list();
    });
    return accounts
      .map((a) => ({ address: a.pubkey, ch: decodeChannel(a.account.data) }))
      .filter((a) => a.ch.closingAt === 0n && a.ch.sessionKey.equals(this.session.publicKey) && a.ch.mint.equals(this.mint))
      .sort((a, b) => Number(b.ch.openedAt - a.ch.openedAt));
  }

  /** Goes on with one of these channels to `provider` from the latest voucher the node holds. */
  private async pickUp(provider: string, listed: string, mine: OnChain[]): Promise<ChannelState | null> {
    const endpoint = listed.replace(/\/$/, ''), node = nodeOf(provider);
    let silent: string | null = null;
    for (const [i, { address, ch }] of mine.entries()) {
      const j = await this.standing(node, endpoint, address.toBase58());
      if (!j) {
        silent ??= address.toBase58();
        continue;
      }
      const v = j.voucher ? decodeVoucher(j.voucher) : null;
      if (v && !verifyVoucher(this.session.publicKey, address, v)) continue;
      const cumulative = v?.cumulative ?? 0n;
      // The node may count a little less than the router signed for; it is then owed nothing beyond the voucher, which
      // is all this asks. More than the voucher means answers this router no longer has a record of paying for.
      if (BigInt(j.owed) > cumulative + (this.opts.owedUpTo ?? 0n) || cumulative < ch.redeemed || cumulative > ch.deposit) continue;
      this.spare.set(node, mine.slice(i + 1));
      const state: ChannelState = {
        provider: node, ...(numberOf(provider) > 1 ? { door: numberOf(provider) } : {}), channel: address.toBase58(), id: ch.id.toString(), deposit: ch.deposit, cumulative,
        usageHash: v ? Buffer.from(v.usageHash) : ZERO_HASH, voucher: v ? encodeVoucher(v) : null, openedAt: Number(ch.openedAt) * 1000, checkedAt: Date.now(),
      };
      this.map.set(provider, state);
      this.save();
      return state;
    }
    if (silent) throw new ChannelUnknown(`an open channel to this node is on chain (${silent.slice(0, 6)}…), but the node did not say where it stands; a second one is not opened on a guess`);
    return null;
  }

  /** Where a channel stands, in the node's words. A node that reads payment inside the seal is asked sealed and answers
   * sealed, so its hosting platform sees that a router asked, not about which channel, nor the voucher that comes back.
   * An older node is asked as before, with the channel in the query. */
  private async standing(provider: string, endpoint: string, address: string, again = false): Promise<{ voucher: string | null; owed: string } | null> {
    const wire = this.wireOf?.(provider);
    if (wire === 'missing') return null;
    if (!wire?.inside) {
      const r = await fetchNode(`${endpoint}/orrery/channel?address=${address}`, { timeoutMs: 5_000 }).catch(() => null);
      return r?.ok ? ((await r.json()) as { voucher: string | null; owed: string }) : null;
    }
    const sealed = sealRequest(wire.key, padRequest(Buffer.from(JSON.stringify({ address }))), 'wire', wire.mlkem);
    const r = await fetchNode(`${endpoint}/orrery/channel`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: sealed.body, timeoutMs: 5_000 }).catch(() => null);
    if (r?.status === 409 && !again && this.rewire) {
      // The node restarted with a new wire key: read it again (signature checked as before) and ask once more.
      await this.rewire(provider).catch(() => undefined);
      return this.standing(provider, endpoint, address, true);
    }
    if (!r?.ok) return null;
    try {
      const { box } = (await r.json()) as { box: string };
      return JSON.parse(decrypt(sealed.key, Buffer.from(box, 'base64')).toString('utf8')) as { voucher: string | null; owed: string };
    } catch {
      return null;
    }
  }

  private async open(provider: string, deposit: bigint): Promise<ChannelState> {
    if (!this.wallet) throw new PayerProblem(walletProblem({ wallet: null, lamports: 0, usdc: 0n, deposit })!);
    const id = randomBytes(8).readBigUInt64LE();
    const providerKey = new PublicKey(nodeOf(provider));
    const wallet = this.wallet;
    const channel = pda.channel(wallet.publicKey, providerKey, id);
    try {
      await sendFresh(this.conn, () => new Transaction().add(ins.openChannel(wallet.publicKey, providerKey, this.mint, id, deposit, this.session.publicKey)), [wallet]);
    } catch (e) {
      // A transaction can land while its confirmation times out. The channel id is ours alone, so if its account now
      // exists with our session key, it is open; opening another would lock a second deposit.
      const info = await this.conn.getAccountInfo(channel, 'confirmed').catch(() => null);
      if (!info || !decodeChannel(info.data).sessionKey.equals(this.session.publicKey)) {
        // It did not open. A deposit below the program's minimum fails whatever the wallet holds, so that is said
        // first; the minimum is read only now, so a router whose channels open makes no extra call for it.
        const min = await this.conn.getAccountInfo(pda.config()).then((i) => (i ? decodeConfig(i.data).minDeposit : null)).catch(() => null);
        const small = min === null ? null : depositProblem(deposit, min);
        if (small) throw new PayerProblem(small);
        // When the wallet is why, say that: it is not the node's failure.
        const lamports = await this.conn.getBalance(wallet.publicKey).catch(() => null);
        const usdc = await this.conn.getTokenAccountBalance(pda.ata(wallet.publicKey, this.mint)).then((b) => BigInt(b.value.amount)).catch(() => 0n);
        const why = lamports === null ? null : walletProblem({ wallet: wallet.publicKey.toBase58(), lamports, usdc, deposit });
        throw why ? new PayerProblem(why) : e;
      }
    }
    const state: ChannelState = {
      provider: nodeOf(provider), ...(numberOf(provider) > 1 ? { door: numberOf(provider) } : {}), channel: channel.toBase58(), id: id.toString(), deposit, cumulative: 0n,
      usageHash: ZERO_HASH, voucher: null, openedAt: Date.now(), checkedAt: Date.now(),
    };
    this.map.set(provider, state);
    this.save();
    return state;
  }

  async topUp(provider: string, atLeast: bigint): Promise<void> {
    const c = this.map.get(provider);
    if (!c || !this.wallet) return;
    const amount = atLeast > this.opts.deposit ? atLeast : this.opts.deposit;
    const wallet = this.wallet;
    await sendFresh(this.conn, () => new Transaction().add(ins.topUp(wallet.publicKey, new PublicKey(c.channel), this.mint, amount)), [wallet]);
    c.deposit += amount;
    this.save();
  }

  /** Goes on from the voucher a node holds when it is a later one than this record has. Only this session key can have
   * signed it: another router with the same wallet did, as happens while a new one takes over from the old. What that one
   * spent counts for today here too. Says whether it went on. */
  adopt(provider: string, voucher: string | null | undefined): boolean {
    const c = this.map.get(provider);
    if (!c || !voucher) return false;
    let v: ReturnType<typeof decodeVoucher>;
    try { v = decodeVoucher(voucher); } catch { return false; }
    if (v.cumulative <= c.cumulative || !verifyVoucher(this.session.publicKey, new PublicKey(c.channel), v)) return false;
    this.todaySpent();
    this.spend.units += v.cumulative - c.cumulative;
    c.cumulative = v.cumulative;
    c.usageHash = Buffer.from(v.usageHash);
    c.voucher = encodeVoucher(v);
    this.save();
    return true;
  }

  /** Pay for one finished request: extend the usage chain, write the line down, sign the new total, and return the voucher. */
  settle(provider: string, r: UsageRecord): string {
    const c = this.map.get(provider);
    if (!c) throw new Error('no channel');
    const before = c.usageHash, paid = c.cumulative;
    c.cumulative += r.cost;
    c.usageHash = nextUsageHash(before, r);
    this.bills.write(c.channel, nodeOf(provider), before, paid, r, c.usageHash);
    c.voucher = encodeVoucher(signVoucher(this.sign, new PublicKey(c.channel), c.cumulative, c.usageHash));
    this.todaySpent();
    this.spend.units += r.cost;
    this.save();
    if (c.deposit - c.cumulative < this.opts.topUpBelow) void this.topUp(provider, this.opts.deposit).catch(() => undefined);
    return c.voucher;
  }
}

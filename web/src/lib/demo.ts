// Server only. The "try it" page runs the real orrery-node router inside the site's server, with a small site
// wallet (DEMO_WALLET_KEY) that pays providers on mainnet. Same code a user runs with `npx orrery-node router`;
// the only differences are a lower deposit and a daily cap of $0.50.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { firstAsk, whatItSaw, type Asked, type Said } from './firstask';
import { inGenesisWeek, POOL_OPEN, TEAM_NODES } from './genesis-rows';
import { cappedHeaders, forgetGone, newcomerHeaders, HEARD_FOR_MS, newcomersToAsk, OWN_OUT, PRESS_OUT, ROUND_MS, someoneNew } from './newcomers';
import { RATE, wavOf } from './hear';
import { holders } from './holderpool';
import { NotNow, type Look } from './notnow';
import { capFor, DAY_CAP, SEALED_CAP_UNITS } from './passon';
import { payOut, type Signed } from './payday';
import { payListings } from './paylisting';
import { seenFromOutside } from './outside';
import { ORRERY_FACTS } from './facts';
import { Coming, isComing, notThere, Wake, WAKE } from './wake';

export const DEMO_PORT = Number(process.env.DEMO_PORT) || 17171;
/** The models of the site's own node, the one asked when nobody picks first. */
export const DEMO_MODELS = ['gpt-oss-120b', 'glm-5.4', 'kimi-k3.1-pro', 'minimax-m4', 'glm-5.3', 'deepseek-v4.1-flash', 'qwen4-35b-a3b', 'llama-3.3-70b', 'deepseek-v3', 'qwen3-235b'] as const;

type Trip = { at: number; model: string; route: string; provider: string; providerName: string; inputTokens: number; outputTokens: number; cost: string; billed?: string; ttftMs: number; totalMs: number; door?: number; sealed: boolean; /** Sealed to the node's own key, where there is no enclave. */ wire?: true; fellThrough: number; off?: number; /** Only to wake its model (lib/wake). */ woke?: boolean };
type ChannelState = Signed & { deposit: bigint; door?: number };
type ModelEntry = { id: string; price: { input: number; output: number }; kind?: string; holdersOnly?: boolean };
type NodeEntry = { address: string; account: { registeredAt: bigint; authority: PublicKey; active: boolean }; manifest: { name: string; models: ModelEntry[] } | null; unansweredAt?: number; wire?: unknown };
export type Demo = {
  router: { trips: Trip[]; /** How many questions it asks of a node at once; a router before 1.21.0 has none. */ atOnce?(address: string): number; close(): Promise<void>; stats: { all(): Map<string, { cooldownUntil: number }> } };
  channels: { list(): ChannelState[]; todaySpent(): bigint; ensure(provider: string, need: bigint): Promise<unknown> };
  registry: { entries: Map<string, NodeEntry>; refresh(): Promise<void>; usable(): NodeEntry[]; offers(model: string): { entry: NodeEntry; offer: ModelEntry }[] };
  wallet: string;
  /** Models whose server turned the site's own question away, left out until it answers one (lib/notnow). */
  notNow: NotNow;
  /** Asks one node the demo's own question now (lib/firstask). */
  first(typed: string, nowMs: number): Promise<Said>;
  /** Pays for the Solana listing of the next nodes that join (lib/paylisting). */
  listings: ReturnType<typeof payListings>;
  /** Has the model that answers next ready before the question comes (lib/wake). */
  wake: Wake;
  /** The nodes with a model that was asked for and is still being started (lib/wake). */
  coming: Coming;
};

const OWN = { say: 'In one sentence: why ask a model on someone else\u2019s machine?', words: OWN_OUT };
/** The same for a model server that turned a long question away: as long as a page out of somebody's lease, with room left
 * for as long an answer as the page asks for, and answered with one word. */
export const LONG = { say: `${Array.from({ length: 200 }, (_, i) => `Line ${i + 1}: the lamp beside the window is still on tonight.`).join('\n')}\nReply with the word ready and nothing else.`, words: PRESS_OUT, long: true };
/** And for one that turned a recording away: half a second of a soft tone. Whatever a model writes about it, one that listens takes it. */
export const SOUND = { say: 'Write down what is said in the recording, or a dash when nobody speaks.', words: 400, sound: Buffer.from(wavOf(Float32Array.from({ length: RATE / 2 }, (_, i) => Math.sin((i / RATE) * 440 * 2 * Math.PI) * 0.2))).toString('base64') };
/** And for one that turned a photo away: a word, painted, small enough to be written down here, and a JPEG like the photos people send. */
export const PHOTO = { say: 'Write down the word in the picture and nothing else.', words: 400, picture: 'data:image/jpeg;base64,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' };
/** How long the site waits for its own question. A computer at home may read a long one for minutes. */
const OWN_MS = 60_000, LONG_MS = 240_000;
/** How many questions the site asks of one node at the same time, where the node says it answers several: each over a
 * channel with a deposit of its own, opened the first time that many people ask at once. */
const AT_ONE_NODE = 4;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// How often the demo router goes back to the RPC on its own. It is one router on a server that is always on, so these
// are set for what a page shows rather than for the minute-by-minute picture a router on someone's machine keeps:
// the list of nodes and the wallet's token standing once an hour (answered from memory meanwhile), and the search for
// channels left over from earlier runs every six hours.
export const DEMO_REFRESH_SECS = 60 * 60;
export const DEMO_STANDING_MS = 60 * 60_000;
export const DEMO_SWEEP_MS = 6 * 60 * 60_000;

/** The demo's own question to one node, held to the cost cap of a visitor's question and paid like one. */
export async function ownQuestion(d: Pick<Demo, 'router'>, n: { address: string; model: string }, port = DEMO_PORT, q: { say: string; words: number; wake?: boolean; long?: boolean; picture?: string; sound?: string; /** The same question once more: what it saw is written down the first time. */ again?: boolean } = OWN): Promise<Asked> {
  const t0 = Date.now(), rested = d.router.stats.all().get(n.address)?.cooldownUntil ?? 0;
  const missed = (said: string) => q.again || console.log(`[demo] node ${n.address.slice(0, 6)} ${q.wake ? 'is not ready yet' : 'did not answer'} (${said})`);
  try {
    const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...newcomerHeaders(n.address), ...(q.picture || q.sound ? cappedHeaders(Number(capFor(n.address, TEAM_NODES))) : q.long ? cappedHeaders(Number(SEALED_CAP_UNITS)) : {}) },
      body: JSON.stringify({ model: n.model, max_tokens: q.words, ...(q.wake ? { apart: 'the site', alike: 1 } : {}), messages: [...(q.wake ? [{ role: 'system', content: ORRERY_FACTS }] : []), { role: 'user', content: q.sound ? [{ type: 'text', text: q.say }, { type: 'input_audio', input_audio: { data: q.sound, format: 'wav' } }] : q.picture ? [{ type: 'text', text: q.say }, { type: 'image_url', image_url: { url: q.picture } }] : q.say }] }),
      signal: AbortSignal.timeout(q.long ? LONG_MS : OWN_MS),
    });
    const j = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: unknown } }[]; error?: { code?: string; message?: string } };
    const ms = Date.now() - t0;
    if (!r.ok) {
      const said = whatItSaw(j.error);
      missed(said ? `${r.status}: ${said}` : String(r.status));
      // One model its server will not run says nothing about the node's others, so the node is not rested for it.
      const byModel = j.error?.code === 'context_length_exceeded' || (j.error?.code === 'all_failed' && /\((upstream_error|context_length_exceeded)\)/.test(j.error.message ?? '')), seen = d.router.stats.all().get(n.address);
      if (byModel && seen) seen.cooldownUntil = rested;
      return { ok: false, why: j.error?.code === 'budget' ? 'budget' : 'refused', ...(said ? { said } : {}), ...(byModel ? { byModel } : {}) };
    }
    const words = j.choices?.[0]?.message?.content;
    const trip = [...d.router.trips].reverse().find((t) => t.provider === n.address && t.at >= t0);
    if (trip && q.wake) trip.woke = true;
    // It answers, so it is asked again from now on, and not only once the rest is over that a failure before had earned it.
    const back = d.router.stats.all().get(n.address);
    if (back) back.cooldownUntil = 0;
    return { ok: true, answer: typeof words === 'string' ? words.trim() : '', ms, paid: trip ? trip.billed ?? trip.cost : null };
  } catch (e) {
    missed((e as Error).message.split('\n')[0]);
    return { ok: false, why: (e as Error).name === 'TimeoutError' ? 'silent' : 'refused' };
  }
}

/** Who is due the demo's own question: every new node it has not had an answer from since the last round, and in
 * Genesis week every node outside the team, so a node nobody has picked yet is asked and paid too. */
const due = (d: Demo, sinceMs = Date.now() - HEARD_FOR_MS) => newcomersToAsk(d.notNow.offered(d.registry.usable()), d.router.trips, Date.now(), sinceMs, (a) => inGenesisWeek(a, Date.now()));

const asking = new Map<string, Promise<Asked>>();
/** That question, asked until the model is there (lib/wake), and what comes of it says whether the page offers the model
 * (lib/notnow). `first`: what came of it just now. The same model is not asked for twice at a time. */
export function askOwn(d: Pick<Demo, 'router' | 'notNow' | 'coming'>, n: Look, first?: Asked, port = DEMO_PORT): Promise<Asked> {
  const key = `${n.sound ? 'sound' : n.photo ? 'photo' : n.long ? 'long' : 'any'} ${n.address} ${n.model}`, on = asking.get(key), q = n.sound ? SOUND : n.photo ? PHOTO : n.long ? LONG : OWN;
  if (on) return on;
  const ask = d.coming.until(n.address, (go) => (go === 1 && first ? Promise.resolve(first) : ownQuestion(d, n, port, { ...q, again: go > 1 }))).then(({ r, tries, ms, gaveUp }) => {
    if (gaveUp) console.log(`[demo] ${notThere(n.address.slice(0, 6), n.model, ms, tries)}`);
    d.notNow.heard(n, r!);
    return r!;
  }).finally(() => asking.delete(key));
  asking.set(key, ask);
  return ask;
}

/** Asks a node with the cheapest model it can be asked for and, when its model server turns that one away, with the next
 * one it lists, so a node with one model that does not run is still asked and paid for the others. */
async function meet(d: Demo, n: { address: string; model: string }, first: Asked, port: number): Promise<boolean> {
  for (let next: typeof n | undefined = n, tries = 0; next && tries < 3; tries++) {
    const r = await askOwn(d, next, tries ? undefined : first, port);
    if (r.ok || !r.byModel) return r.ok;
    [next] = newcomersToAsk(d.notNow.offered(d.registry.usable()).filter((e) => e.address === n.address), [], Date.now(), Date.now(), () => true);
  }
  return false;
}

/** Asks everyone who is due, one at a time; a model that is still being started keeps nobody else waiting. `met` keeps who has been asked at all since this server started. */
export async function greet(d: Demo, met: Set<string>, port = DEMO_PORT): Promise<number> {
  const asked = due(d), came: (boolean | Promise<boolean>)[] = [];
  for (const n of asked) met.add(n.address);
  for (const n of asked) {
    const r = await ownQuestion(d, n, port), of = meet(d, n, r, port);
    came.push(isComing(r) ? of : await of);
  }
  const answered = (await Promise.all(came)).filter(Boolean).length;
  if (asked.length) console.log(`[demo] round: ${answered} of ${asked.length} nodes answered`);
  return answered;
}

/** Opens (or checks) a channel to every usable provider before anyone asks, retrying the RPC's transient preflight
 * failures, and lifts the router's cool-down so a provider that only failed on our side is tried again. */
export async function warm(d: Demo): Promise<void> {
  for (const e of d.registry.usable()) {
    for (let i = 0; i < 5; i++) {
      try {
        await d.channels.ensure(e.address, 50_000n);
        const o = d.router.stats.all().get(e.address);
        if (o) o.cooldownUntil = 0;
        break;
      } catch (err) {
        console.log(`[demo] channel to ${e.address.slice(0, 6)} not ready (${(err as Error).message.split('\n')[0]}); retry ${i + 1}`);
        await pause(1500 * (i + 1));
      }
    }
  }
}

/** Channels opened under an older session key can no longer be signed against: ask to close them, then close them
 * once the provider's hour to redeem has passed, and the deposits and account rent come back to the demo wallet. Under
 * this run's session key, the newest open channels to each provider are kept whoever holds them (this run, or the previous
 * instance still finishing during a deploy), as many as the site asks questions of one node at once; only older ones are
 * closed. */
async function tidy(d: Demo, conn: Connection, wallet: Keypair, session: PublicKey): Promise<void> {
  const { ACCOUNT, decodeChannel, decodeProvider, ins, programId } = await import('orrery-node/dist/chain/program.js');
  const live = new Set(d.channels.list().map((c) => c.channel));
  const accs = await conn.getProgramAccounts(programId(), {
    filters: [
      { memcmp: { offset: 0, bytes: Buffer.from(ACCOUNT.Channel).toString('base64'), encoding: 'base64' } },
      { memcmp: { offset: 8, bytes: wallet.publicKey.toBase58() } },
    ],
  });
  const now = Math.floor(Date.now() / 1000);
  const newest = new Map<string, { key: string; at: bigint }[]>(), most = d.router.atOnce ? AT_ONE_NODE : 1;
  for (const { pubkey, account } of accs) {
    const c = decodeChannel(account.data);
    if (c.closingAt !== 0n || !c.sessionKey.equals(session)) continue;
    const p = c.provider.toBase58();
    newest.set(p, [...(newest.get(p) ?? []), { key: pubkey.toBase58(), at: c.openedAt }].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, most));
  }
  const kept = new Set([...newest.values()].flat().map((n) => n.key));
  for (const { pubkey, account } of accs) {
    if (live.has(pubkey.toBase58()) || kept.has(pubkey.toBase58())) continue;
    const c = decodeChannel(account.data);
    try {
      if (c.closingAt === 0n) {
        await sendAndConfirmTransaction(conn, new Transaction().add(ins.requestClose(wallet.publicKey, pubkey)), [wallet], { commitment: 'confirmed' });
        console.log(`[demo] asked to close ${pubkey.toBase58().slice(0, 6)} from an earlier run`);
      } else if (now >= Number(c.closingAt)) {
        const info = await conn.getAccountInfo(c.provider);
        if (!info) continue;
        const prov = decodeProvider(info.data);
        await sendAndConfirmTransaction(conn, new Transaction().add(ins.closeChannel(wallet.publicKey, prov.authority, pubkey, c.payer, c.mint)), [wallet], { commitment: 'confirmed' });
        console.log(`[demo] closed ${pubkey.toBase58().slice(0, 6)}; its deposit is back in the demo wallet`);
      }
    } catch (e) {
      console.log(`[demo] tidy ${pubkey.toBase58().slice(0, 6)}: ${(e as Error).message.split('\n')[0]}`);
    }
  }
}

// One router for the whole server. A page and an API route each load their own copy of this file, so what is running is
// kept on globalThis: with a copy each, whichever was asked first held the port and the other could not start.
type Running = { boot: Promise<Demo | null> | null; sweeper: (() => Promise<void>) | null; lastSweep: number; lookedAt: Map<string, number>; handed: Map<string, bigint> };
const running: Running = ((globalThis as { __orreryDemo?: Running }).__orreryDemo ??= { boot: null, sweeper: null, lastSweep: 0, lookedAt: new Map(), handed: new Map() });

/** The demo wallet's key, which signs the answer cards for the answers it paid for; null where the site runs without one. */
export function demoWalletKey(): Uint8Array | null {
  const key = process.env.DEMO_WALLET_KEY;
  if (!key) return null;
  try {
    const k = Uint8Array.from(JSON.parse(key));
    return k.length === 64 ? k : null;
  } catch {
    return null;
  }
}

export function demo(): Promise<Demo | null> {
  if (!running.boot) running.boot = start().catch((e) => {
    console.error(`[demo] router failed to start: ${(e as Error).message}`);
    running.boot = null;
    return null;
  });
  return running.boot;
}

async function start(): Promise<Demo | null> {
  const key = process.env.DEMO_WALLET_KEY;
  const rpc = process.env.SOLANA_RPC_URL;
  if (!key || !rpc) return null;
  const home = process.env.ORRERY_HOME ?? '/tmp/orrery-demo';
  process.env.ORRERY_HOME = home;
  mkdirSync(`${home}/router`, { recursive: true });
  const [{ Router }, { Channels }, { Registry }, { HolderBook }, { USDC_MAINNET }, { decodeProvider, pda, programId }] = await Promise.all([
    import('orrery-node/dist/router/server.js'),
    import('orrery-node/dist/router/channels.js'),
    import('orrery-node/dist/router/registry.js'),
    import('orrery-node/dist/holder.js'),
    import('orrery-node/dist/brand.js'),
    import('orrery-node/dist/chain/program.js'),
  ]);
  const conn = new Connection(rpc, 'confirmed');
  const wallet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(key)));
  // The session key comes from the wallet key, so every run signs with the same one and can pick up the channel the
  // previous run left open (the router finds it on chain and checks the node's last voucher) instead of opening another.
  const session = Keypair.fromSeed(createHash('sha256').update('orrery-demo-session/1').update(Buffer.from(wallet.secretKey)).digest());
  const channels = new Channels(conn, wallet, session, new PublicKey(USDC_MAINNET), `${home}/router/channels.json`, {
    deposit: 200_000n,
    topUpBelow: 50_000n,
    dailyCap: DAY_CAP + (holders(demoWalletKey())?.cap ?? 0n),
  });
  const registry = new Registry(conn, { allowDev: false, measurements: [] });
  const router = new Router({
    port: DEMO_PORT, host: '127.0.0.1', route: 'auto', minReputation: 0, registry, channels, conn, refreshSecs: DEMO_REFRESH_SECS, ...({ atOnce: AT_ONE_NODE } as object),
    holders: new HolderBook(conn, DEMO_STANDING_MS, undefined, { serveStale: true }), log: (l: string) => console.log(`[demo] ${l}`),
  });
  await router.start();
  const d = { router, channels, registry, wallet: wallet.publicKey.toBase58() } as unknown as Demo;
  d.coming = new Coming();
  d.notNow = new NotNow((n) => askOwn(d, n), (l) => console.log(`[demo] ${l}`));
  d.wake = new Wake({
    trips: () => d.router.trips, ask: (n, go) => ownQuestion(d, n, DEMO_PORT, { ...WAKE, again: go > 1 }), spent: () => d.channels.todaySpent(), cap: DAY_CAP, log: (l) => console.log(`[demo] ${l}`),
    coming: d.coming, never: (n, r) => d.notNow.heard(n, r),
  });
  d.first = firstAsk({
    listings: () => d.registry.entries.values(),
    // The listing itself, or the one its wallet's address leads to: two accounts in one read.
    onChain: async (address) => {
      const key = new PublicKey(address);
      const got = await conn.getMultipleAccountsInfo([key, pda.provider(key)], 'confirmed');
      return got.some((a) => {
        if (!a?.owner.equals(programId())) return false;
        try { return !!decodeProvider(a.data); } catch { return false; }
      });
    },
    reread: () => d.registry.refresh(),
    // Whoever pressed is told at once what came of it, and a model that is still being started is asked for again meanwhile.
    ask: async (n) => {
      const r = await ownQuestion(d, n);
      if (r.ok || !isComing(r)) return d.notNow.heard(n, r), r;
      void askOwn(d, n, r);
      return { ...r, again: true };
    },
    inPool: (a, now) => POOL_OPEN && inGenesisWeek(a, now),
    team: TEAM_NODES,
  });
  const desk = payListings({ conn, payer: wallet, mint: new PublicKey(USDC_MAINNET), listed: () => d.registry.entries.keys(), seen: (url) => seenFromOutside(url), log: (l) => console.log(`[demo] ${l}`), next: 'orrerynode.com asks it a first question in a moment and pays for the answer' });
  d.listings = {
    ...desk,
    // A node that was just listed gets its first question right after, without anyone pressing for it.
    pay: async (tx, from, now) => {
      const r = await desk.pay(tx, from, now);
      if (r.ok) setTimeout(() => void d.first(r.listing, Date.now()).then((s) => console.log(`[demo] ${r.listing.slice(0, 6)} was just listed: ${s.text}`), () => undefined), 3_000).unref();
      return r;
    },
  };
  // Clean up before the first request: channels from earlier runs under another session key are closed (their
  // deposits come back after the grace period); an open one under this session key is left for the router to resume.
  const sweep = async () => {
    running.lastSweep = Date.now();
    await tidy(d, conn, wallet, session.publicKey).catch((e) => console.log(`[demo] tidy: ${(e as Error).message.split('\n')[0]}`));
  };
  // What the demo has signed to other people's nodes goes to their wallets once a day (lib/payday), also right after a
  // deploy, since what this server remembers of the last time does not outlive one, and within the hour or two to a node
  // that has gone off.
  const payday = () => {
    const here = new Set(d.registry.usable().map((e) => e.address));
    return payOut({
      conn, wallet, session: session.publicKey, mint: new PublicKey(USDC_MAINNET), list: d.channels.list(), lookedAt: running.lookedAt, team: TEAM_NODES,
      walletOf: (p) => d.registry.entries.get(p)?.account.authority, nowMs: Date.now(), log: (l) => console.log(`[demo] ${l}`),
      away: { is: (p) => !here.has(p), handed: running.handed },
    }).catch((e) => console.log(`[demo] payday: ${(e as Error).message.split('\n')[0]}`));
  };
  running.sweeper = async () => {
    await sweep();
    await payday();
  };
  await sweep();
  await warm(d);
  void payday();
  const met = new Set<string>();
  void greet(d, met);
  setInterval(() => void running.sweeper?.(), DEMO_SWEEP_MS).unref();
  // A payout that did not go through is tried again with the next round; while none is due this reads nothing.
  setInterval(() => void greet(d, met).then(payday), ROUND_MS).unref();
  // A node the hourly reading has just found, or one that is back, is asked within the minute. This looks only at what is
  // already in memory.
  setInterval(() => { forgetGone(met, d.registry.usable()); if (someoneNew(due(d), met)) void greet(d, met); }, 60_000).unref();
  // A model left out because its server turned the site's question away is asked again when its time has come.
  setInterval(() => d.notNow.look(d.registry.usable()), 60_000).unref();
  return d;
}

/** The sweep also runs on the back of requests, in case the server's timers were paused between them. */
export function sweepIfDue(): void {
  if (running.sweeper && Date.now() - running.lastSweep > DEMO_SWEEP_MS) void running.sweeper();
}

// Apps without API keys: a router that ships inside an app. The app starts one for its user with the user's own wallet,
// points any OpenAI client at the address it gets back, and every answer is paid from that wallet, per answer, through
// the same payment channels the orrery router opens. The developer holds no key and sends no invoice.
//
//   import { startRouter } from 'orrery-node';
//   const r = await startRouter({ wallet: userKeypair, home: '/path/to/app-data/orrery', rpc: process.env.SOLANA_RPC });
//   const client = new OpenAI({ baseURL: r.url, apiKey: 'none' });
//   ...
//   await r.close();
//
// Or no router at all: an SDK the app uses already, given one thing. A site pays for the answers (or the user's wallet
// pays the site), and each request is sealed in this process to the node that answers it.
//
//   const client = new OpenAI(sealed('desk.example.com'));
//
// And the holder check, for an app that opens its own features to $OREY holders: the user's wallet signs a proof, the
// app asks its router.
//
//   const proof = await holderCheckProof(userWallet, 'notes-app');
//   const { holder } = await checkHolder(routerUrl, proof);
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { Keypair, PublicKey } from '@solana/web3.js';
import { TICKER, USDC_MAINNET } from './brand.ts';
import { rpcConnection } from './chain/connect.ts';
import { HolderBook, sharePct, standingLine, tierOff, type HolderTier, type Standing } from './holder.ts';
import { loadKeypair, loadOrCreateKeypair, signerOf } from './keys.ts';
import { Channels } from './router/channels.ts';
import { HOLDER_CHECK_APP, holderCheckMessage, type HolderCheckAnswer } from './router/holdercheck.ts';
import { NEWCOMER_EVERY } from './router/newcomers.ts';
import { ROUTES, type Route } from './router/policy.ts';
import { Registry } from './router/registry.ts';
import { atOnceFrom } from './router/doors.ts';
import { HOLDER_LANE_BP, Router } from './router/server.ts';

/** A wallet with its key: a Keypair of the program's own @solana/web3.js, whichever version that is, or its two halves. */
export type Wallet = { publicKey: { toBase58(): string }; secretKey: Uint8Array };

export type EmbedOptions = {
  /** The app user's wallet, as a keypair or the path of its key file: every answer is paid from it. */
  wallet: Wallet | string;
  /** A folder of the app's where this router keeps its session key, its channels and what it learned of the nodes. */
  home: string;
  /** The Solana RPC the router reads the network from and settles through. */
  rpc: string;
  /** The port on 127.0.0.1; any free one when left out. */
  port?: number;
  route?: Route;
  /** Dollars: what each new channel to a node holds, when to top one up, and the most this wallet spends in a day (UTC). */
  deposit?: number;
  topUpBelow?: number;
  dailyCap?: number;
  /** How many questions go to one node at the same time, each paid on a channel with a deposit of its own (orrery router
   * --at-once): 1 unless set, at most 16. Only a node that says it answers several at once is asked so. */
  atOnce?: number;
  /** Ask only the nodes that give the user's wallet its $OREY holder price, and list only the models it gets that
   * price on, as orrery router --holder-only does. A request can still say x-orrery-holder-only: 0 to ask them all. */
  holderOnly?: boolean;
  /** Ask busy nodes to keep the user's place between the steps of a job on every request, as orrery router --keep-place
   * does: a node that keeps $OREY holders' places holds the slot while the app's agent works. */
  keepPlace?: boolean;
  /** One new conversation in this many goes first to a node in its first week that costs no more than the route's pick:
   * 10 unless set, 0 for none (orrery router --newcomers). */
  newcomers?: number;
  /** The model server on the user's own computer, like http://127.0.0.1:11434/v1: a chat request for a model it lists is
   * answered there, with no channel, payment or seal, and every other model goes to the network (orrery router --local). */
  local?: string;
  /** With local: a chat request bigger than this many tokens (prompt and max_tokens) goes to the network instead when a
   * node serves its model (orrery router --local-up-to). */
  localUpTo?: number;
  /** Write nothing about requests to disk (orrery router --keep none): no log of answers, no task budgets, no count of
   * what each node was sent. Spend, budgets and agent caps count in memory while the router runs; channels are kept. */
  keep?: 'none';
  /** The settlement mint; USDC unless set. */
  mint?: string;
  log?: (line: string) => void;
};

export { sealed, sealedFetch, type SealedFetchOptions } from './sealed-fetch.ts';
/** What the app's user gets for holding $OREY, for the app to show them. */
export { holderCheckMessage };
export type { HolderCheckAnswer };

/** What a user's wallet hands an app for the holder check: its address, the app's name and the time, signed. */
export type HolderProof = { wallet: string; app: string; at: number; signature: string };

/** A wallet that signs: a Keypair, or a browser wallet's { publicKey, signMessage } (wallet-adapter gives the signature
 * bytes, an injected provider such as Phantom's gives { signature }). */
export type HolderSigner = Wallet | {
  publicKey: { toBase58(): string } | string;
  signMessage: (message: Uint8Array) => Uint8Array | { signature: Uint8Array } | Promise<Uint8Array | { signature: Uint8Array }>;
};

/** The holder check, the user's side: the wallet signs orrery-holder-check|<app>|<time in ms>, and the proof goes to the
 * app, which asks its router with checkHolder. It holds for two minutes, and for this app only. */
export async function holderCheckProof(wallet: HolderSigner, app: string, at = Date.now()): Promise<HolderProof> {
  if (!HOLDER_CHECK_APP.test(app)) throw new Error('the app name is 1 to 64 letters, digits, dots, dashes or underscores, as the router reads it');
  const message = holderCheckMessage(app, at);
  const signed = 'secretKey' in wallet ? signerOf(Keypair.fromSecretKey(wallet.secretKey))(message) : await wallet.signMessage(message);
  const signature = signed instanceof Uint8Array ? signed : signed.signature;
  const address = typeof wallet.publicKey === 'string' ? wallet.publicKey : wallet.publicKey.toBase58();
  return { wallet: address, app, at, signature: Buffer.from(signature).toString('base64url') };
}

/** The holder check, the app's side: asks the router at routerUrl (its own address, or the /v1 one a client is given)
 * whether the wallet that made the proof holds $OREY, at least minShareBp of the supply (0.01% unless asked for more),
 * read from chain through the holder cache the router already keeps. Throws with the router's reason when the proof
 * does not hold or the router cannot read the chain just now. */
export async function checkHolder(routerUrl: string, proof: HolderProof, o: { minShareBp?: number; fetch?: typeof fetch } = {}): Promise<HolderCheckAnswer> {
  const base = routerUrl.replace(/\/+$/, '').replace(/\/v1$/, '');
  const r = await (o.fetch ?? fetch)(`${base}/orrery/holder-check`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...proof, ...(o.minShareBp !== undefined ? { minShareBp: o.minShareBp } : {}) }),
  });
  const j = (await r.json().catch(() => ({}))) as Partial<HolderCheckAnswer> & { error?: { code?: string; message?: string } };
  if (r.status !== 200 || typeof j.holder !== 'boolean') throw new Error(`the holder check was refused (${r.status}${j.error?.code ? ` ${j.error.code}` : ''}): ${j.error?.message ?? 'no reason given'}`);
  return { wallet: j.wallet ?? proof.wallet, app: j.app ?? proof.app, holder: j.holder, share: j.share ?? '0%', needs: j.needs ?? '', ...(typeof j.readAt === 'string' && Number.isFinite(Date.parse(j.readAt)) ? { readAt: j.readAt } : {}) };
}

export type AppHolder = {
  /** True from 0.01% of the supply: the share holder lanes and holder slots are kept for. */
  holder: boolean;
  /** The wallet's share of the supply, e.g. "2.00%". */
  share: string;
  /** The best holder price it gets at a node on the map, in basis points off (3500 is 35% off), and the nodes that give it. */
  bestOff: number;
  at: string[];
  /** The sentence orrery status says about this wallet, or null when no node lists a holder price. */
  line: string | null;
};

/** Where a wallet stands as a holder, worked out from its balance and the holder prices the nodes list. */
export function appHolderOf(s: Standing | null, nodes: { name: string; tiers?: HolderTier[] }[]): AppHolder | null {
  if (!s) return null;
  const offs = nodes.map((n) => ({ name: n.name, off: tierOff(n.tiers, s.balance, s.supply) }));
  const bestOff = Math.max(0, ...offs.map((x) => x.off));
  return {
    holder: s.balance > 0n && s.supply > 0n && s.balance * 10_000n >= s.supply * HOLDER_LANE_BP,
    share: sharePct(s),
    bestOff,
    at: bestOff > 0 ? offs.filter((x) => x.off === bestOff).map((x) => x.name) : [],
    line: standingLine(s, nodes, TICKER),
  };
}

export type EmbeddedRouter = {
  /** The OpenAI base URL to give a client: http://127.0.0.1:<port>/v1. No API key is checked. */
  url: string;
  /** The wallet that pays, as an address. */
  wallet: string;
  router: Router;
  /** What the user's wallet gets for holding $OREY right now, from the holder balance the router keeps for its prices;
   * null when the chain cannot be read. */
  holder: () => Promise<AppHolder | null>;
  /** Lets answers in flight finish (up to 20 s), hands over what is owed, and stops listening. */
  close: () => Promise<void>;
};

const dollars = (n: number, what: string) => {
  if (!Number.isFinite(n) || n < 0) throw new Error(`${what} is a number of dollars, 0 or more`);
  return BigInt(Math.round(n * 1e6));
};

export async function startRouter(o: EmbedOptions): Promise<EmbeddedRouter> {
  if (!o.home) throw new Error('home is a folder of the app’s where the router keeps its channels');
  if (!o.rpc) throw new Error('rpc is the Solana RPC the router reads the network from');
  const route = o.route ?? 'auto';
  if (!ROUTES.includes(route)) throw new Error(`unknown route ${route}`);
  const money = { deposit: dollars(o.deposit ?? 2, 'deposit'), topUpBelow: dollars(o.topUpBelow ?? 0.25, 'topUpBelow'), dailyCap: dollars(o.dailyCap ?? 5, 'dailyCap') };
  const wallet = typeof o.wallet === 'string' ? loadKeypair(o.wallet) : Keypair.fromSecretKey(o.wallet.secretKey);
  const conn = rpcConnection(o.rpc);
  const session = loadOrCreateKeypair(join(o.home, 'session.json'));
  const registry = new Registry(conn, { allowDev: false, measurements: [] }, join(o.home, 'pins.json'), o.keep === 'none' ? undefined : join(o.home, 'watched.json'));
  const channels = new Channels(conn, wallet, session, new PublicKey(o.mint ?? USDC_MAINNET), join(o.home, 'channels.json'), money);
  const router = new Router({
    port: o.port ?? 0, route, minReputation: 0.2, newcomers: o.newcomers ?? NEWCOMER_EVERY, registry, channels, conn, refreshSecs: 60, atOnce: atOnceFrom(o.atOnce, 'atOnce'), holderOnly: !!o.holderOnly, keepPlace: !!o.keepPlace,
    ...(o.local ? { local: o.local } : {}),
    ...(o.localUpTo !== undefined ? { localUpTo: o.localUpTo } : {}),
    ...(o.keep ? { keep: o.keep } : {}),
    holders: new HolderBook(conn, 60_000, undefined, { serveStale: true }),
    observedPath: join(o.home, 'observed.json'), peerNotesPath: join(o.home, 'peer-notes.json'),
    ...(o.log ? { log: o.log } : {}),
  } as ConstructorParameters<typeof Router>[0]);
  const server = await router.start();
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    wallet: wallet.publicKey.toBase58(),
    router,
    holder: async () => appHolderOf(await router.standing(), [...registry.entries.values()]
      .filter((e) => e.account.active && !e.problem && e.manifest?.holder?.tiers?.length)
      .map((e) => ({ name: e.manifest?.name ?? e.address.slice(0, 6), tiers: e.manifest!.holder!.tiers }))),
    close: async () => {
      await router.drain(20_000);
      await router.close();
    },
  };
}

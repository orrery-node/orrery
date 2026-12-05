// Apps without API keys: a router that ships inside an app. The app starts one for its user with the user's own wallet,
// points any OpenAI client at the address it gets back, and every answer is paid from that wallet, per answer, through
// the same payment channels the orrery router opens. The developer holds no key and sends no invoice.
//
//   import { startRouter } from 'orrery-node';
//   const r = await startRouter({ wallet: userKeypair, home: '/path/to/app-data/orrery', rpc: process.env.SOLANA_RPC });
//   const client = new OpenAI({ baseURL: r.url, apiKey: 'none' });
//   ...
//   await r.close();
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from './brand.ts';
import { rpcConnection } from './chain/connect.ts';
import { HolderBook } from './holder.ts';
import { loadKeypair, loadOrCreateKeypair } from './keys.ts';
import { Channels } from './router/channels.ts';
import { ROUTES, type Route } from './router/policy.ts';
import { Registry } from './router/registry.ts';
import { Router } from './router/server.ts';

export type EmbedOptions = {
  /** The app user's wallet, as a keypair or the path of its key file: every answer is paid from it. */
  wallet: Keypair | string;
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
  /** The settlement mint; USDC unless set. */
  mint?: string;
  log?: (line: string) => void;
};

export type EmbeddedRouter = {
  /** The OpenAI base URL to give a client: http://127.0.0.1:<port>/v1. No API key is checked. */
  url: string;
  /** The wallet that pays, as an address. */
  wallet: string;
  router: Router;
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
  const wallet = typeof o.wallet === 'string' ? loadKeypair(o.wallet) : o.wallet;
  const conn = rpcConnection(o.rpc);
  const session = loadOrCreateKeypair(join(o.home, 'session.json'));
  const registry = new Registry(conn, { allowDev: false, measurements: [] }, join(o.home, 'pins.json'), join(o.home, 'watched.json'));
  const channels = new Channels(conn, wallet, session, new PublicKey(o.mint ?? USDC_MAINNET), join(o.home, 'channels.json'), money);
  const router = new Router({
    port: o.port ?? 0, route, minReputation: 0.2, registry, channels, conn, refreshSecs: 60,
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
    close: async () => {
      await router.drain(20_000);
      await router.close();
    },
  };
}

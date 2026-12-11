// Server only. The few chain reads behind asking from your own wallet, each kept so visitors share it: a recent
// blockhash (20 seconds), the program's config (six hours: its close grace period and minimum deposit, read only when
// someone closes or signs from the ask card), and a node's wallet when it is no longer on the site's node list (only
// when a channel to it closes).
/// <reference path="../types/orrery-node.d.ts" />
import { Connection, PublicKey } from '@solana/web3.js';
import { decodeConfig, decodeProvider, pda } from 'orrery-node/dist/chain/program.js';
import { Blockhashes, Kept } from './walletrelay.ts';

let conn: Connection | null = null;
let hashes: Blockhashes | null = null;
let config: Kept<{ closeGraceSecs: number; minDeposit: bigint }> | null = null;

function connection(): Connection | null {
  const rpc = process.env.SOLANA_RPC_URL;
  if (!rpc) return null;
  conn ??= new Connection(rpc, 'confirmed');
  return conn;
}

export function siteBlockhash(): Promise<string> | null {
  const c = connection();
  if (!c) return null;
  hashes ??= new Blockhashes(async () => (await c.getLatestBlockhash()).blockhash);
  return hashes.get();
}

export function programConfig(): Promise<{ closeGraceSecs: number; minDeposit: bigint }> | null {
  const c = connection();
  if (!c) return null;
  config ??= new Kept(async () => {
    const info = await c.getAccountInfo(pda.config());
    if (!info) throw new Error('no program config');
    const d = decodeConfig(info.data);
    return { closeGraceSecs: Number(d.closeGraceSecs), minDeposit: d.minDeposit };
  }, 6 * 3_600_000);
  return config.get();
}

export function closeGraceSecs(): Promise<number> | null {
  return programConfig()?.then((c) => c.closeGraceSecs) ?? null;
}

export async function nodeAuthority(node: string): Promise<string | null> {
  const c = connection();
  if (!c) return null;
  const info = await c.getAccountInfo(new PublicKey(node));
  return info ? decodeProvider(info.data).authority.toBase58() : null;
}

// Server only. The few chain reads behind asking from your own wallet, each kept so visitors share it: a recent
// blockhash (20 seconds), the program's config (six hours: its close grace period and minimum deposit, read only when
// someone closes or signs from the ask card), and a node's wallet when it is no longer on the site's node list (only
// when a channel to it closes), and the channels of a bill somebody checks here (a minute each).
/// <reference path="../types/orrery-node.d.ts" />
import { Connection, PublicKey } from '@solana/web3.js';
import { decodeChannel, decodeConfig, decodeProvider, pda, programId } from 'orrery-node/dist/chain/program.js';
import type { OnSolana } from './bill.ts';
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

const channels = new Map<string, { at: number; value: OnSolana | null }>();
const CHANNEL_KEPT_MS = 60_000;

/** What the program holds about these payment channels; null for one that is closed or never was. One read for all of
 * them, kept for a minute. Null altogether when this site has no way to ask Solana. */
export async function channelsOf(addresses: string[], now = Date.now()): Promise<Record<string, OnSolana | null> | null> {
  const c = connection();
  if (!c) return null;
  for (const [k, v] of channels) if (now - v.at >= CHANNEL_KEPT_MS) channels.delete(k);
  const ask = addresses.filter((a) => !channels.has(a));
  if (ask.length) {
    const infos = await c.getMultipleAccountsInfo(ask.map((a) => new PublicKey(a)));
    infos.forEach((info, i) => {
      let value: OnSolana | null = null;
      if (info?.owner.equals(programId())) {
        try {
          const d = decodeChannel(info.data);
          value = { redeemed: d.redeemed.toString(), deposit: d.deposit.toString(), usageHash: Buffer.from(d.usageHash).toString('hex'), payer: d.payer.toBase58(), node: d.provider.toBase58() };
        } catch {
          // An account of the program that is no channel: a node's listing, for one.
        }
      }
      channels.set(ask[i], { at: now, value });
    });
  }
  return Object.fromEntries(addresses.map((a) => [a, channels.get(a)?.value ?? null]));
}

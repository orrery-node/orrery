// The site that pays for somebody's answers, as the computer that asks sees it: what it answers with, what it charges, and
// the key a node has in its listing on Solana, which no site is believed about.
import { PublicKey } from '@solana/web3.js';
import { plain } from './ask.ts';
import { ACCOUNT, decodeProvider, programId } from './chain/program.ts';
import type { rpcConnection } from './chain/connect.ts';

/** The node key in a listing, as this computer reads it on Solana, for whoever seals to it. */
export const listedOn = (conn: Pick<ReturnType<typeof rpcConnection>, 'getAccountInfo'>) => async (address: string): Promise<Uint8Array | null> => {
  const at = await conn.getAccountInfo(new PublicKey(address));
  return at && at.owner.equals(programId()) && Buffer.from(at.data.subarray(0, 8)).equals(ACCOUNT.Provider) ? decodeProvider(at.data).nodeKey.toBytes() : null;
};

/** The models a site pays for right now, and what it charges for an answer, in dollars, when it does. */
export async function offersOf(site: URL, get: (url: string, init: { timeoutMs?: number; headers?: Record<string, string> }) => Promise<Response>, invite?: string): Promise<{ models: string[]; charge: string | null }> {
  const r = await get(site.href, { timeoutMs: 15_000, ...(invite ? { headers: { authorization: `Bearer ${invite}` } } : {}) }).catch((e: Error & { cause?: { code?: string } }) => { throw new Error(`${site.host} did not answer (${e.cause?.code ?? e.message})`); });
  const j = (await r.json().catch(() => null)) as { models?: unknown; charge?: unknown; error?: unknown } | null;
  if (r.status === 401 && typeof j?.error === 'string') throw new Error(`${site.host}: ${plain(j.error).slice(0, 300)}`);
  if (!r.ok || !Array.isArray(j?.models)) throw new Error(`${site.host} answered with status ${r.status}, so it may not be a site that takes questions`);
  return { models: j.models.filter((m): m is string => typeof m === 'string' && m.length > 0), charge: typeof j.charge === 'string' && /^\d+\.\d+$/.test(j.charge) ? j.charge : null };
}

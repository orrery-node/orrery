// Sending a transaction through a load-balanced RPC sometimes fails its preflight with no logs: the node that
// simulated it had not seen the blockhash yet. That is not the transaction's fault, so build it again with a fresh
// blockhash and send it again, a few times. Any other error is returned as is.
//
// Every command sends from here, and waits by asking for the transaction's status until it is confirmed, has failed or
// is too old to land. The RPC could tell it over a websocket (`sendAndConfirmTransaction` does that), but plenty of
// networks block those, and a notice that never comes makes a transaction that landed look like one that did not: a
// router would wait a minute for a channel that has long been open, and send a top-up a second time.
import type { Connection, Signer, Transaction } from '@solana/web3.js';
import bs58 from 'bs58';

const TRANSIENT = /blockhash not found|block height exceeded|simulation failed[\s\S]*logs:\s*\[\s*\]|node is behind|429|too many requests/i;

export function isTransient(err: unknown): boolean {
  return TRANSIENT.test((err as Error)?.message ?? String(err));
}

type StatusSource = Pick<Connection, 'getSignatureStatuses' | 'getBlockHeight'>;
/** Behind one address there are often several RPC servers, and the one asked for the height may be this many blocks ahead
 * of the one asked for the transaction. */
const AHEAD = 30;
/** How long an RPC may say nothing at all before the wait is given up. */
const SILENT_MS = 60_000;

/** Asks for a transaction's status until it is confirmed (null), failed (the chain's error) or too old (throws). An RPC
 * that fails to answer has said nothing about the transaction, so it is asked again. */
export async function pollStatus(conn: StatusSource, signature: string, lastValidBlockHeight: number, everyMs = 500, silentMs = SILENT_MS): Promise<unknown | null> {
  let heardAt = Date.now(), old = false;
  for (;;) {
    try {
      const st = (await conn.getSignatureStatuses([signature], ...(old ? [{ searchTransactionHistory: true }] : []))).value[0];
      heardAt = Date.now();
      if (st?.err) return st.err;
      if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') return null;
      // Too old by the height that was read before it was asked for once more, everywhere the RPC keeps transactions.
      if (old && !st) break;
      old = (await conn.getBlockHeight('confirmed')) > lastValidBlockHeight + AHEAD;
    } catch (e) {
      if (Date.now() - heardAt >= silentMs) throw new Error(`the Solana RPC stopped answering, so whether ${signature} went through is not known. Look it up before you send it again`, { cause: e });
    }
    if (!old) await new Promise((r) => setTimeout(r, everyMs));
  }
  throw new Error(`block height exceeded: ${signature} expired before it was confirmed`);
}

/** Signs one transaction, sends it and waits for it. */
export async function sendOne(conn: Connection, tx: Transaction, signers: Signer[], everyMs = 500): Promise<string> {
  const latest = await conn.getLatestBlockhash('confirmed');
  tx.recentBlockhash = latest.blockhash;
  tx.lastValidBlockHeight = latest.lastValidBlockHeight;
  tx.sign(...signers);
  const signature = await conn.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed' });
  const failed = await pollStatus(conn, signature, latest.lastValidBlockHeight, everyMs);
  if (failed) throw new Error(`transaction ${signature} failed (${JSON.stringify(failed)})`);
  return signature;
}

/** Waits for a transaction that was already sent. Returns the chain's error if it failed, null if it is confirmed. */
export const confirmed = (conn: StatusSource, signature: string, latest: { lastValidBlockHeight: number }): Promise<unknown | null> => pollStatus(conn, signature, latest.lastValidBlockHeight);

export async function sendFresh(conn: Connection, build: () => Transaction, signers: Signer[], tries = 4): Promise<string> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await sendOne(conn, build(), signers);
    } catch (err) {
      last = err;
      if (!isTransient(err) || i === tries - 1) throw err;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw last;
}

/** Told a transaction's signature before it leaves, and the block after which it counts as lost. */
export type Sending = (signature: string, until: number) => void;
/** About a minute of blocks more than a transaction can land in. Behind one address there are often several RPC servers, and
 * the one that is asked for the height may be ahead of the one that is asked for the transaction. */
export const SURELY = 150;

/** Sends one transaction, saying first which one. Whoever wrote that down can ask the chain about it later, so a
 * connection that goes away in the middle never makes a transaction that landed look unsent. */
export async function sendNoted(conn: Connection, tx: Transaction, signer: Signer, sending?: Sending, tries = 4): Promise<string> {
  const latest = await conn.getLatestBlockhash('confirmed');
  tx.feePayer = signer.publicKey;
  tx.recentBlockhash = latest.blockhash;
  tx.lastValidBlockHeight = latest.lastValidBlockHeight;
  tx.sign(signer);
  const signature = bs58.encode(tx.signature!), bytes = tx.serialize();
  sending?.(signature, latest.lastValidBlockHeight + SURELY);
  for (let i = 1; ; i++) {
    try {
      // The same bytes each time: however often they are sent, they land once.
      await conn.sendRawTransaction(bytes, { preflightCommitment: 'confirmed' });
      break;
    } catch (err) {
      if (!isTransient(err) || i >= tries) throw err;
      await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
  const failed = await confirmed(conn, signature, latest);
  if (failed) throw new Error(`transaction ${signature} failed (${JSON.stringify(failed)})`);
  return signature;
}

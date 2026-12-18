import { checkedAgo } from '../privacy.ts';

/** A router checks every enclave again each time it reads the map. When the map cannot be read and the check it holds
 * grows older than this many reads, it is too old to seal a prompt on, and the enclave fails until a read works again. */
export const STALE_AFTER_READS = 5;

export function staleAfterMs(refreshSecs: number): number {
  return STALE_AFTER_READS * refreshSecs * 1000;
}

export function staleReason(ageMs: number, now = Date.now()): string {
  return `its last check was ${checkedAgo(new Date(now - ageMs).toISOString(), now)} ago and the map could not be read since`;
}

type Checked = { tee: { verified: boolean; reason: string } | null; teeAt?: number };

/** Turns each enclave that passed a check older than the limit into one that fails, saying why, and returns how many
 * it turned. The next read of the map that works checks them again from scratch. */
export function expireChecks(entries: Iterable<Checked>, now: number, limitMs: number): number {
  let n = 0;
  for (const e of entries) {
    if (!e.tee?.verified || e.teeAt === undefined || now - e.teeAt <= limitMs) continue;
    e.tee = { ...e.tee, verified: false, reason: staleReason(now - e.teeAt, now) };
    n++;
  }
  return n;
}

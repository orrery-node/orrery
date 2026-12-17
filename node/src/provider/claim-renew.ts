// The enclave claim a node in an enclave posts on chain (orrery provider attest) holds for a week; routers seal :private
// requests to the node only while it holds. Once an hour the running node reads its own listing: inside the last day of
// the claim it posts a new one itself when provider.json says "renew": true under tee, and otherwise says once in its
// log when the claim runs out and how to post a new one.
import { utcMinute } from '../manifest.ts';

const at = (ms: number) => utcMinute(new Date(ms).toISOString());

/** How long before its claim runs out a node renews it, or says that it is about to run out. */
export const RENEW_WITHIN_MS = 86_400_000;
/** How often a node in an enclave reads its own listing for the claim's end. */
export const CLAIM_READ_EVERY_MS = 3_600_000;

export type ClaimStep = { act: 'renew' | 'warn' | 'none'; line: string | null };

/** What a node does about its claim at `now`: `end` is when the claim on chain runs out (null when it has none) and
 * `warnedFor` the end it last said something about, so a node that does not renew says it once per claim. */
export function claimStep(o: { renew: boolean; end: number | null; now: number; warnedFor: number | null }): ClaimStep {
  if (o.end === null || o.end - o.now > RENEW_WITHIN_MS) return { act: 'none', line: null };
  if (o.renew) return { act: 'renew', line: null };
  if (o.warnedFor === o.end) return { act: 'none', line: null };
  const how = 'post a new one with orrery provider attest, or set "renew": true under tee in provider.json and the node posts it itself';
  return {
    act: 'warn',
    line: o.now >= o.end
      ? `enclave claim on chain ran out at ${at(o.end)}: routers seal nothing to this node until it posts a new one; ${how}`
      : `enclave claim on chain runs out at ${at(o.end)}: from then routers seal no :private request to this node; ${how}`,
  };
}

export const renewedLine = (o: { was: number; until: number; tx: string }) =>
  `enclave claim on chain renewed: it holds until ${at(o.until)} (it was to run out at ${at(o.was)})  tx ${o.tx.slice(0, 12)}\u2026`;

export const renewFailedLine = (o: { was: number; now: number; error: string }) =>
  `could not renew the enclave claim on chain: ${o.error}; ${o.now >= o.was ? `it ran out at ${at(o.was)}, so routers seal nothing to this node` : `routers stop sealing :private requests to this node at ${at(o.was)}`}. The node tries again in an hour`;

// A request sealed to an enclave key this node does not hold: the router that sent it read an older hardware report
// (the node came up with a new enclave.key), or the sealed box was damaged on the way. The node refuses it with 409
// enclave_key before anything is owed, says so in its log and counts it, instead of failing on a decryption error that
// told neither side what happened. Routers read the report again each time they read their map.
// When the node's own last read of its listing found its claim on chain still naming another key, the log and the
// status say that instead: routers keep sealing to that key until a claim for this one is posted. No chain is read.
import type { ClaimState } from './claim-renew.ts';

/** The refusal a node in an enclave answers with (409, code enclave_key). */
export const ENCLAVE_KEY_REFUSAL = 'this request was sealed to an enclave key this node does not hold; read its hardware report again (/v1/attestation) and seal to the key it names';

/** The node's log line for such a request. */
export const ENCLAVE_KEY_LOG = 'refused a request sealed to an enclave key this node does not hold: the router that sent it read an older hardware report, and reads it again with its map';

/** What comes after a refusal when the node's claim on chain, as it last read it, still names another key: null otherwise. */
export function staleClaimCause(claim: ClaimState | null | undefined): string | null {
  if (claim?.stale !== 'key' || claim.until === null) return null;
  const next = claim.renew ? 'this node posts it at its next read of its listing, within the hour' : 'post it with orrery provider attest';
  return `this node's claim on chain still names the key it was sealed to, so routers keep sealing to that one until a claim for this node's key is posted; ${next}`;
}

/** The node's log line for such a request, from what it last read of its own claim. */
export function enclaveKeyLog(claim: ClaimState | null | undefined): string {
  const cause = staleClaimCause(claim);
  return cause ? `refused a request sealed to an enclave key this node does not hold: ${cause}` : ENCLAVE_KEY_LOG;
}

/** Since the node started: requests sealed to an enclave key it does not hold, and when the last one came. */
export type EnclaveKeyMisses = { count: number; last: string | null };

/** `orrery provider status` on a node in an enclave: null until such a request came. */
export function enclaveKeySentence(m: EnclaveKeyMisses | null | undefined, now: number, claim?: ClaimState | null): string | null {
  if (!m || !m.count) return null;
  const n = `${m.count.toLocaleString('en-US')} request${m.count === 1 ? '' : 's'}`;
  const secs = m.last ? Math.max(0, Math.round((now - Date.parse(m.last)) / 1000)) : null;
  const ago = secs === null ? '' : secs < 60 ? `, the last ${secs} s ago` : secs < 3600 ? `, the last ${Math.round(secs / 60)} min ago` : `, the last ${Math.round(secs / 3600)} h ago`;
  const cause = staleClaimCause(claim);
  return `${n} since start came sealed to an enclave key this node does not hold${ago}: refused before anything was owed; ${cause ?? "the routers that sent them seal to the key in this node's hardware report once they read it again"}`;
}

/** `orrery provider status` on a node in an enclave: the first 16 characters of the key it opens sealed prompts with,
 * the same 16 that orrery enclaves shows routers for it and that x-orrery-enclave-key takes, and whether the claim on
 * chain it last read names that key. Nothing more is read: the claim is the one the node reads each hour. The node
 * console inlines it, so it uses nothing from outside itself. */
export function heldKeySentence(key: string | null | undefined, claim?: ClaimState | null): string | null {
  if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key)) return null;
  const k = key.slice(0, 16);
  if (!claim) return `${k}, the key this node opens sealed prompts with; it reads its claim on chain once it has started`;
  if (claim.until === null) return `${k}, the key this node opens sealed prompts with; no claim on chain names it yet, so routers show no key for this node until orrery provider attest posts one`;
  const chain = typeof claim.chainKey === 'string' && /^[0-9a-f]{64}$/.test(claim.chainKey) ? claim.chainKey : null;
  if (!chain) return `${k}, the key this node opens sealed prompts with`;
  if (chain !== key) return `${k}, but its claim on chain names ${chain.slice(0, 16)}: routers show that one, and a request held to it is refused here until a claim for this key is posted`;
  return `${k}, the one its claim on chain names: what orrery enclaves shows routers for this node, and what x-orrery-enclave-key holds a request to`;
}

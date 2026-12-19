// A request sealed to an enclave key this node does not hold: the router that sent it read an older hardware report
// (the node came up with a new enclave.key), or the sealed box was damaged on the way. The node refuses it with 409
// enclave_key before anything is owed, says so in its log and counts it, instead of failing on a decryption error that
// told neither side what happened. Routers read the report again each time they read their map.

/** The refusal a node in an enclave answers with (409, code enclave_key). */
export const ENCLAVE_KEY_REFUSAL = 'this request was sealed to an enclave key this node does not hold; read its hardware report again (/v1/attestation) and seal to the key it names';

/** The node's log line for such a request. */
export const ENCLAVE_KEY_LOG = 'refused a request sealed to an enclave key this node does not hold: the router that sent it read an older hardware report, and reads it again with its map';

/** Since the node started: requests sealed to an enclave key it does not hold, and when the last one came. */
export type EnclaveKeyMisses = { count: number; last: string | null };

/** `orrery provider status` on a node in an enclave: null until such a request came. */
export function enclaveKeySentence(m: EnclaveKeyMisses | null | undefined, now: number): string | null {
  if (!m || !m.count) return null;
  const n = `${m.count.toLocaleString('en-US')} request${m.count === 1 ? '' : 's'}`;
  const secs = m.last ? Math.max(0, Math.round((now - Date.parse(m.last)) / 1000)) : null;
  const ago = secs === null ? '' : secs < 60 ? `, the last ${secs} s ago` : secs < 3600 ? `, the last ${Math.round(secs / 60)} min ago` : `, the last ${Math.round(secs / 3600)} h ago`;
  return `${n} since start came sealed to an enclave key this node does not hold${ago}: refused before anything was owed; the routers that sent them seal to the key in this node's hardware report once they read it again`;
}

// tee.sealedOnly in provider.json: an enclave node that answers only requests sealed to the enclave key its hardware
// report names. A prompt in the clear, or sealed only to the node key, is refused before it is served or owed, so a node
// that says it is private never answers a prompt that a platform in front of it could have read.

/** How a request reached a sealed-only node when it is to be refused, or null when it may be served. */
export function notSealedToEnclave(o: { sealedOnly?: boolean; enclave: boolean; sealed: boolean; wired: boolean }): 'plain' | 'wire' | null {
  if (!o.sealedOnly || !o.enclave) return null;
  if (o.sealed && !o.wired) return null;
  return o.wired ? 'wire' : 'plain';
}

/** The refusal a sealed-only node answers with (403, code sealed_only). */
export const SEALED_ONLY_REFUSAL = 'this node answers only requests sealed to the enclave key its hardware report names, so nothing in front of it ever holds a prompt it served; ask it with :private (or x-orrery-route: privacy) through a router that verifies its report';

/** Said when a sealed-only node starts. */
export const SEALED_ONLY_LINE = 'sealed only: this node answers only requests sealed to the enclave key its hardware report names; anything else is refused before it is served or owed';

/** The node's log line for a request it refused. */
export const sealedOnlyLog = (how: 'plain' | 'wire') => `refused a request ${how === 'wire' ? 'sealed to the node key and not the enclave' : 'in the clear'} (sealed only)`;

/** The router's log line when it sent a request again, sealed to the enclave it verified. */
export const resentSealedLine = (node: string, model: string) => `${node} answers only requests sealed to its enclave: sent the ${model} request again, sealed to the enclave this router verified`;

/** Since a node in an enclave started: its answers by how the request came, sealed to the enclave key (what a :private
 * request does), sealed to the node key only, or in the clear. In memory; a restart starts it again. */
export type EnclaveAnswers = { enclave: number; wire: number; plain: number };

/** `orrery provider status` on a node in an enclave that is not sealed only: how much of its work was private inference. */
export function enclaveAnswersSentence(c: EnclaveAnswers | null | undefined): string | null {
  if (!c) return null;
  const total = c.enclave + c.wire + c.plain;
  if (!total) return 'no answers since start yet; a :private request comes sealed to the enclave key';
  const rest = [c.wire ? `${c.wire.toLocaleString('en-US')} sealed to the node key only` : '', c.plain ? `${c.plain.toLocaleString('en-US')} in the clear` : ''].filter((x) => x).join(', ');
  return `${c.enclave.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} answer${total === 1 ? '' : 's'} since start came sealed to the enclave key, as a :private request does${rest ? `; ${rest} (with tee.sealedOnly in provider.json, only the first kind is answered)` : ''}`;
}

/** Since a node in an enclave started: its answers sealed to the enclave key, by model, most first (then by name). */
export type PrivateByModel = { model: string; answers: number }[];

export function privateByModelRows(counts: Map<string, number>): PrivateByModel {
  return [...counts].filter(([, n]) => n > 0).map(([model, answers]) => ({ model, answers })).sort((a, b) => b.answers - a.answers || (a.model < b.model ? -1 : a.model > b.model ? 1 : 0));
}

/** `orrery provider status` on a node in an enclave: what its private inference since start was for, by model. */
export function privateByModelSentence(rows: PrivateByModel | null | undefined): string | null {
  if (!rows || !rows.length) return null;
  const total = rows.reduce((t, r) => t + r.answers, 0);
  const shown = rows.length > 6 ? rows.slice(0, 5) : rows;
  const named = shown.map((r) => `${r.model} ${r.answers.toLocaleString('en-US')}`);
  const rest = rows.slice(shown.length).reduce((t, r) => t + r.answers, 0);
  const list = shown.length < rows.length ? `${named.join(', ')} and ${rows.length - shown.length} more models ${rest.toLocaleString('en-US')}` : named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
  return `${list}, of the ${total.toLocaleString('en-US')} answer${total === 1 ? '' : 's'} since start sealed to the enclave key`;
}

/** `orrery provider status` on a node in an enclave: the names that reach it sealed and held to the weight files its
 * price list states (<model>:private:root-<first 8>), as a router that verifies its enclave names them in orrery
 * enclaves, or that none of its models states a files root. Null outside an enclave. */
export function privateFilesStatusSentence(names: string[] | null | undefined): string | null {
  if (!names) return null;
  if (!names.length) return 'none: no model in this node\u2019s price list states a files root, so a :private request held to weight files (<model>:private:root-\u2026) never reaches it; orrery provider weights <folder> gives one';
  const list = names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${list} reach${names.length === 1 ? 'es' : ''} this node sealed, as a router that verifies its enclave names ${names.length === 1 ? 'it' : 'them'} in orrery enclaves`;
}

/** Since a sealed-only node started: the requests it answered sealed to its enclave key, and the ones it refused, by how
 * they came. In memory; a restart starts it again, as `answers since start` does. */
export type SealedOnlyCount = { sealed: number; plain: number; wire: number };

/** `orrery provider status` on a sealed-only node: what it answered sealed to its enclave key since it started, and what
 * it turned away. A router that verifies the enclave sends a refused request again, sealed; one that does not gets
 * nothing, so a count that keeps growing names routers that never reach this node's enclave. */
export function sealedOnlyStatusSentence(c: SealedOnlyCount | null | undefined): string | null {
  if (!c) return null;
  const answered = `${c.sealed.toLocaleString('en-US')} answer${c.sealed === 1 ? '' : 's'} sealed to the enclave key since start`;
  const refused = c.plain + c.wire;
  if (!refused) return `${answered}, nothing refused`;
  const how = [c.plain ? `${c.plain.toLocaleString('en-US')} in the clear` : '', c.wire ? `${c.wire.toLocaleString('en-US')} sealed to the node key only` : ''].filter((x) => x).join(', ');
  return `${answered}; refused ${refused.toLocaleString('en-US')} that came otherwise (${how}): a router that verifies the enclave sends such a request again, sealed, and one that does not gets nothing here`;
}

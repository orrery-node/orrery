// Where a node in an enclave sends the prompts it opens. A sealed prompt is opened inside the enclave and goes on to the
// model server, so the seal reaches only as far as that server. provider check, the node's start and provider status
// all read it from here.
import type { CheckLine } from './check.ts';

const SAME_MACHINE = /^(localhost|.+\.localhost|127(\.\d{1,3}){3}|::1|0\.0\.0\.0|host\.docker\.internal)$/;
const PRIVATE_NET = /^(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|169\.254(\.\d{1,3}){2}|f[cd][0-9a-f]{2}:.*|fe80:.*|[^.:]+|.+\.(internal|local|lan|home\.arpa))$/;

/** Where the model server of a node in an enclave answers: on this machine (true), on a private network (null: sealed
 * only if it runs in this same confidential VM) or elsewhere (false: that machine reads every prompt sealed to the
 * node). Null for a node that claims no enclave or whose upstream.baseUrl is not a URL. */
export type SealedPath = { ok: boolean | null; host: string };

export function sealedPathOf(cfg: { tee?: { mode: string } | null; upstream: { baseUrl: string } }): SealedPath | null {
  if (!cfg.tee) return null;
  let host: string;
  try {
    host = new URL(cfg.upstream.baseUrl).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return null;
  }
  return { ok: SAME_MACHINE.test(host) ? true : PRIVATE_NET.test(host) ? null : false, host };
}

/** The line provider check shows for it. */
export function upstreamPlaceLine(cfg: { tee?: { mode: string } | null; upstream: { baseUrl: string } }): CheckLine | null {
  const p = sealedPathOf(cfg);
  if (!p) return null;
  const { host } = p;
  if (p.ok === true) return { ok: true, what: 'sealed prompts', detail: `opened inside the enclave and answered by the model server on this machine (${host}), so no prompt sealed to you leaves what routers checked` };
  if (p.ok === null) return { ok: null, what: 'sealed prompts', detail: `opened inside the enclave, then sent to the model server at ${host} on a private network: they stay sealed only if it runs in this same confidential VM, like a container beside the node. If ${host} is another machine, it reads every prompt sealed to you` };
  return { ok: false, what: 'sealed prompts', detail: `opened inside the enclave, then sent to the model server at ${host}, off this machine, where routers checked nothing: it reads every prompt sealed to you. Run the model server in this confidential VM and point upstream.baseUrl at it, like http://127.0.0.1:8000/v1 for vLLM` };
}

/** What the node says once when it starts in an enclave, so the operator reads where sealed prompts go without running
 * provider check. */
export function sealedPathStartLine(p: SealedPath | null | undefined): string | null {
  if (!p) return null;
  if (p.ok === true) return `sealed prompts: opened in the enclave and answered by the model server on this machine (${p.host}), so none leaves what routers checked`;
  if (p.ok === null) return `sealed prompts: opened in the enclave, then sent to ${p.host} on a private network; they stay sealed only if that model server runs in this same confidential VM`;
  return `sealed prompts: opened in the enclave, then sent to ${p.host}, off this machine, where routers checked nothing, so that machine reads every prompt sealed to you (orrery provider check says what to set)`;
}

/** The same, as the sentence provider status shows after "sealed prompts". */
export function sealedPathStatusSentence(p: SealedPath | null | undefined): string | null {
  if (!p) return null;
  if (p.ok === true) return `stay on this machine: the model server at ${p.host} answers them inside what routers checked`;
  if (p.ok === null) return `go to ${p.host} on a private network: sealed only if that model server runs in this confidential VM`;
  return `go to ${p.host}, off this machine: it reads every prompt sealed to you`;
}

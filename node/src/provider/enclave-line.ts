import { routerVerdict } from '../tee/full-check.ts';
import type { Check } from '../tee/snp.ts';

type Line = { ok: boolean | null; what: string; detail: string };

/** The provider check's enclave line, from the verdict a router reaches: the node's own report checked with the chip
 * maker's revocation list and, on Intel, Intel's TCB list, fetched as a router fetches them. A node Intel lists as out of
 * date is refused by routers, so the check says so instead of passing it. A check those lists could not feed passes for
 * routers by default and is named, since a router started with --full-check refuses the node until it can run. */
export function enclaveLine(v: { ok: boolean; reason: string; checks?: Check[] }, o: { claimed: boolean; live: boolean }): Line {
  const r = routerVerdict(v, false);
  if (!r.verified) return { ok: false, what: 'enclave', detail: `a router would refuse it: ${r.reason}` };
  if (!o.claimed) return { ok: false, what: 'enclave', detail: `${r.reason}, but the claim is not on chain: orrery provider attest --config …` };
  if (!o.live) return { ok: true, what: 'enclave', detail: `${r.reason}; the claim on chain has run out (enclave claim, below)` };
  if (!r.unchecked.length) return { ok: true, what: 'enclave', detail: `${r.reason}; routers can send you :private requests` };
  const those = r.unchecked.length > 1 ? 'those checks' : 'that check';
  return { ok: null, what: 'enclave', detail: `${r.reason}; routers can send you :private requests, but one started with --full-check sends nothing until ${those} can run` };
}

import { ENCLAVE_KEY_MOVED, keyMovedAgainLine, keyMovedStillLine } from './enclave-moved.ts';

// What a router says about private inference when it starts. It verifies every node that claims an enclave on chain
// before it opens its port (the same refresh that reads the listings), so it can say at once how many enclaves passed
// its checks on this machine, which models it can seal to them, and why each of the others was refused: the first
// thing someone who starts it for :private wants to know, without sending a request to find out.

/** A listed node as the router sees it after its first refresh: null tee when it claims no enclave. */
export type EnclaveAtStart = { address?: string; name: string; models: string[]; tee: { verified: boolean; reason?: string } | null };

const SHOWN_REFUSED = 5;
const SHOWN_MODELS = 6;
const nodes = (n: number) => `${n} enclave node${n === 1 ? '' : 's'}`;

/** The lines a router prints about private inference when it starts. */
export function privateStartLines(entries: EnclaveAtStart[]): string[] {
  const claiming = entries.filter((e) => e.tee);
  if (!claiming.length) return ['private inference: no node on chain claims an enclave yet, so :private requests are refused until one does'];
  const verified = claiming.filter((e) => e.tee!.verified);
  const refused = claiming.filter((e) => !e.tee!.verified).sort((a, b) => a.name.localeCompare(b.name));
  const lines: string[] = [];
  if (verified.length) {
    const models = [...new Set(verified.flatMap((e) => e.models))].sort();
    const shown = models.slice(0, SHOWN_MODELS).join(', ') + (models.length > SHOWN_MODELS ? ` and ${models.length - SHOWN_MODELS} more` : '');
    lines.push(`private inference: ${verified.length} of ${nodes(claiming.length)} verified on this machine (${verified.map((e) => e.name).sort().join(', ')}), sealing ${models.length} model${models.length === 1 ? '' : 's'}${models.length ? `: ${shown}` : ''}`);
  } else {
    lines.push(`private inference: none of the ${nodes(claiming.length)} on chain passed this router's checks, so :private requests are refused until one does`);
  }
  for (const e of refused.slice(0, SHOWN_REFUSED)) lines.push(`  refused ${e.name}: ${e.tee!.reason ?? 'not verified'}`);
  if (refused.length > SHOWN_REFUSED) lines.push(`  and ${refused.length - SHOWN_REFUSED} more refused; orrery enclaves lists them all`);
  return lines;
}

/** What changed in private inference between two refreshes of the map, as the router says it while it runs: each node
 * that started or stopped passing this router's checks, then where that leaves :private. A claim on chain that ran out
 * is said by the router the second it happens, so that node is not said again here; where it leaves :private is. A node
 * that answered 409 enclave_key since (moved) was said then too: the first read that checks it again says how it came
 * out, passing again or still not, and until that read nothing more is said about it. */
export function privateChangeLines(before: EnclaveAtStart[], after: EnclaveAtStart[], moved: ReadonlySet<string> = new Set()): string[] {
  const key = (e: EnclaveAtStart) => e.address ?? e.name;
  const was = new Map(before.filter((e) => e.tee?.verified).map((e) => [key(e), e]));
  const now = new Map(after.filter((e) => e.tee?.verified).map((e) => [key(e), e]));
  const joined = [...now].filter(([k]) => !was.has(k) && !moved.has(k)).map(([, e]) => e).sort((a, b) => a.name.localeCompare(b.name));
  const left = [...was].filter(([k]) => !now.has(k) && !moved.has(k)).map(([k, e]) => ({ e, there: after.find((x) => key(x) === k) })).sort((a, b) => a.e.name.localeCompare(b.e.name));
  const settled = [...moved]
    .map((k) => ({ k, there: after.find((x) => key(x) === k), named: before.find((x) => key(x) === k)?.name }))
    .filter(({ there }) => there?.tee?.reason !== ENCLAVE_KEY_MOVED)
    .map(({ k, there, named }) => ({ name: there?.name ?? named ?? k, there, again: now.has(k) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!joined.length && !left.length && !settled.length) return [];
  const lines: string[] = [];
  for (const s of settled) {
    if (s.again) lines.push(keyMovedAgainLine(s.name, s.there!.models.length));
    else lines.push(keyMovedStillLine(s.name, !s.there ? 'it is no longer listed on chain' : !s.there.tee ? 'it no longer claims an enclave' : s.there.tee.reason ?? 'not verified'));
  }
  for (const e of joined) lines.push(`private inference: ${e.name} passed this router's checks, so :private requests for its ${e.models.length} model${e.models.length === 1 ? '' : 's'} can be sealed to it`);
  for (const { e, there } of left) {
    const why = !there ? 'it is no longer listed on chain' : !there.tee ? 'it no longer claims an enclave' : there.tee.reason ?? 'not verified';
    if (why === 'attestation expired') continue;
    lines.push(`private inference: ${e.name} no longer passes this router's checks (${why}), so nothing more is sealed to it`);
  }
  if (!now.size) {
    lines.push("private inference: no enclave passes this router's checks now, so :private requests are refused until one does");
  } else {
    const models = [...new Set([...now.values()].flatMap((e) => e.models))].sort();
    const shown = models.slice(0, SHOWN_MODELS).join(', ') + (models.length > SHOWN_MODELS ? ` and ${models.length - SHOWN_MODELS} more` : '');
    lines.push(`private inference: now ${nodes(now.size)} verified (${[...now.values()].map((e) => e.name).sort().join(', ')}), sealing ${models.length} model${models.length === 1 ? '' : 's'}: ${shown}`);
  }
  return lines;
}

/** The nodes in moved that the read just made checked again: the router forgets them once their line is said. */
export const settledKeyMoves = (moved: ReadonlySet<string>, after: EnclaveAtStart[]): string[] =>
  [...moved].filter((k) => after.find((x) => (x.address ?? x.name) === k)?.tee?.reason !== ENCLAVE_KEY_MOVED);

// What a router says about private inference when it starts. It verifies every node that claims an enclave on chain
// before it opens its port (the same refresh that reads the listings), so it can say at once how many enclaves passed
// its checks on this machine, which models it can seal to them, and why each of the others was refused: the first
// thing someone who starts it for :private wants to know, without sending a request to find out.

/** A listed node as the router sees it after its first refresh: null tee when it claims no enclave. */
export type EnclaveAtStart = { name: string; models: string[]; tee: { verified: boolean; reason?: string } | null };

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

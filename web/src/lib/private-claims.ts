// What the private inference page shows of the enclave claims on mainnet: each node that claims one, with the models it
// lists, and the models that only nodes outside an enclave list. No reads of its own: it takes the registry entries the
// page already holds, so the page and the tests read them the same way.
export const TEE_KIND_NAMES = ['none', 'Intel TDX', 'AMD SEV-SNP', 'Intel TDX + NVIDIA CC'];

/** One node claiming an enclave. models is null when its price list could not be read. */
export type PrivateNode = { name: string; address: string; kind: string; image: string; models: string[] | null };

export type ClaimEntry = {
  address: string;
  account: { teeKind: number; teeMeasurement: Uint8Array; active: boolean };
  manifest: { name: string; models?: { id: string }[] } | null;
};

const listed = (e: ClaimEntry): string[] | null => (e.manifest?.models ? [...new Set(e.manifest.models.map((m) => m.id))].sort() : null);

/** The active nodes, the ones claiming an enclave with their models, and the models no node claiming one lists. */
export function privateClaims(entries: Iterable<ClaimEntry>): { nodes: number; claims: PrivateNode[]; outside: string[] } {
  const all = [...entries].filter((e) => e.account.active);
  const claiming = all.filter((e) => e.account.teeKind > 0);
  const inside = new Set(claiming.flatMap((e) => listed(e) ?? []));
  const outside = [...new Set(all.filter((e) => e.account.teeKind === 0).flatMap((e) => listed(e) ?? []))].filter((m) => !inside.has(m)).sort();
  const claims = claiming.map((e) => ({
    name: e.manifest?.name ?? e.address.slice(0, 8),
    address: e.address,
    kind: TEE_KIND_NAMES[e.account.teeKind] ?? 'enclave',
    image: Buffer.from(e.account.teeMeasurement).toString('hex'),
    models: listed(e),
  }));
  return { nodes: all.length, claims, outside };
}

/** A short list for a table cell or a line: the first few names, then how many more. */
export function modelsShort(models: string[], shown = 4): string {
  if (!models.length) return 'none listed';
  return models.slice(0, shown).join(', ') + (models.length > shown ? ` and ${models.length - shown} more` : '');
}

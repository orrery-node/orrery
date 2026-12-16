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

/** What a node's own page says about private inference, from its account on chain and the models it lists: the enclave
 * it claims, the image it booted and until when the claim holds, and the models a :private request can come to it for.
 * A router sends no sealed request to a node whose claim has expired, and none at all to a node that claims no enclave. */
export function enclaveNote(n: { teeKind: number; image: string; expiresAt: number; models: string[] }, nowSecs = Math.floor(Date.now() / 1000)): string {
  if (n.teeKind <= 0) return 'This node claims no enclave, so a :private request never comes here.';
  const kind = TEE_KIND_NAMES[n.teeKind];
  const what = kind ? `an ${kind} enclave` : 'an enclave';
  const image = n.image.length > 16 ? `${n.image.slice(0, 8)}…${n.image.slice(-4)}` : n.image;
  const day = new Date(n.expiresAt * 1000).toISOString().slice(0, 10);
  if (nowSecs >= n.expiresAt) return `This node claimed ${what} (image ${image}), but the claim on chain expired on ${day}, so routers send it no :private request until it posts a new one.`;
  const asked = n.models.length ? `for ${modelsShort([...new Set(n.models)].sort(), 6)} ` : '';
  return `This node claims ${what} that booted image ${image}, on chain until ${day}. A :private request ${asked}can come here sealed to the enclave's key, once a router has checked the node's hardware report on its own computer.`;
}

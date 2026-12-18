// What the private inference page shows of the enclave claims on mainnet: each node that claims one, with the models it
// lists, and the models that only nodes outside an enclave list. No reads of its own: it takes the registry entries the
// page already holds, so the page and the tests read them the same way.
export const TEE_KIND_NAMES = ['none', 'Intel TDX', 'AMD SEV-SNP', 'Intel TDX + NVIDIA CC'];

/** One node claiming an enclave. models is null when its price list could not be read. until is when the claim on
 * chain runs out, in seconds (null when the account does not say); routers send nothing sealed to it from then on. */
export type PrivateNode = { name: string; address: string; kind: string; image: string; models: string[] | null; until: number | null; expired: boolean };

export type ClaimEntry = {
  address: string;
  account: { teeKind: number; teeMeasurement: Uint8Array; active: boolean; teeExpiresAt?: bigint | number };
  manifest: { name: string; models?: { id: string }[] } | null;
};

const listed = (e: ClaimEntry): string[] | null => (e.manifest?.models ? [...new Set(e.manifest.models.map((m) => m.id))].sort() : null);

const untilOf = (e: ClaimEntry): number | null => (e.account.teeExpiresAt === undefined ? null : Number(e.account.teeExpiresAt));
const live = (e: ClaimEntry, nowSecs: number) => { const u = untilOf(e); return e.account.teeKind > 0 && (u === null || nowSecs < u); };

/** The active nodes, the ones claiming an enclave with their models and until when each claim holds, and the models no
 * node with a live claim lists: a claim that has run out on chain gets no sealed request, so its models count as outside. */
export function privateClaims(entries: Iterable<ClaimEntry>, nowSecs = Math.floor(Date.now() / 1000)): { nodes: number; claims: PrivateNode[]; outside: string[] } {
  const all = [...entries].filter((e) => e.account.active);
  const claiming = all.filter((e) => e.account.teeKind > 0);
  const inside = new Set(all.filter((e) => live(e, nowSecs)).flatMap((e) => listed(e) ?? []));
  const outside = [...new Set(all.filter((e) => !live(e, nowSecs)).flatMap((e) => listed(e) ?? []))].filter((m) => !inside.has(m)).sort();
  const claims = claiming.map((e) => ({
    name: e.manifest?.name ?? e.address.slice(0, 8),
    address: e.address,
    kind: TEE_KIND_NAMES[e.account.teeKind] ?? 'enclave',
    image: Buffer.from(e.account.teeMeasurement).toString('hex'),
    models: listed(e),
    until: untilOf(e),
    expired: !live(e, nowSecs),
  }));
  return { nodes: all.length, claims, outside };
}

/** What privateClaims would give at nowSecs, from a state it gave earlier: the page keeps an hour's copy of what it read
 * from the chain, and a claim that runs out inside that hour reads as run out from that second, its models moving to
 * the ones a :private request has no node for unless a claim still live lists them too. Nothing is read again. */
export function claimsAt<T extends { claims: PrivateNode[]; outside: string[] }>(s: T, nowSecs = Math.floor(Date.now() / 1000)): T {
  const claims = s.claims.map((c) => ({ ...c, expired: c.expired || (c.until !== null && nowSecs >= c.until) }));
  const inside = new Set(claims.filter((c) => !c.expired).flatMap((c) => c.models ?? []));
  const outside = [...new Set([...s.outside, ...claims.filter((c) => c.expired).flatMap((c) => c.models ?? [])])].filter((m) => !inside.has(m)).sort();
  return { ...s, claims, outside };
}

/** One enclave image the nodes claiming an enclave say they booted: the nodes that boot it, and how many of their
 * claims still hold. */
export type EnclaveImage = { image: string; kind: string; nodes: string[]; live: number };

/** The images on the page's claims, most live claims first, then most nodes: an image only one node runs stands out
 * next to the one many run, and a router can be held to them with orrery router --enclave-images. */
export function enclaveImages(claims: Pick<PrivateNode, 'image' | 'kind' | 'name' | 'expired'>[]): EnclaveImage[] {
  const by = new Map<string, EnclaveImage>();
  for (const c of claims) {
    const g = by.get(c.image) ?? { image: c.image, kind: c.kind, nodes: [], live: 0 };
    g.nodes.push(c.name);
    if (!c.expired) g.live++;
    by.set(c.image, g);
  }
  return [...by.values()].map((g) => ({ ...g, nodes: [...g.nodes].sort() })).sort((a, b) => b.live - a.live || b.nodes.length - a.nodes.length || a.image.localeCompare(b.image));
}

/** One model a :private request can go to now: the nodes with a live enclave claim that list it, and their hardware. */
export type PrivateModel = { model: string; nodes: string[]; kinds: string[] };

/** The models a :private request has a node for, from the page's claims. Only claims that still hold count, since a
 * router seals nothing to a node whose claim has run out; a node whose price list was not read adds nothing. Most nodes
 * first, then by name. */
export function privateModels(claims: Pick<PrivateNode, 'name' | 'kind' | 'models' | 'expired'>[]): PrivateModel[] {
  const by = new Map<string, { nodes: Set<string>; kinds: Set<string> }>();
  for (const c of claims) {
    if (c.expired || !c.models) continue;
    for (const m of c.models) {
      const g = by.get(m) ?? { nodes: new Set<string>(), kinds: new Set<string>() };
      g.nodes.add(c.name);
      g.kinds.add(c.kind);
      by.set(m, g);
    }
  }
  return [...by]
    .map(([model, g]) => ({ model, nodes: [...g.nodes].sort(), kinds: [...g.kinds].sort() }))
    .sort((a, b) => b.nodes.length - a.nodes.length || a.model.localeCompare(b.model));
}

/** The command that holds a router to the images with a live claim; null when no claim holds. */
export function imagesCommand(images: Pick<EnclaveImage, 'image' | 'live'>[]): string | null {
  const live = images.filter((i) => i.live > 0).map((i) => i.image);
  return live.length ? `orrery router --enclave-images ${live.join(',')}` : null;
}

/** The table cell for a claim's time on chain: the day it holds until, or the day it ran out. */
export function claimUntil(c: Pick<PrivateNode, 'until' | 'expired'>): string {
  if (c.until === null) return 'not stated';
  const day = new Date(c.until * 1000).toISOString().slice(0, 10);
  return c.expired ? `expired ${day}, so routers send it nothing sealed` : `until ${day}`;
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

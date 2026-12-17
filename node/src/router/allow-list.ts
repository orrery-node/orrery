// orrery router --enclave-images: the images a router seals :private prompts to. Each one is compared, character for
// character, with the image a node's listing states on chain, so a list with a typo, a 0x prefix or capitals used to
// match nothing, and the router refused every :private request with "image not on your allow list" and nothing more.
// The list is read once, here, and checked against the listings the router has already read when it starts.

const IMAGE = /^[0-9a-f]{96}$/;

const shortImage = (h: string) => `${h.slice(0, 8)}\u2026${h.slice(-4)}`;

/** The images on a --enclave-images list, as lowercase hex without 0x, each once; an entry that is not one throws. */
export function parseEnclaveImages(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    const hex = part.replace(/^0x/i, '').toLowerCase();
    if (!IMAGE.test(hex) || /^0+$/.test(hex)) {
      const shown = part.length > 24 ? `${part.slice(0, 24)}\u2026` : part;
      throw new Error(`--enclave-images: "${shown}" is not an enclave image. Each is 96 hex characters, as orrery enclaves and the private inference page show them, separated by commas`);
    }
    if (!out.includes(hex)) out.push(hex);
  }
  return out;
}

/** A listed node, by name, with the enclave image its listing claims (null when it claims none). */
export type ClaimedImage = { name: string; image: string | null };

/** What a router started with --enclave-images says about its list: which nodes on chain claim each image, which
 * images no node claims, and when none does, that every :private request is refused until one does. */
export function allowListLines(images: string[], nodes: ClaimedImage[]): string[] {
  if (!images.length) return [];
  const by = images.map((image) => ({ image, names: nodes.filter((n) => n.image === image).map((n) => n.name).sort() }));
  const claimed = by.filter((b) => b.names.length);
  const lines: string[] = [];
  if (claimed.length) {
    const names = [...new Set(claimed.flatMap((b) => b.names))];
    lines.push(`enclave images: ${claimed.length} of ${images.length} on your list claimed on chain, by ${names.length} node${names.length === 1 ? '' : 's'} (${names.join(', ')}); :private requests are sealed only to those`);
  } else {
    lines.push(`enclave images: no node on chain claims an image on your list, so every :private request is refused until one does`);
  }
  for (const b of by) if (!b.names.length) lines.push(`  ${shortImage(b.image)}: no node on chain claims it. A typo, or an image no node boots any more`);
  return lines;
}

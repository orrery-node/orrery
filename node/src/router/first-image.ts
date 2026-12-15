// orrery router --trust-first-image: a router remembers the enclave image each node first showed it, in
// router/first-images.json. A hardware report proves that an image runs inside a real enclave; it does not prove that it
// is the image this router trusted the day before. A node that later lists another image gets no sealed request from
// this router until its owner accepts the new one with `orrery enclaves --accept <address>`.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** The image a node's listing stated when its report first passed this router's check, and when. */
export type HeldImage = { image: string; at: number };

const isHeld = (v: unknown): v is HeldImage => {
  const h = v as HeldImage | null;
  return !!h && typeof h === 'object' && typeof h.image === 'string' && /^[0-9a-f]+$/.test(h.image) && Number.isSafeInteger(h.at) && h.at >= 0;
};

/** The images a router holds, by node address; empty from a missing or unreadable file. */
export function loadFirstImages(path: string): Map<string, HeldImage> {
  try {
    if (!existsSync(path)) return new Map();
    const j = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    return new Map(Object.entries(j).filter((e): e is [string, HeldImage] => isHeld(e[1])).map(([k, h]) => [k, { image: h.image, at: h.at }]));
  } catch {
    return new Map();
  }
}

function save(path: string, m: Map<string, HeldImage>): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(Object.fromEntries(m), null, 1));
  renameSync(`${path}.tmp`, path);
}

/** Holds a node to this image, unless it is held to one already: the first image a router saw pass stays. Read from
 * the file again just before writing, so an accept made meanwhile is not written over. */
export function holdFirstImage(path: string, address: string, image: string, now = Date.now()): void {
  const m = loadFirstImages(path);
  if (m.has(address)) return;
  m.set(address, { image, at: now });
  save(path, m);
}

/** Forgets the image a node is held to, so the router holds whatever image it shows at the next refresh. The image
 * that was held, or null when there was none. */
export function acceptImage(path: string, address: string): HeldImage | null {
  const m = loadFirstImages(path);
  const held = m.get(address);
  if (!held) return null;
  m.delete(address);
  save(path, m);
  return held;
}

const short = (h: string) => (h.length > 16 ? `${h.slice(0, 8)}…${h.slice(-4)}` : h);

/** Why a node held to another image gets no sealed request: both images and the command that trusts the new one. */
export const imageChangedReason = (held: string, shown: string, address: string) =>
  `image changed since this router first saw it (${short(held)}, now ${short(shown)}); orrery enclaves --accept ${address} trusts the new one`;

/** Said when a router started with --trust-first-image starts. */
export const TRUST_FIRST_LINE = 'trusting first images: each enclave is held to the image it first showed this router, and a node that lists another gets no sealed request until you run orrery enclaves --accept <address>';

/** What orrery enclaves --accept says when it forgot a held image. */
export const acceptedLine = (address: string, held: HeldImage) => `${address}: forgot the image this router first saw there (${short(held.image)}); at its next refresh the router holds the image the node shows then`;

/** What orrery enclaves --accept says when the router holds no image for that node. */
export const noneHeldLine = (address: string) => `this router holds no image for ${address}, so there is nothing to accept`;

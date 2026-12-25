// What the image in a node's own enclave was built from, when the node says so.
//
// The chip's report proves which image booted. It cannot say what that image does with a prompt, and the person who made
// the image is the person selling the answers. So a node can state the public repository its image was built from, and
// pass on GitHub's record of that build (sigstore.ts checks it): GitHub's own runner, a tagged release, the public log.
// Two things have to agree, and neither is the node's word: the record is of that repository, and the image it names is
// the one the chip reported. What the source does is then there for anybody to read.
import { verifyBuild } from './sigstore.ts';

/** The kind of statement a build signs about an enclave image: { "images": ["<96 hex>", ...] }, each the image a node
 * claims on chain. One release can hold several: an Intel VM's settings are measured, so each size of VM has its own. */
export const IMAGE_PREDICATE = 'https://github.com/orrery-node/orrery/enclave-image/v1';

export type ImageSource = { repo: string; tag: string; commit: string; at: string };
type Roots = { fulcio: string[]; rekor: string };

const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
export const repoName = (v: unknown): string | null => (typeof v === 'string' && REPO.test(v) ? v : null);

/** Checks what a node says its image was built from. No source and no problem when it says nothing. */
export function checkSource(stated: { source?: unknown; build?: unknown }, image: Uint8Array, roots?: Roots): { source: ImageSource | null; problem: string | null } {
  if (stated.source === undefined && stated.build === undefined) return { source: null, problem: null };
  const no = (problem: string) => ({ source: null, problem });
  const repo = repoName(stated.source);
  if (!repo) return no('the node passes on a build record and names no repository for it');
  if (stated.build === undefined) return no(`the node says its image was built from ${repo} and passes on no build record`);
  try {
    const b = verifyBuild(stated.build, { repo, ...(roots ? { roots } : {}) });
    if (b.statement.predicateType !== IMAGE_PREDICATE) return no(`the build record from ${repo} is not one of an enclave image`);
    const images = b.statement.predicate.images, hex = Buffer.from(image).toString('hex');
    if (!Array.isArray(images) || !images.includes(hex)) return no(`the enclave booted another image than ${repo} built`);
    if (!/^[\x21-\x7e]{1,100}$/.test(b.tag) || !/^[0-9a-f]{40}$/.test(b.commit)) return no(`the build record from ${repo} names a release that cannot be read`);
    return { source: { repo, tag: b.tag, commit: b.commit, at: b.at.toISOString() }, problem: null };
  } catch (e) {
    return no((e as Error).message);
  }
}

export const sourceName = (s: Pick<ImageSource, 'repo' | 'tag'>) => `${s.repo}@${s.tag}`;

/** Why a router seals nothing to real hardware when nobody says what runs on it, and the ways to have it seal anyway. */
export const UNKNOWN_IMAGE = 'the hardware is real, and nobody says what its image was built from; name the image with --enclave-images or take any with --any-enclave-image';

export type SourcePolicy = { sources?: string[]; anyImage?: boolean; measurements?: string[]; trustFirst?: boolean };

/** Whether an image whose hardware passed is one to seal to: from a source on the list when there is a list, and
 * otherwise from any public source, or an image the router's owner chose to take without one. Null when it is. */
export function sourceRefusal(source: ImageSource | null, o: SourcePolicy): string | null {
  if (o.sources?.length) {
    if (!source) return 'nobody says what its image was built from, and this router seals only to images from the sources on its list';
    return o.sources.includes(source.repo.toLowerCase()) ? null : `its image was built from ${source.repo}, which is not on this router's list of sources`;
  }
  return source || o.anyImage || o.measurements?.length || o.trustFirst ? null : UNKNOWN_IMAGE;
}

/** orrery router --enclave-sources owner/name,...: the repositories, lowercased, each once; one that is not one throws. */
export function parseSources(v: string): string[] {
  const out = new Set<string>();
  for (const s of v.split(',').map((x) => x.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '')).filter(Boolean)) {
    if (!repoName(s)) throw new Error(`--enclave-sources: "${s.slice(0, 60)}" is not a GitHub repository. Each is <owner>/<name>, separated by commas`);
    out.add(s.toLowerCase());
  }
  return [...out];
}

export const sourcesLine = (sources: string[]) => `seals :private prompts only to enclaves whose image GitHub built from ${sources.join(', ')}`;

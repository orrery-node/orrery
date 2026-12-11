import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { weightsProblem } from './manifest.ts';

/** One file a model is served from: its path under the folder given (with /), its size in bytes and its sha256. */
export type WeightsFile = { path: string; size: number; sha256: string };

const sha = (...parts: Buffer[]) => createHash('sha256').update(Buffer.concat(parts)).digest();
const byPath = (a: { path: string }, b: { path: string }) => Buffer.compare(Buffer.from(a.path, 'utf8'), Buffer.from(b.path, 'utf8'));

function fileSha256(full: string): Promise<string> {
  return new Promise((done, fail) => {
    const h = createHash('sha256');
    createReadStream(full).on('data', (c) => h.update(c)).on('error', fail).on('end', () => done(h.digest('hex')));
  });
}

/** The files under a folder (or the one file given) that a model is served from, sorted by path: every regular file,
 * symlinks followed as a Hugging Face cache keeps them, each folder once, anything whose name starts with a dot left out. */
export async function weightsFiles(at: string): Promise<WeightsFile[]> {
  const found: { full: string; path: string }[] = [];
  if (statSync(at).isFile()) found.push({ full: at, path: basename(at) });
  else {
    const seen = new Set<string>();
    const walk = (dir: string) => {
      const real = realpathSync(dir);
      if (seen.has(real)) return;
      seen.add(real);
      for (const name of readdirSync(dir)) {
        if (name.startsWith('.')) continue;
        const full = join(dir, name);
        const s = statSync(full);
        if (s.isDirectory()) walk(full);
        else if (s.isFile()) found.push({ full, path: relative(at, full).split(sep).join('/') });
      }
    };
    walk(at);
  }
  if (!found.length) throw new Error(`no files under ${at}`);
  found.sort(byPath);
  const files: WeightsFile[] = [];
  for (const f of found) files.push({ path: f.path, size: statSync(f.full).size, sha256: await fileSha256(f.full) });
  return files;
}

/** One file as a leaf: sha256(0x00, sha256 of its path, its size as 8 bytes big-endian, its sha256). */
export function weightsLeaf(f: WeightsFile): Buffer {
  const size = Buffer.alloc(8);
  size.writeBigUInt64BE(BigInt(f.size));
  return sha(Buffer.from([0]), sha(Buffer.from(f.path, 'utf8')), size, Buffer.from(f.sha256, 'hex'));
}

/** The root of a model's weight files: leaves sorted by path, each pair hashed as sha256(0x01, left, right) and an odd
 * one carried up, until one is left. The same files give the same root wherever they are hashed. */
export function weightsRoot(files: WeightsFile[]): string {
  if (!files.length) throw new Error('no files to hash');
  const sorted = [...files].sort(byPath);
  const twice = sorted.find((f, i) => i > 0 && f.path === sorted[i - 1].path);
  if (twice) throw new Error(`${twice.path} is listed twice`);
  let level = sorted.map(weightsLeaf);
  while (level.length > 1) {
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? sha(Buffer.from([1]), level[i], level[i + 1]) : level[i]);
    level = next;
  }
  return level[0].toString('hex');
}

/** A weights statement read from a Hugging Face snapshot, ready for a model's "weights" in provider.json, and the base
 * model its card names when that base is the same maker's (a note for the operator, not part of the statement). */
export type SnapshotWeights = { weights: { source: string; revision: string; license?: string; derivedFrom?: string; root: string }; sameMakerBase?: string };

const HF_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const HF_REPO = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)?$/;
const unquote = (v: string) => v.trim().replace(/^(['"])(.*)\1$/, '$2').trim();

/** The front matter of a model card: each top-level "key: value", and the items of a list under a key. */
export function cardFields(text: string): Record<string, string[]> {
  const found = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const out: Record<string, string[]> = {};
  if (!found) return out;
  let key: string | null = null;
  for (const line of found[1].split(/\r?\n/)) {
    const top = /^([A-Za-z_][\w-]*):(.*)$/.exec(line);
    if (top) {
      key = top[1];
      const v = top[2].trim();
      out[key] = v.startsWith('[') && v.endsWith(']') ? v.slice(1, -1).split(',').map(unquote).filter(Boolean) : v ? [unquote(v)] : [];
      continue;
    }
    const item = /^\s*-\s+(.+)$/.exec(line);
    if (item && key) out[key].push(unquote(item[1]));
    else if (line.trim() && !/^\s/.test(line)) key = null;
  }
  return out;
}

/** What a Hugging Face snapshot says of itself: the repo and revision from where the cache keeps it
 * (models--<org>--<name>/snapshots/<commit>), the license and base model from its card's front matter. Another maker's
 * base model makes it derived from that model; the same maker's is a note. Null when the folder is not a snapshot.
 * Reads the folder only. */
export function snapshotWeights(at: string, root: string): SnapshotWeights | null {
  const dir = resolve(statSync(at).isFile() ? dirname(at) : at);
  const parts = dir.split(sep);
  const i = parts.length - 2;
  const cached = i >= 1 && parts[i] === 'snapshots' ? /^models--(.+)$/.exec(parts[i - 1]) : null;
  const revision = parts[i + 1];
  if (!cached || !/^[A-Za-z0-9._-]{1,64}$/.test(revision)) return null;
  const repo = cached[1].split('--');
  if (repo.length > 2 || !repo.every((p) => HF_PART.test(p))) return null;
  const card = existsSync(join(dir, 'README.md')) ? cardFields(readFileSync(join(dir, 'README.md'), 'utf8')) : {};
  const license = card.license?.[0] === 'other' ? card.license_name?.[0] : card.license?.[0];
  const base = card.base_model?.find((b) => HF_REPO.test(b) && b.toLowerCase() !== repo.join('/').toLowerCase());
  const otherMaker = !!base && repo.length === 2 && base.includes('/') && base.split('/')[0].toLowerCase() !== repo[0].toLowerCase();
  const source = `huggingface.co/${repo.join('/')}`;
  const derived = otherMaker ? { derivedFrom: `huggingface.co/${base}` } : {};
  const fits = !!license && !weightsProblem({ source, license });
  const weights: SnapshotWeights['weights'] = { source, revision, ...(fits ? { license } : {}), ...derived, root };
  if (weightsProblem(weights)) return null;
  return { weights, ...(base && !otherMaker ? { sameMakerBase: base } : {}) };
}

const bytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} kB` : `${n} B`);

/** What orrery provider weights prints: each file, the root, and where it goes in provider.json, or whether it is the
 * same as a root someone states. */
export function weightsRootText(at: string, files: WeightsFile[], root: string, asked?: string, snap?: SnapshotWeights | null): string {
  const total = files.reduce((a, f) => a + f.size, 0);
  const wide = Math.max(...files.map((f) => f.path.length));
  return [
    `${files.length} file${files.length === 1 ? '' : 's'}, ${bytes(total)}, under ${at}:`,
    ...files.map((f) => `  ${f.path.padEnd(wide)}  ${bytes(f.size).padStart(8)}  sha256 ${f.sha256.slice(0, 8)}\u2026${f.sha256.slice(-4)}`),
    `root ${root}`,
    asked === undefined
      ? snap
        ? [
            `A Hugging Face snapshot of ${snap.weights.source.replace(/^huggingface\.co\//, '')} at ${snap.weights.revision}${snap.weights.license ? `, ${snap.weights.license} license` : ''}${snap.weights.derivedFrom ? `, derived from ${snap.weights.derivedFrom.replace(/^huggingface\.co\//, '')} (the base_model its card names, another maker's)` : ''}. Put this in the model in provider.json:`,
            `"weights": ${JSON.stringify(snap.weights)}`,
            ...(snap.sameMakerBase ? [`Its card names ${snap.sameMakerBase} as its base_model, from the same maker, so this reads as the original; add "derivedFrom" if these weights are not.`] : []),
            'Anyone with the same files gets the same root.',
          ].join('\n')
        : `Put it in the model's weights in provider.json: "root": "${root}". Anyone with the same files gets the same root.`
      : asked === root ? `The same files as the root ${asked.slice(0, 8)}\u2026${asked.slice(-4)}.` : `Not the same files as the root ${asked.slice(0, 8)}\u2026${asked.slice(-4)}: these give ${root.slice(0, 8)}\u2026${root.slice(-4)}.`,
  ].join('\n');
}

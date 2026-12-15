import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePrivate } from '../keys.ts';

/** The signed hardware report a node served the last time this router checked its enclave, as the node served it, with
 * AMD's chip certificate where there is one. Its sha256 is the hash the node put on chain. */
export type HeldReport = { sha256: string; report: string; vcek?: string };

/** What this router keeps for each hardware report it sealed an answer under: the report as the node served it, with the
 * node, the chip, the image it booted and this router's verdict the first time it sealed under it. The answer's line in
 * the router's log names the same sha256. */
export type KeptReport = { sha256: string; kind: string; image: string; enclaveKey: string; node: string; provider: string; verdict: string; firstSealedAt: string; report: string; vcek?: string };

export const isReportSha = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);

const shaOf = (base64: string) => createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex');

export function heldReport(a: { report: string; vcek?: string }): HeldReport {
  return { sha256: shaOf(a.report), report: a.report, ...(typeof a.vcek === 'string' && a.vcek ? { vcek: a.vcek } : {}) };
}

/** Writes a report the first time an answer is sealed under it; one already kept is left as it was first kept. */
export function keepReport(dir: string, r: KeptReport): boolean {
  if (!isReportSha(r.sha256) || shaOf(r.report) !== r.sha256) return false;
  const path = join(dir, `${r.sha256}.json`);
  if (existsSync(path)) return false;
  writePrivate(path, `${JSON.stringify(r, null, 1)}\n`);
  return true;
}

/** A kept report by its sha256, or null when there is none or its bytes no longer hash to its name. */
export function readReport(dir: string, sha: string): KeptReport | null {
  if (!isReportSha(sha)) return null;
  try {
    const r = JSON.parse(readFileSync(join(dir, `${sha}.json`), 'utf8')) as KeptReport;
    return r && r.sha256 === sha && typeof r.report === 'string' && shaOf(r.report) === sha ? r : null;
  } catch {
    return null;
  }
}

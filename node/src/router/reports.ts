import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePrivate } from '../keys.ts';
import { verifySnp, type Check, type Firmware } from '../tee/snp.ts';
import type { TcbSource } from '../tee/tcb.ts';
import { verifyTdx } from '../tee/tdx.ts';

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

/** A kept report file as JSON, or null when it is not one. */
export function parseKept(text: string): KeptReport | null {
  try {
    const r = JSON.parse(text) as KeptReport;
    return r && typeof r === 'object' && [r.sha256, r.report, r.kind, r.image, r.enclaveKey].every((v) => typeof v === 'string') ? r : null;
  } catch {
    return null;
  }
}

export type KeptVerdict = { ok: boolean; dev: boolean; reason: string; checks: Check[] };

/** Every check a router runs on a node's report before it seals a prompt, run again on a kept one with nothing but the
 * file: its bytes still hash to the sha256 it is kept under (the node's report hash on chain, the one sealed answers
 * name), then the chip maker's signature, the image and the enclave key, as the built-in verifiers check them. */
export function verifyKept(k: KeptReport, o: { fileName?: string; allowDev?: boolean; allowDebug?: boolean; crls?: Buffer[]; tcb?: TcbSource | null; allowOutdated?: boolean; minFirmware?: Firmware | null; now?: Date } = {}): KeptVerdict {
  const bytes = Buffer.from(k.report, 'base64');
  const sha = shaOf(k.report);
  const named = o.fileName ? /^([0-9a-f]{64})\.json$/.exec(o.fileName)?.[1] : undefined;
  const under = named && named !== k.sha256 ? named : k.sha256;
  const same = sha === k.sha256 && under === sha;
  const checks: Check[] = [{ name: 'report bytes', ok: same, detail: same ? `hash to ${sha.slice(0, 16)}…, the sha256 the file is kept under` : `hash to ${sha.slice(0, 16)}…, not ${under.slice(0, 16)}…, the sha256 the file is kept under` }];
  if (!same) return { ok: false, dev: false, reason: 'the report bytes do not hash to the sha256 the file is kept under', checks };
  let dev = false;
  try {
    dev = JSON.parse(bytes.toString('utf8')).dev === true;
  } catch {
    dev = false;
  }
  if (dev) {
    checks.push({ name: 'chip signature', ok: o.allowDev === true, detail: o.allowDev ? 'none: a dev report, accepted with --allow-dev for local testing' : 'none: a dev report, which no chip signed (--allow-dev accepts one, for local testing)' });
    return { ok: o.allowDev === true, dev: true, reason: o.allowDev ? 'dev report accepted (local testing)' : 'dev report, not hardware', checks };
  }
  const measurement = Buffer.from(k.image, 'hex'), enclaveKey = Buffer.from(k.enclaveKey, 'hex');
  const common = { measurement, enclaveKey, ...(o.crls ? { crls: o.crls } : {}), ...(o.allowDebug ? { allowDebug: true } : {}), ...(o.now ? { now: o.now } : {}) };
  if (k.kind === 'Intel TDX') {
    const v = verifyTdx({ quote: bytes, ...common, ...(o.tcb ? { tcb: o.tcb } : {}), ...(o.allowOutdated ? { allowOutdated: true } : {}) });
    return { ok: v.ok, dev: false, reason: v.reason, checks: [...checks, ...(v.checks ?? [])] };
  }
  if (k.kind === 'AMD SEV-SNP') {
    if (!k.vcek) {
      checks.push({ name: 'chip certificate', ok: false, detail: 'the file keeps no AMD chip certificate (VCEK) to check the signature with' });
      return { ok: false, dev: false, reason: 'the file keeps no chip certificate', checks };
    }
    const v = verifySnp({ report: bytes, vcek: Buffer.from(k.vcek, 'base64'), ...common, ...(o.minFirmware ? { minFirmware: o.minFirmware } : {}) });
    return { ok: v.ok, dev: false, reason: v.reason, checks: [...checks, ...(v.checks ?? [])] };
  }
  checks.push({ name: 'chip signature', ok: false, detail: `no built-in verifier for ${k.kind} yet` });
  return { ok: false, dev: false, reason: `no built-in verifier for ${k.kind} yet`, checks };
}

/** The two lines above a kept report's checks: whose report it is, and what the router said when it first sealed under it. */
export function keptHeader(k: KeptReport): string[] {
  const at = Number.isNaN(Date.parse(k.firstSealedAt)) ? k.firstSealedAt : new Date(k.firstSealedAt).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  return [`${k.node}  ${k.kind}  image ${k.image.slice(0, 8)}…${k.image.slice(-4)}  report ${k.sha256.slice(0, 12)}…  first sealed under ${at}`, `your router's verdict then: ${k.verdict}`];
}

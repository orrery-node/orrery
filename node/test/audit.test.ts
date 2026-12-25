import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { auditEnclave } from '../src/tee/audit.ts';
import { parseSnpReport } from '../src/tee/snp.ts';
import { parseTdxQuote, tdxImage } from '../src/tee/tdx.ts';
import type { ProviderAccount } from '../src/chain/program.ts';
import type { TcbSource } from '../src/tee/tcb.ts';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const snp = fx('snp-milan-report.bin'), vcek = fx('snp-milan-vcek.der'), tdx = fx('tdx-spr-quote.dat');
const sha = (b: Buffer) => createHash('sha256').update(b).digest();
const listing = (kind: number, measurement: Buffer, key: Buffer, report: Buffer, expires = 4_000_000_000n) => ({ endpoint: 'https://node.example', teeKind: kind, teeMeasurement: Buffer.from(measurement), teeKey: Buffer.from(key), teeReportHash: sha(report), teeExpiresAt: expires }) as unknown as ProviderAccount;
const serve = (body: unknown) => async () => ({ ok: true, status: 200, json: async () => body });

describe('auditing a private node', () => {
  const r = parseSnpReport(snp), q = parseTdxQuote(tdx);
  const tdxNow = new Date(new Date(new X509Certificate(q.certs[0]).validFrom).getTime() + 86_400_000);

  it('walks an AMD SEV-SNP node check by check, and stops it for a VM that allows debugging', async () => {
    const p = listing(2, r.measurement, r.reportData.subarray(0, 32), snp);
    const a = await auditEnclave(p, { anyImage: true, fetchFn: serve({ report: snp.toString('base64'), vcek: vcek.toString('base64') }) });
    assert.equal(a.ok, false);
    assert.deepEqual(a.checks.map((c) => [c.name, c.ok]), [['claim on chain', true], ['report', true], ['chip certificate', true], ['revocation', true], ['signature', true], ['firmware', true], ['debugging', false], ['image', true], ['encryption key', true], ['source', true]]);
    assert.equal((await auditEnclave(p, { allowDebug: true, anyImage: true, fetchFn: serve({ report: snp.toString('base64'), vcek: vcek.toString('base64') }) })).ok, true);
  });
  it('verifies an Intel TDX node end to end', async () => {
    const a = await auditEnclave(listing(1, tdxImage(q), q.reportData.subarray(0, 32), tdx), { now: tdxNow, anyImage: true, fetchFn: serve({ report: tdx.toString('base64') }) });
    assert.equal(a.ok, true, a.reason);
    assert.equal(a.checks.length, 11);
  });
  it('catches a node serving another report than it claimed, an expired claim, and a software stand-in', async () => {
    const other = Buffer.from(tdx); other[100] ^= 1;
    const swapped = await auditEnclave(listing(1, tdxImage(q), q.reportData.subarray(0, 32), tdx), { now: tdxNow, fetchFn: serve({ report: other.toString('base64') }) });
    assert.equal(swapped.checks.find((c) => c.name === 'report')?.ok, false);
    const expired = await auditEnclave(listing(1, tdxImage(q), q.reportData.subarray(0, 32), tdx, 1n), { now: tdxNow, fetchFn: serve({ report: tdx.toString('base64') }) });
    assert.match(expired.reason, /expired/);
    const dev = Buffer.from(JSON.stringify({ dev: true }));
    const standIn = await auditEnclave(listing(3, Buffer.alloc(48), Buffer.alloc(32), dev), { fetchFn: serve({ report: dev.toString('base64') }) });
    assert.match(standIn.reason, /software stand-in/);
  });
});

describe('auditing a private node names the checks it could not run', () => {
  const r = parseSnpReport(snp), q = parseTdxQuote(tdx);
  const then = new Date('2026-11-12T00:00:00Z');
  const tcb = JSON.parse(fx('intel-tdx-tcb.json').toString('utf8')) as TcbSource;
  const crls = [fx('intel-pck-platform.crl'), fx('intel-root.crl')];
  const node = listing(1, tdxImage(q), q.reportData.subarray(0, 32), tdx);
  const report = serve({ report: tdx.toString('base64') });

  it('offline, revocation and the patch level show as not checked, and the verdict says what a router does with that', async () => {
    const a = await auditEnclave(node, { now: then, anyImage: true, fetchFn: report });
    assert.equal(a.ok, true, a.reason);
    assert.deepEqual(a.unchecked, ['revocation', 'patch level']);
    assert.deepEqual(a.checks.filter((c) => c.skipped).map((c) => c.name), ['revocation', 'patch level']);
    assert.equal(a.reason, 'Intel TDX verified without revocation and patch level: a router seals prompts to this node, and one started with --full-check sends it nothing until those checks can run');
  });

  it('with --full-check the same node is not verified, and nothing else changes', async () => {
    const a = await auditEnclave(node, { now: then, anyImage: true, fetchFn: report, fullCheck: true });
    assert.equal(a.ok, false);
    assert.deepEqual(a.unchecked, ['revocation', 'patch level']);
    assert.equal(a.reason, 'revocation and patch level not checked, and --full-check verifies a node only when every check ran');
  });

  it('with Intel\'s lists every check runs: the real quote is refused for its patch level, and verified when that is allowed, with --full-check too', async () => {
    const strict = await auditEnclave(node, { now: then, anyImage: true, fetchFn: report, crls, tcbFor: async () => tcb, fullCheck: true });
    assert.equal(strict.ok, false);
    assert.deepEqual(strict.unchecked, []);
    assert.match(strict.reason, /^older than every level Intel supports/);
    const allowed = await auditEnclave(node, { now: then, anyImage: true, fetchFn: report, crls, tcbFor: async () => tcb, allowOutdated: true, fullCheck: true });
    assert.equal(allowed.ok, true, allowed.reason);
    assert.deepEqual(allowed.unchecked, []);
    assert.equal(allowed.reason, 'Intel TDX verified: a router would seal prompts to this node');
  });

  it('an AMD node without AMD\'s list names revocation alone', async () => {
    const p = listing(2, r.measurement, r.reportData.subarray(0, 32), snp);
    const a = await auditEnclave(p, { allowDebug: true, anyImage: true, fetchFn: serve({ report: snp.toString('base64'), vcek: vcek.toString('base64') }) });
    assert.equal(a.ok, true, a.reason);
    assert.deepEqual(a.unchecked, ['revocation']);
    assert.match(a.reason, /^AMD SEV-SNP verified without revocation: .* until that check can run$/);
  });
});

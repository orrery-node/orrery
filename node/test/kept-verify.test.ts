import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { keptHeader, parseKept, verifyKept, type KeptReport } from '../src/router/reports.ts';
import { parseSnpReport } from '../src/tee/snp.ts';
import { parseTdxQuote, tdxImage } from '../src/tee/tdx.ts';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const snp = fx('snp-milan-report.bin'), vcek = fx('snp-milan-vcek.der'), tdx = fx('tdx-spr-quote.dat');
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const r = parseSnpReport(snp), q = parseTdxQuote(tdx);
const tdxNow = new Date(new Date(new X509Certificate(q.certs[0]).validFrom).getTime() + 86_400_000);

const kept = (bytes: Buffer, kind: string, image: Buffer, key: Buffer, extra: Partial<KeptReport> = {}): KeptReport => ({
  sha256: sha(bytes), kind, image: image.toString('hex'), enclaveKey: key.toString('hex'), node: 'Vault Nine', provider: 'Vau1t',
  verdict: 'hardware report verified', firstSealedAt: '2026-12-15T13:00:00.000Z', report: bytes.toString('base64'), ...extra,
});
const snpKept = (extra: Partial<KeptReport> = {}) => kept(snp, 'AMD SEV-SNP', r.measurement, r.reportData.subarray(0, 32), { vcek: vcek.toString('base64'), ...extra });
const names = (v: { checks: { name: string; ok: boolean }[] }) => v.checks.map((c) => [c.name, c.ok]);

test('a kept AMD SEV-SNP report is checked with nothing but the file: its bytes, then every check the router runs', () => {
  const k = snpKept();
  const v = verifyKept(k, { allowDebug: true, fileName: `${k.sha256}.json` });
  assert.equal(v.ok, true, v.reason);
  assert.deepEqual(names(v)[0], ['report bytes', true]);
  assert.ok(names(v).some(([n, ok]) => n === 'signature' && ok));
  const strict = verifyKept(k);
  assert.equal(strict.ok, false);
  assert.deepEqual(names(strict).find(([n]) => n === 'debugging'), ['debugging', false]);
});

test('a kept Intel TDX quote verifies end to end from the file', () => {
  const v = verifyKept(kept(tdx, 'Intel TDX', tdxImage(q), q.reportData.subarray(0, 32)), { now: tdxNow });
  assert.equal(v.ok, true, v.reason);
  assert.equal(v.checks[0].name, 'report bytes');
  assert.ok(v.checks.length > 1);
});

test('bytes that no longer hash to the sha256 the file is kept under stop it before any chip check', () => {
  const k = snpKept({ report: Buffer.concat([snp.subarray(0, 100), Buffer.from([snp[100] ^ 1]), snp.subarray(101)]).toString('base64') });
  const v = verifyKept(k, { allowDebug: true });
  assert.equal(v.ok, false);
  assert.deepEqual(names(v), [['report bytes', false]]);
  const renamed = verifyKept(snpKept(), { allowDebug: true, fileName: `${'0'.repeat(64)}.json` });
  assert.equal(renamed.ok, false);
  assert.match(renamed.checks[0].detail, /not 0000000000000000…/);
});

test('the image and key in the file are the ones held against the report', () => {
  const otherImage = Buffer.alloc(48, 7);
  const v = verifyKept(snpKept({ image: otherImage.toString('hex') }), { allowDebug: true });
  assert.equal(v.ok, false);
  assert.deepEqual(names(v).find(([n]) => n === 'image'), ['image', false]);
  const noCert = verifyKept(snpKept({ vcek: undefined }), { allowDebug: true });
  assert.equal(noCert.ok, false);
  assert.deepEqual(names(noCert), [['report bytes', true], ['chip certificate', false]]);
});

test('a dev report says it is one, and only --allow-dev accepts it', () => {
  const bytes = Buffer.from(JSON.stringify({ dev: true, measurement: 'e2041c7715ebfcb8a978e2c2f316be99' }));
  const k = kept(bytes, 'Intel TDX + NVIDIA CC', Buffer.alloc(48, 1), Buffer.alloc(32, 2), { verdict: 'dev report accepted (local testing)' });
  assert.deepEqual(verifyKept(k), { ok: false, dev: true, reason: 'dev report, not hardware', checks: [{ name: 'report bytes', ok: true, detail: `hash to ${k.sha256.slice(0, 16)}…, the sha256 the file is kept under` }, { name: 'chip signature', ok: false, detail: 'none: a dev report, which no chip signed (--allow-dev accepts one, for local testing)' }] });
  assert.equal(verifyKept(k, { allowDev: true }).ok, true);
  const hw = verifyKept(kept(tdx, 'Intel TDX + NVIDIA CC', tdxImage(q), q.reportData.subarray(0, 32)));
  assert.equal(hw.ok, false);
  assert.equal(hw.reason, 'no built-in verifier for Intel TDX + NVIDIA CC yet');
});

test('only a kept report file reads as one, and its header names the node, chip, image, report and the router\'s verdict then', () => {
  for (const bad of ['not json', '{}', JSON.stringify({ sha256: 'x' }), 'null', '[]']) assert.equal(parseKept(bad), null);
  const k = snpKept();
  assert.deepEqual(parseKept(JSON.stringify(k)), k);
  assert.deepEqual(keptHeader(k), [`Vault Nine  AMD SEV-SNP  image ${k.image.slice(0, 8)}…${k.image.slice(-4)}  report ${k.sha256.slice(0, 12)}…  first sealed under 2026-12-15 13:00:00 UTC`, 'your router\'s verdict then: hardware report verified']);
});

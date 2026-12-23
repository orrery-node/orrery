import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ownerOnly } from './on-windows.ts';
import { heldReport, isReportSha, keepReport, readReport, type KeptReport } from '../src/router/reports.ts';

const REPORT = Buffer.from(JSON.stringify({ dev: true, measurement: 'e2041c7715ebfcb8a978e2c2f316be99' })).toString('base64');
const SHA = createHash('sha256').update(Buffer.from(REPORT, 'base64')).digest('hex');
const kept = (extra: Partial<KeptReport> = {}): KeptReport => ({
  sha256: SHA, kind: 'AMD SEV-SNP', image: 'e2041c7715ebfcb8a978e2c2f316be99', enclaveKey: 'ab'.repeat(32), node: 'Vault Nine', provider: 'Vau1t',
  verdict: 'dev report accepted (local testing)', firstSealedAt: '2026-12-15T13:00:00.000Z', report: REPORT, ...extra,
});

test('a held report is named by the sha256 of its bytes, the hash a node puts on chain, and keeps the chip certificate when there is one', () => {
  assert.deepEqual(heldReport({ report: REPORT }), { sha256: SHA, report: REPORT });
  assert.deepEqual(heldReport({ report: REPORT, vcek: 'Y2VydA==' }), { sha256: SHA, report: REPORT, vcek: 'Y2VydA==' });
  assert.deepEqual(heldReport({ report: REPORT, vcek: '' }), { sha256: SHA, report: REPORT });
  assert.ok(isReportSha(SHA));
  for (const odd of [SHA.toUpperCase(), SHA.slice(1), `../${SHA.slice(3)}`, 7, null]) assert.ok(!isReportSha(odd));
});

test('a report is written once, readable only to its owner, and the first one kept stays as it was', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'orrery-reports-')), 'reports');
  assert.equal(keepReport(dir, kept()), true);
  ownerOnly(join(dir, `${SHA}.json`));
  assert.equal(keepReport(dir, kept({ verdict: 'hardware report verified', firstSealedAt: '2026-12-16T00:00:00.000Z' })), false);
  assert.deepEqual(readReport(dir, SHA), kept());
});

test('a report whose bytes do not hash to its name is neither kept nor served', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'orrery-reports-')), 'reports');
  assert.equal(keepReport(dir, kept({ report: Buffer.from('another report').toString('base64') })), false);
  assert.equal(keepReport(dir, kept({ sha256: 'not-a-sha' })), false);
  assert.equal(readReport(dir, SHA), null);
  keepReport(dir, kept());
  const path = join(dir, `${SHA}.json`);
  writeFileSync(path, readFileSync(path, 'utf8').replace(REPORT, Buffer.from('tampered').toString('base64')));
  assert.equal(readReport(dir, SHA), null);
  writeFileSync(path, 'not json');
  assert.equal(readReport(dir, SHA), null);
  assert.equal(readReport(dir, '../etc/passwd'), null);
  assert.equal(readReport(dir, '0'.repeat(64)), null);
});

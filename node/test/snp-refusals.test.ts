import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { parseSnpReport, verifySnp } from '../src/tee/snp.ts';

// The same real Milan report and chip certificate snp.test.ts reads (go-sev-guest test data), changed one way at a time.
const report = readFileSync(new URL('./fixtures/snp-milan-report.bin', import.meta.url));
const vcek = readFileSync(new URL('./fixtures/snp-milan-vcek.der', import.meta.url));
const parsed = parseSnpReport(report);
const base = { report, vcek, measurement: Buffer.from(parsed.measurement), enclaveKey: Buffer.from(parsed.reportData.subarray(0, 32)), allowDebug: true };
const changed = (f: (b: Buffer) => void) => { const b = Buffer.from(report); f(b); return b; };

describe('AMD SEV-SNP reports that are refused, and why', () => {
  it('a report that passes runs every check, in order, and names the processor family it chains to', () => {
    const v = verifySnp(base);
    assert.equal(v.reason, 'AMD SEV-SNP report verified (Milan)');
    assert.equal(v.family, 'Milan');
    assert.deepEqual(v.checks?.map((c) => [c.name, c.ok]), [['chip certificate', true], ['signature', true], ['firmware', true], ['debugging', true], ['image', true], ['encryption key', true]]);
  });

  it('a report shorter than a SEV-SNP report, said with its length', () => {
    assert.deepEqual(verifySnp({ ...base, report: report.subarray(0, 1000) }), { ok: false, reason: 'a SEV-SNP report is 1184 bytes, got 1000' });
  });

  it('a report of version 1, which is too old', () => {
    assert.deepEqual(verifySnp({ ...base, report: changed((b) => b.writeUInt32LE(1, 0)) }), { ok: false, reason: 'report version 1 is too old' });
  });

  it('a report not signed with ECDSA P-384', () => {
    assert.deepEqual(verifySnp({ ...base, report: changed((b) => b.writeUInt32LE(2, 0x34)) }), { ok: false, reason: 'the report is not signed with ECDSA P-384' });
  });

  it('a chip certificate that cannot be read', () => {
    assert.deepEqual(verifySnp({ ...base, vcek: Buffer.from('not a certificate') }), { ok: false, reason: 'the chip certificate (VCEK) could not be read' });
  });

  it('without AMD\u2019s revocation list, revocation is said as not checked, right after the chip certificate, and the report still passes on the rest', () => {
    const v = verifySnp({ ...base, crls: [] });
    assert.equal(v.ok, true);
    assert.deepEqual(v.checks?.slice(0, 3).map((c) => [c.name, c.ok, c.skipped ?? false]), [['chip certificate', true, false], ['revocation', true, true], ['signature', true, false]]);
    assert.equal(v.checks?.[1].detail, "AMD's current revocation list could not be read; not checked");
  });
});

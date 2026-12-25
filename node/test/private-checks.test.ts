import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSnpReport, verifySnp } from '../src/tee/snp.ts';
import { parseTdxQuote, tdxImage, verifyTdx } from '../src/tee/tdx.ts';
import { PRIVATE_CHECKS, checksGap, checksHeading } from '../../web/src/lib/private-checks.ts';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const now = new Date('2026-11-12T12:00:00Z');

function verifierNames(): string[] {
  const quote = fx('tdx-spr-quote.dat');
  const q = parseTdxQuote(quote);
  const tdx = verifyTdx({ quote, measurement: tdxImage(q), enclaveKey: Buffer.from(q.reportData.subarray(0, 32)), now, crls: [], tcb: null });
  const report = fx('snp-milan-report.bin');
  const r = parseSnpReport(report);
  const snp = verifySnp({ report, vcek: fx('snp-milan-vcek.der'), measurement: Buffer.from(r.measurement), enclaveKey: Buffer.from(r.reportData.subarray(0, 32)), allowDebug: true, now, crls: [] });
  return [...(tdx.checks ?? []), ...(snp.checks ?? [])].map((c) => c.name);
}

describe('the checks the private inference page lists', () => {
  it('covers every check the AMD and Intel verifiers run on real reports, and names none they do not run', () => {
    const names = verifierNames();
    assert.ok(names.includes('patch level') && names.includes('revocation') && names.includes('firmware'), names.join(', '));
    assert.deepEqual(checksGap(names), { unlisted: [], unrun: [] });
  });

  it('catches a verifier check missing from the page, and a page entry no verifier runs', () => {
    assert.deepEqual(checksGap(['image', 'measured boot']), { unlisted: ['measured boot'], unrun: ['chip certificate', 'debugging', 'encryption key', 'firmware', 'patch level', 'platform certificate', 'quoting enclave', 'revocation', 'signature'] });
  });

  it('heads the list with its count in words', () => {
    assert.equal(PRIVATE_CHECKS.length, 8);
    assert.equal(checksHeading(), 'Eight checks, on your machine');
    assert.equal(checksHeading(13), '13 checks, on your machine');
  });
});

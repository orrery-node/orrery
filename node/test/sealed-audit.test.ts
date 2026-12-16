import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { NOT_KEPT, UNREADABLE, auditSealed, sealedAuditLines } from '../src/router/sealed-audit.ts';
import { verifyKept, type KeptReport } from '../src/router/reports.ts';

const NOW = Date.parse('2026-12-16T03:00:00Z');
const devReport = (seed: string): KeptReport => {
  const report = Buffer.from(JSON.stringify({ dev: true, seed })).toString('base64');
  const sha256 = createHash('sha256').update(Buffer.from(report, 'base64')).digest('hex');
  return { sha256, kind: 'dev', image: 'ab'.repeat(32), enclaveKey: 'cd'.repeat(32), node: 'Vault Nine', provider: 'p', verdict: 'dev enclave accepted (local testing)', firstSealedAt: new Date(NOW - 3_600_000).toISOString(), report };
};
const sealedUnder = (minsAgo: number, sha?: string, node = 'Vault Nine') => ({ at: NOW - minsAgo * 60_000, providerName: node, enclave: { kind: 'dev', image: 'ab'.repeat(32), verdict: 'dev enclave accepted (local testing)', ...(sha ? { report: sha } : {}) } });

describe('orrery sealed --verify', () => {
  const a = devReport('a'), b = devReport('b');
  const files = new Map<string, KeptReport | 'unreadable'>([[a.sha256, a], [b.sha256, b]]);
  const read = (sha: string) => files.get(sha) ?? null;

  it('checks each report the sealed answers name once, most answers first, and counts the answers that name none apart', () => {
    let checked = 0;
    const audit = auditSealed([sealedUnder(1, b.sha256), sealedUnder(2, a.sha256), sealedUnder(3, a.sha256), sealedUnder(4)], read, (k, sha) => { checked++; return verifyKept(k, { fileName: `${sha}.json`, allowDev: true }); });
    assert.equal(checked, 2);
    assert.deepEqual(audit.reports.map((r) => [r.sha256, r.answers, r.ok, r.dev, r.kept]), [[a.sha256, 2, true, true, true], [b.sha256, 1, true, true, true]]);
    assert.deepEqual([audit.answers, audit.noReport], [4, 1]);
  });

  it('says every answer rests on a report that still checks out, and how many name none', () => {
    const lines = sealedAuditLines(auditSealed([sealedUnder(1, a.sha256), sealedUnder(2, a.sha256)], read, (k, sha) => verifyKept(k, { fileName: `${sha}.json`, allowDev: true })), '30d');
    assert.equal(lines[0], 'sealed answers, last 30d · the hardware report they were sealed under, each checked again on this machine from the file the router kept');
    assert.match(lines[1], new RegExp(`^✓ report ${a.sha256.slice(0, 12)}…  Vault Nine\\s+dev\\s+image abababab…abab\\s+2 answers  dev report accepted \\(local testing\\)$`));
    assert.equal(lines[2], 'Every one of the 2 answers was sealed under a report that still checks out on this machine');
    assert.equal(lines.length, 3);
    const some = sealedAuditLines(auditSealed([sealedUnder(1, a.sha256), sealedUnder(2)], read, (k, sha) => verifyKept(k, { fileName: `${sha}.json`, allowDev: true })), '7d', 'nightly');
    assert.deepEqual(some.slice(2), ['1 answer names no report: sealed before this router kept the reports it sealed under, so there is no file to check it against', '1 of the 2 answers was sealed under a report that still checks out on this machine; the other 1 name none']);
    assert.ok(some[0].startsWith('sealed answers of nightly, last 7d'));
  });

  it('marks a dev report not accepted, a changed file, a missing one and one that is not a report, and says how many answers each leaves unchecked', () => {
    const changed = { ...a, report: Buffer.concat([Buffer.from(a.report, 'base64'), Buffer.from(' ')]).toString('base64') };
    const gone = 'ef'.repeat(32), junk = '12'.repeat(32);
    const odd = new Map<string, KeptReport | 'unreadable'>([[a.sha256, changed], [b.sha256, b], [junk, 'unreadable']]);
    const audit = auditSealed([sealedUnder(1, a.sha256), sealedUnder(2, b.sha256), sealedUnder(3, b.sha256), sealedUnder(4, gone, 'Gone Node'), sealedUnder(5, junk)], (sha) => odd.get(sha) ?? null, (k, sha) => verifyKept(k, { fileName: `${sha}.json` }));
    const why = new Map(audit.reports.map((r) => [r.sha256, [r.ok, r.kept, r.reason]]));
    assert.deepEqual(why.get(a.sha256), [false, true, 'the report bytes do not hash to the sha256 the file is kept under']);
    assert.deepEqual(why.get(b.sha256), [false, true, 'dev report, not hardware']);
    assert.deepEqual(why.get(gone), [false, false, NOT_KEPT]);
    assert.deepEqual(why.get(junk), [false, true, UNREADABLE]);
    assert.equal(audit.reports.find((r) => r.sha256 === gone)?.node, 'Gone Node');
    const lines = sealedAuditLines(audit, '30d');
    assert.ok(lines[0].includes('the 4 hardware reports they were sealed under'));
    assert.equal(lines.filter((l) => l.startsWith('✗ report')).length, 4);
    assert.equal(lines.at(-1), `All 5 answers were sealed under a report that does not check out on this machine: dev report, not hardware; the report bytes do not hash to the sha256 the file is kept under; ${NOT_KEPT}; and 1 more reason`);
    const half = sealedAuditLines(auditSealed([sealedUnder(1, a.sha256), sealedUnder(2, b.sha256)], (sha) => odd.get(sha) ?? null, (k, sha) => verifyKept(k, { fileName: `${sha}.json`, allowDev: true })), '30d');
    assert.equal(half.at(-1), '1 of the 2 answers was sealed under a report that does not check out on this machine: the report bytes do not hash to the sha256 the file is kept under');
  });

  it('says so when there is nothing sealed, or nothing sealed names a report', () => {
    assert.deepEqual(sealedAuditLines(auditSealed([], read, () => { throw new Error('not called'); }), '30d'), ['No sealed answers in the last 30d, so there is no report to check.']);
    assert.deepEqual(sealedAuditLines(auditSealed([sealedUnder(1)], read, () => { throw new Error('not called'); }), '30d', 'nightly'), [
      'sealed answers of nightly, last 30d · none of them names a hardware report',
      '1 answer names no report: sealed before this router kept the reports it sealed under, so there is no file to check it against',
    ]);
  });
});

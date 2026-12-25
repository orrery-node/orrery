import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTdxQuote, tdxImage, verifyTdx } from '../src/tee/tdx.ts';
import { listGaps, readCrlFiles, readTcbFile } from '../src/tee/lists-from-files.ts';

// The real Sapphire Rapids quote, Intel's signed TCB list for its platform family and Intel's revocation lists, all as
// orrery keeps them on disk, handed to a check that has no network.
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const quote = readFileSync(fixture('tdx-spr-quote.dat'));
const q = parseTdxQuote(quote);
const now = new Date('2026-11-12T00:00:00Z');
const check = (o: { tcb?: ReturnType<typeof readTcbFile>; crls?: Buffer[]; allowOutdated?: boolean } = {}) =>
  verifyTdx({ quote, measurement: tdxImage(q), enclaveKey: Buffer.from(q.reportData.subarray(0, 32)), now, ...o });

describe('enclave verify from list files', () => {
  it('runs all eight Intel checks with the lists read from files, and the patch level refuses this platform', () => {
    const v = check({ tcb: readTcbFile(fixture('intel-tdx-tcb.json')), crls: readCrlFiles([fixture('intel-pck-platform.crl'), fixture('intel-root.crl')]) });
    assert.deepEqual(v.checks?.map((c) => c.name), ['platform certificate', 'revocation', 'patch level', 'quoting enclave', 'signature', 'debugging', 'image', 'encryption key']);
    assert.deepEqual(v.checks?.filter((c) => !c.ok).map((c) => c.name), ['patch level']);
    assert.ok(v.checks?.every((c) => !c.skipped));
    assert.equal(v.ok, false);
    assert.match(v.reason, /^older than every level Intel supports/);
    assert.match(v.checks?.find((c) => c.name === 'revocation')?.detail ?? '', /^not on Intel's revocation list \(\d+ platforms revoked, list of 2026-11-11\)$/);
    assert.equal(check({ tcb: readTcbFile(fixture('intel-tdx-tcb.json')), allowOutdated: true }).ok, true);
  });

  it('without the files the same quote gets six checks, and the gaps are named', () => {
    const v = check();
    assert.equal(v.checks?.length, 6);
    assert.equal(v.ok, true);
    assert.deepEqual(listGaps({ kind: 'Intel TDX', crls: false, tcb: false }), {
      notChecked: ['revocation', 'patch level'],
      line: 'Not checked here: revocation and patch level. Pass --crl <file,...> and --tcb <file> with the lists saved on a machine that was online (~/.orrery/crl, ~/.orrery/tcb) to check them offline too.',
    });
    assert.deepEqual(listGaps({ kind: 'Intel TDX', crls: true, tcb: false }).notChecked, ['patch level']);
    assert.match(listGaps({ kind: 'Intel TDX', crls: true, tcb: false }).line ?? '', /^Not checked here: patch level\. Pass --tcb <file> .* to check it offline too\.$/);
    assert.deepEqual(listGaps({ kind: 'Intel TDX', crls: true, tcb: true }), { notChecked: [], line: null });
    assert.deepEqual(listGaps({ kind: 'AMD SEV-SNP', crls: false, tcb: false }).notChecked, ['revocation']);
    assert.deepEqual(listGaps({ kind: 'AMD SEV-SNP', crls: true, tcb: false }), { notChecked: [], line: null });
  });

  it('a list file counts only as far as Intel signed it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-lists-'));
    const src = readTcbFile(fixture('intel-tdx-tcb.json'));
    const edited = join(dir, 'tdx-edited.json');
    writeFileSync(edited, JSON.stringify({ ...src, body: src.body.replace('OutOfDate', 'UpToDate ') }));
    const level = check({ tcb: readTcbFile(edited) }).checks?.find((c) => c.name === 'patch level');
    assert.equal(level?.skipped, true);
    assert.match(level?.detail ?? '', /does not verify.*; not checked$/);
  });

  it('refuses files that are not the lists, and says where the real ones are kept', () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-lists-'));
    const notJson = join(dir, 'tcb.txt'), noChain = join(dir, 'tcb.json');
    writeFileSync(notJson, 'tcbInfo');
    writeFileSync(noChain, JSON.stringify({ body: '{}' }));
    for (const f of [notJson, noChain, fixture('tdx-spr-quote.dat')]) assert.throws(() => readTcbFile(f), /is not an Intel TCB list as orrery keeps it; copy ~\/\.orrery\/tcb\/tdx-<fmspc>\.json/);
    assert.throws(() => readCrlFiles([fixture('intel-root.crl'), fixture('tdx-spr-quote.dat')]), /tdx-spr-quote\.dat is not a revocation list \(DER\); copy ~\/\.orrery\/crl/);
    assert.throws(() => readCrlFiles([join(dir, 'missing.crl')]), /missing\.crl is not a revocation list/);
  });
});

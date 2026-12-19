import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { keepReport, readReport, type KeptReport } from '../src/router/reports.ts';
import { PROOF, PROOF_DIR, PROOF_NOTE } from '../../web/src/lib/private-proof.ts';

// The private inference page says where a router keeps the proof behind its sealed answers and how to read it back.
// The folder, the way reports are kept and each command are held to the router's own code and help.
describe('the private inference page on keeping the proof', () => {
  const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
  const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
  const does = (cmd: string) => PROOF.find((r) => r.cmd === cmd)!.does;

  it('names the folder the router keeps reports in', () => {
    assert.match(server, /keepReport\(home\('router', 'reports'\), kept\)/);
    assert.match(cli, /they are in ~\/\.orrery\/router\/reports\/<sha256>\.json/);
    assert.equal(PROOF_DIR, '~/.orrery/router/reports');
  });

  it('keeps one file per report, named by its sha-256, and never writes over it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-proof-'));
    try {
      const report = Buffer.from('a hardware report').toString('base64');
      const sha = createHash('sha256').update(Buffer.from(report, 'base64')).digest('hex');
      const k: KeptReport = { sha256: sha, kind: 'AMD SEV-SNP', image: 'ab', enclaveKey: 'cd', node: 'n', provider: 'p', verdict: 'verified', firstSealedAt: '2026-12-19T00:00:00Z', report };
      assert.equal(keepReport(dir, k), true);
      assert.equal(keepReport(dir, { ...k, verdict: 'later' }), false);
      assert.deepEqual(readdirSync(dir), [`${sha}.json`]);
      assert.equal(readReport(dir, sha)!.verdict, 'verified');
      assert.equal(keepReport(dir, { ...k, sha256: 'f'.repeat(64) }), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    assert.match(PROOF_NOTE, /named by its sha-256/);
    assert.match(PROOF_NOTE, /never written over/);
  });

  it('says what each command does, as its help does', () => {
    assert.match(cli, /sealed \[--task <name>\] \[--since 30d\] \[--json\] {3}every private answer your router paid for, or one job's: the enclave it verified, the image, the verdict/);
    assert.match(does('orrery sealed'), /^every private answer your router paid for: the enclave it verified, the image, the verdict$/);
    assert.match(cli, /checked again from the file your router kept, with the answers each covers; exits 1 when one does not check out/);
    assert.match(does('orrery sealed --verify'), /checked again from the file your router kept, with the answers each covers\. It exits 1 when one does not check out/);
    assert.match(cli, /\| --kept <file> {3}audit a private node/);
    assert.match(cli, /no router, node or attestation service was asked/);
    assert.match(does('orrery enclave verify --kept <file>'), /No router, node or attestation service is asked/);
  });

  it('shows the note and the commands on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /Keep the proof/);
    assert.match(page, /\{PROOF_NOTE\}/);
    assert.match(page, /PROOF\.map/);
  });
});

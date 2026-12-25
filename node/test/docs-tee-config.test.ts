import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { parseTdxQuote, tdxClaim } from '../src/tee/tdx.ts';
import { parseSnpReport, snpClaim } from '../src/tee/snp.ts';
import { TEE_ROWS } from '../../web/src/lib/docs-tee-config.ts';

// The docs list the provider.json settings that put a node in an enclave. Each row is held to what the node reads.
describe('the docs on putting a node in an enclave', () => {
  const nodeTs = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
  const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
  const row = (key: string) => TEE_ROWS.find((r) => r.key === key)!.does;

  it('names the modes and files the node takes', () => {
    assert.match(nodeTs, /\{ mode: 'dev'; kind\?: number \} \| \{ mode: 'snp'; report: string; vcek: string \} \| \{ mode: 'tdx'; quote: string \}/);
    assert.deepEqual(TEE_ROWS.map((r) => r.key), ['tee.mode', 'tee.report / tee.vcek', 'tee.quote', 'tee.source / tee.build']);
    assert.match(row('tee.mode'), /^snp on an AMD SEV-SNP VM, tdx on an Intel TDX VM/);
  });

  it('keeps the enclave key where it says, and says dev is never verified as the node\'s own report does', () => {
    assert.match(nodeTs, /const keyPath = `\$\{this\.dir\}\/enclave\.key`;/);
    assert.match(nodeTs, /routers must not treat it as verified/);
    assert.match(row('tee.mode'), /enclave\.key/);
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.match(cli, /provider attest {2}--config provider\.json {3}post the enclave claim/);
  });

  it('refuses a real report or quote made for another key, and takes one made for this key', () => {
    const quote = fx('tdx-spr-quote.dat');
    assert.throws(() => tdxClaim(quote, randomBytes(32)), /was not made for this node's encryption key/);
    assert.equal(tdxClaim(quote, Buffer.from(parseTdxQuote(quote).reportData.subarray(0, 32))).measurement.length, 48);
    const report = fx('snp-milan-report.bin');
    assert.throws(() => snpClaim(report, randomBytes(32)), /was not made for this node's encryption key/);
    assert.equal(snpClaim(report, Buffer.from(parseSnpReport(report).reportData.subarray(0, 32))).debug, true);
  });

  it('stops the node at start on a VM launched with debugging allowed', () => {
    assert.match(nodeTs, /if \(debug\) throw new Error\('this VM was launched with debugging allowed; routers refuse it\. Launch it with the debug policy bit off\.'\);/);
    assert.match(nodeTs, /if \(debug\) throw new Error\('this VM was launched with debugging allowed; routers refuse it\.'\);/);
    assert.match(row('tee.report / tee.vcek'), /debugging allowed, stops the node at start/);
  });

  it('shows the rows in the provider.json table, beside the other enclave settings', () => {
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    const start = docs.indexOf('<td><code>dataDir</code>');
    assert.ok(start > 0);
    const table = docs.slice(start, docs.indexOf('</tbody>', start));
    assert.match(table, /TEE_ROWS\.map/);
    assert.ok(table.indexOf('TEE_ROWS.map') < table.indexOf('<td><code>tee.renew</code>'));
  });
});

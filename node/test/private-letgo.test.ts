import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { DEFAULT_REFRESH_SECS } from '../src/router/server.ts';
import { CRL_MAX_AGE_MS } from '../src/tee/crl.ts';
import { TCB_MAX_AGE_MS } from '../src/tee/tcb.ts';
import { claimLapsedLine } from '../src/router/enclaves.ts';
import { enclaveKeyMovedLine } from '../src/router/enclave-moved.ts';
import { privateChangeLines, type EnclaveAtStart } from '../src/router/private-start.ts';
import { BETWEEN_READS, LAST_ONE, LET_GO, LIST_HOURS, REFRESH_SECS } from '../../web/src/lib/private-letgo.ts';

// The private inference page says how fast a router lets go of a node that stops passing, and what it logs. Both are
// held here to the router itself: its defaults and the lines it writes.
const vault: EnclaveAtStart = { address: 'Vault111', name: 'Vault Nine', models: ['llama-3.3-70b'], tee: { verified: true } };
const left = (after: EnclaveAtStart[]) => privateChangeLines([vault], after);

describe('the private inference page on how fast a router lets go', () => {
  it('gives the router\'s own defaults: the map read and the chip makers\' lists', () => {
    assert.equal(REFRESH_SECS, DEFAULT_REFRESH_SECS);
    assert.equal(LIST_HOURS * 3_600_000, CRL_MAX_AGE_MS);
    assert.equal(LIST_HOURS * 3_600_000, TCB_MAX_AGE_MS);
    assert.match(readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8'), /refreshSecs: Number\(flag\('refresh', String\(DEFAULT_REFRESH_SECS\)\)\)/);
  });

  it('quotes the lines the router writes, word for word', () => {
    const says = LET_GO.map((r) => r.says);
    assert.equal(says[0], claimLapsedLine('Vault Nine', '2026-12-18T09:00:00.000Z'));
    assert.equal(says[1], left([])[0]);
    assert.equal(says[2], left([{ ...vault, tee: { verified: false, reason: 'report names another key' } }])[0]);
    assert.equal(says[4], left([{ ...vault, tee: { verified: false, reason: "AMD has revoked a certificate in this chip's chain" } }])[0]);
    assert.equal(LAST_ONE, left([])[1]);
    assert.ok(readFileSync(new URL('../src/tee/snp.ts', import.meta.url), 'utf8').includes("AMD has revoked a certificate in this chip\\'s chain"));
  });

  it('gives the two that come between reads of the map as the router does them', () => {
    const registry = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    const row = (start: string) => {
      const r = LET_GO.find((x) => x.when.startsWith(start));
      assert.ok(r, `no row for ${start}`);
      return r!;
    };
    assert.match(registry, /usable\(\): ProviderEntry\[\] \{\n    this\.lapseClaims\(\);/);
    assert.match(registry, /if \(!e\.tee\?\.verified \|\| typeof e\.account\.teeExpiresAt !== 'bigint' \|\| at < e\.account\.teeExpiresAt\) continue;/);
    assert.match(server, /if \(cand\.sealed\) \{\n      this\.o\.registry\.lapseClaims\(\);/);
    assert.match(row('The node\u2019s claim on Solana runs out').stops, /^the second it ends: the end is in the claim your router already read, so nothing is read for it$/);
    const key = row('It answers a prompt sealed to it with 409 enclave_key');
    assert.equal(key.says, enclaveKeyMovedLine('Vault Nine'));
    assert.match(key.stops, /^at once, and that prompt goes on to the next enclave your router verified/);
    assert.match(server, /if \(this\.o\.registry\.enclaveKeyMoved\(address\)\) this\.log\(enclaveKeyMovedLine\(/);
    const moved = registry.slice(registry.indexOf('  enclaveKeyMoved(address: string): boolean {'));
    assert.doesNotMatch(moved.slice(0, moved.indexOf('\n  }\n')), /getAccountInfo|connection|fetch/);
    assert.match(BETWEEN_READS, /^Only two of these come between reads of the map: a claim that runs out, .* and a 409 enclave_key from the node itself\. Neither reads the chain\./);
    assert.equal(LET_GO.filter((r) => !r.stops.startsWith('at its next read of the map') && !r.stops.startsWith('once')).length, 2);
  });

  it('shows them on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /When a node stops passing/);
    assert.match(page, /LET_GO\.map/);
    assert.match(page, /\{BETWEEN_READS\}/);
    assert.doesNotMatch(page, /Between reads, nothing is logged\.<\/p>/);
  });
});

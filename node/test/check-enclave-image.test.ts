import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { enclaveImageCheckLine, renderCheck } from '../src/provider/check.ts';

// provider check names the enclave image routers see on the node's claim, cut the way a sealed answer gives it in
// x-orrery-enclave-image, so a provider can tell clients the exact value that holds a request to this build.
const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
const check = readFileSync(new URL('../src/provider/check.ts', import.meta.url), 'utf8');
const measurement = Buffer.from('5c'.repeat(16) + 'e0'.repeat(32), 'hex');
const tee = { mode: 'snp' };

describe('provider check enclave image line', () => {
  it('prints the first 32 hex of the measurement on chain, the value a sealed answer carries', () => {
    const line = enclaveImageCheckLine({ tee }, { teeKind: 1, teeMeasurement: measurement });
    assert.deepEqual(line, { ok: true, what: 'enclave image', detail: `${'5c'.repeat(16)}: every sealed answer from this node names it in x-orrery-enclave-image, and a client that sends it back on a request is held to this build` });
    assert.match(server, /image: Buffer\.from\(cand\.entry\.account\.teeMeasurement\)\.toString\('hex'\)\.slice\(0, 32\)/);
    assert.match(renderCheck('Vault Nine', [line!]), /enclave image  5c5c/);
  });

  it('says nothing without an enclave in provider.json, a claim on chain or a measurement on it', () => {
    assert.equal(enclaveImageCheckLine({ tee: null }, { teeKind: 1, teeMeasurement: measurement }), null);
    assert.equal(enclaveImageCheckLine({ tee }, null), null);
    assert.equal(enclaveImageCheckLine({ tee }, { teeKind: 0, teeMeasurement: measurement }), null);
    assert.equal(enclaveImageCheckLine({ tee }, { teeKind: 1, teeMeasurement: new Uint8Array(48) }), null);
  });

  it('comes right after the claim line, from the listing the check already read', () => {
    const at = check.indexOf('  const image = enclaveImageCheckLine(cfg, acct);');
    assert.ok(at > check.indexOf('  if (claim) out.push(claim);') && at < check.indexOf('  const renew = renewCheckLine(cfg);'));
  });
});

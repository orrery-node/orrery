import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { privateStartLines } from '../src/router/private-start.ts';

const plain = { name: 'Plain Rack', models: ['llama-3.3-70b'], tee: null };

describe('what a router says about private inference when it starts', () => {
  it('names the enclaves it verified and the models it can seal to them, and each one it refused with why', () => {
    const lines = privateStartLines([
      plain,
      { name: 'Vault Nine', models: ['qwen3-32b', 'llama-3.3-70b'], tee: { verified: true } },
      { name: 'Larkspur', models: ['qwen3-32b'], tee: { verified: false, reason: 'attestation expired' } },
    ]);
    assert.deepEqual(lines, [
      'private inference: 1 of 2 enclave nodes verified on this machine (Vault Nine), sealing 2 models: llama-3.3-70b, qwen3-32b',
      '  refused Larkspur: attestation expired',
    ]);
  });

  it('says when no enclave passed, and when no node claims one at all', () => {
    assert.deepEqual(privateStartLines([plain, { name: 'Vault Nine', models: ['qwen3-32b'], tee: { verified: false, reason: 'image not on your allow list' } }]), [
      'private inference: none of the 1 enclave node on chain passed this router\'s checks, so :private requests are refused until one does',
      '  refused Vault Nine: image not on your allow list',
    ]);
    assert.deepEqual(privateStartLines([plain]), ['private inference: no node on chain claims an enclave yet, so :private requests are refused until one does']);
  });

  it('shortens long lists of models and refused nodes', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ name: `Node ${i}`, models: [`m-${i}`], tee: { verified: false, reason: 'dev report, not hardware' } }));
    const lines = privateStartLines([{ name: 'Vault Nine', models: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], tee: { verified: true } }, ...many]);
    assert.equal(lines[0], 'private inference: 1 of 9 enclave nodes verified on this machine (Vault Nine), sealing 8 models: a, b, c, d, e, f and 2 more');
    assert.equal(lines.length, 7);
    assert.equal(lines[6], '  and 3 more refused; orrery enclaves lists them all');
  });
});

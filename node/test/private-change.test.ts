import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { privateChangeLines, type EnclaveAtStart } from '../src/router/private-start.ts';

// A running router says when private inference changes between two refreshes of the map: a node that starts or stops
// passing its checks, and where that leaves :private.
const vault: EnclaveAtStart = { address: 'Vault111', name: 'Vault Nine', models: ['llama-3.3-70b', 'qwen3-32b'], tee: { verified: true } };
const lark: EnclaveAtStart = { address: 'Lark111', name: 'Larkspur', models: ['gpt-oss-120b'], tee: { verified: true } };
const iron: EnclaveAtStart = { address: 'Iron111', name: 'Ironbridge Compute', models: ['llama-3.3-70b'], tee: null };
const refused = (e: EnclaveAtStart, reason: string): EnclaveAtStart => ({ ...e, tee: { verified: false, reason } });

describe('what a running router says when private inference changes', () => {
  it('says nothing when the same enclaves pass', () => {
    assert.deepEqual(privateChangeLines([vault, lark, iron], [vault, lark, iron]), []);
    assert.deepEqual(privateChangeLines([iron], [iron]), []);
  });

  it('says a node that starts passing, then what :private can reach now', () => {
    assert.deepEqual(privateChangeLines([vault, refused(lark, 'image not on your list'), iron], [vault, lark, iron]), [
      "private inference: Larkspur passed this router's checks, so :private requests for its 1 model can be sealed to it",
      'private inference: now 2 enclave nodes verified (Larkspur, Vault Nine), sealing 3 models: gpt-oss-120b, llama-3.3-70b, qwen3-32b',
    ]);
  });

  it('says a node that stops passing with the reason, and when none is left that :private is refused', () => {
    assert.deepEqual(privateChangeLines([vault, iron], [refused(vault, 'chip revoked by AMD'), iron]), [
      "private inference: Vault Nine no longer passes this router's checks (chip revoked by AMD), so nothing more is sealed to it",
      "private inference: no enclave passes this router's checks now, so :private requests are refused until one does",
    ]);
  });

  it('says a node that left the chain or stopped claiming an enclave', () => {
    assert.deepEqual(privateChangeLines([vault, lark], [vault]).slice(0, 1), ["private inference: Larkspur no longer passes this router's checks (it is no longer listed on chain), so nothing more is sealed to it"]);
    assert.deepEqual(privateChangeLines([vault, lark], [vault, { ...lark, tee: null }]).slice(0, 1), ["private inference: Larkspur no longer passes this router's checks (it no longer claims an enclave), so nothing more is sealed to it"]);
  });

  it('leaves a claim that ran out to the line the router says the second it happens, but still says where :private stands', () => {
    assert.deepEqual(privateChangeLines([vault, lark], [vault, refused(lark, 'attestation expired')]), [
      'private inference: now 1 enclave node verified (Vault Nine), sealing 2 models: llama-3.3-70b, qwen3-32b',
    ]);
  });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notSealedToEnclave, resentSealedLine, SEALED_ONLY_LINE, SEALED_ONLY_REFUSAL, sealedOnlyLog } from '../src/provider/sealed-only.ts';

test('a sealed-only enclave node serves only what was sealed to its enclave key', () => {
  assert.equal(notSealedToEnclave({ sealedOnly: true, enclave: true, sealed: true, wired: false }), null);
  assert.equal(notSealedToEnclave({ sealedOnly: true, enclave: true, sealed: true, wired: true }), 'wire');
  assert.equal(notSealedToEnclave({ sealedOnly: true, enclave: true, sealed: false, wired: false }), 'plain');
});

test('without sealedOnly, or without an enclave to seal to, nothing is refused for how it came', () => {
  for (const sealed of [true, false])
    for (const wired of [true, false]) {
      assert.equal(notSealedToEnclave({ enclave: true, sealed, wired }), null);
      assert.equal(notSealedToEnclave({ sealedOnly: false, enclave: true, sealed, wired }), null);
      assert.equal(notSealedToEnclave({ sealedOnly: true, enclave: false, sealed, wired }), null);
    }
});

test('the refusal, the start line and the log lines say what is refused and how to ask instead', () => {
  assert.match(SEALED_ONLY_REFUSAL, /^this node answers only requests sealed to the enclave key its hardware report names/);
  assert.match(SEALED_ONLY_REFUSAL, /:private \(or x-orrery-route: privacy\)/);
  assert.match(SEALED_ONLY_LINE, /^sealed only: /);
  assert.equal(sealedOnlyLog('plain'), 'refused a request in the clear (sealed only)');
  assert.equal(sealedOnlyLog('wire'), 'refused a request sealed to the node key and not the enclave (sealed only)');
  assert.equal(resentSealedLine('Vault Nine', 'qwen3-32b'), 'Vault Nine answers only requests sealed to its enclave: sent the qwen3-32b request again, sealed to the enclave this router verified');
});

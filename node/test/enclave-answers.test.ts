import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { enclaveAnswersSentence } from '../src/provider/sealed-only.ts';

describe('orrery provider status on a node in an enclave', () => {
  it('says how much of its work since start came sealed to the enclave key, and how the rest came', () => {
    assert.equal(enclaveAnswersSentence({ enclave: 412, wire: 790, plain: 2 }),
      '412 of 1,204 answers since start came sealed to the enclave key, as a :private request does; 790 sealed to the node key only, 2 in the clear (with tee.sealedOnly in provider.json, only the first kind is answered)');
    assert.equal(enclaveAnswersSentence({ enclave: 3, wire: 0, plain: 0 }), '3 of 3 answers since start came sealed to the enclave key, as a :private request does');
    assert.equal(enclaveAnswersSentence({ enclave: 0, wire: 1, plain: 0 }),
      '0 of 1 answer since start came sealed to the enclave key, as a :private request does; 1 sealed to the node key only (with tee.sealedOnly in provider.json, only the first kind is answered)');
  });

  it('says nothing has come yet on a node that has answered nothing, and nothing at all outside an enclave', () => {
    assert.equal(enclaveAnswersSentence({ enclave: 0, wire: 0, plain: 0 }), 'no answers since start yet; a :private request comes sealed to the enclave key');
    assert.equal(enclaveAnswersSentence(undefined), null);
    assert.equal(enclaveAnswersSentence(null), null);
  });
});

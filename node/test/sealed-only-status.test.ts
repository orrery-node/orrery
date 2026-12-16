import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sealedOnlyStatusSentence } from '../src/provider/sealed-only.ts';

describe('orrery provider status on a sealed-only node', () => {
  it('says nothing for a node that is not sealed only', () => {
    assert.equal(sealedOnlyStatusSentence(undefined), null);
    assert.equal(sealedOnlyStatusSentence(null), null);
  });

  it('counts the answers sealed to the enclave key, and says when nothing was refused', () => {
    assert.equal(sealedOnlyStatusSentence({ sealed: 0, plain: 0, wire: 0 }), '0 answers sealed to the enclave key since start, nothing refused');
    assert.equal(sealedOnlyStatusSentence({ sealed: 1, plain: 0, wire: 0 }), '1 answer sealed to the enclave key since start, nothing refused');
  });

  it('names what it refused by how it came, and what a router does about it', () => {
    assert.equal(sealedOnlyStatusSentence({ sealed: 1_204, plain: 2, wire: 1 }),
      '1,204 answers sealed to the enclave key since start; refused 3 that came otherwise (2 in the clear, 1 sealed to the node key only): a router that verifies the enclave sends such a request again, sealed, and one that does not gets nothing here');
    assert.match(sealedOnlyStatusSentence({ sealed: 3, plain: 0, wire: 4 })!, /; refused 4 that came otherwise \(4 sealed to the node key only\): /);
    assert.match(sealedOnlyStatusSentence({ sealed: 3, plain: 1, wire: 0 })!, /; refused 1 that came otherwise \(1 in the clear\): /);
  });
});

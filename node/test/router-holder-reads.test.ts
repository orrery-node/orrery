import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderReadsSentence } from '../src/router/console.ts';

describe("the router console's sentence on what holder prices and checks read on chain", () => {
  it('says the supply reads, the wallet reads and the wallets kept', () => {
    assert.equal(holderReadsSentence({ holderReads: { supply: 3, wallets: 41, kept: 41 } }),
      'For $OREY holder prices and checks, this router has read the supply 3 times and 41 wallets on chain since it started, and keeps 41 wallets in memory.');
    assert.equal(holderReadsSentence({ holderReads: { supply: 1, wallets: 1, kept: 1 } }),
      'For $OREY holder prices and checks, this router has read the supply 1 time and 1 wallet on chain since it started, and keeps 1 wallet in memory.');
    assert.equal(holderReadsSentence({ holderReads: { supply: 2, wallets: 5 } }),
      'For $OREY holder prices and checks, this router has read the supply 2 times and 5 wallets on chain since it started.');
  });

  it('says nothing before any read', () => {
    assert.equal(holderReadsSentence({}), '');
    assert.equal(holderReadsSentence({ holderReads: { supply: 0, wallets: 0, kept: 0 } }), '');
  });
});

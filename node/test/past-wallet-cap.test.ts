import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('an answer a holder got past a node\'s cap on requests per wallet', () => {
  it('the router console marks it in its list of requests, with the number other wallets get', async () => {
    const { tripPastCapCap } = await import('../src/router/console.ts');
    assert.equal(tripPastCapCap({ pastCap: 60 }), ' <span class=go>past the 60 a minute it takes from other wallets, for holding $OREY</span>');
    assert.equal(tripPastCapCap({ pastCap: 1_200 }), ' <span class=go>past the 1,200 a minute it takes from other wallets, for holding $OREY</span>');
    assert.equal(tripPastCapCap({}), '');
  });
});

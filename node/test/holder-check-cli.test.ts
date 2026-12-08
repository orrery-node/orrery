import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderCheckText, minShareBpOf } from '../src/router/holdercheck.ts';

describe('orrery holder-check, the check an app uses, tried from the command line', () => {
  it('reads --min as a share of the supply in percent', () => {
    assert.equal(minShareBpOf('1'), 100);
    assert.equal(minShareBpOf('0.5%'), 50);
    assert.equal(minShareBpOf('0.01'), 1);
    assert.equal(minShareBpOf('100'), 10_000);
    for (const bad of ['0', '0.001', '101', 'one', '', '0.015']) assert.equal(minShareBpOf(bad), null, bad);
  });

  it('says what the router answered for this wallet and app, and the two calls an app makes for it', () => {
    const wallet = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
    assert.equal(holderCheckText({ wallet, app: 'notes-app', holder: true, share: '2.00%', needs: '0.01%' }, 'OREY'),
      "notes-app: 9WzD\u2026AWWM holds 2.00% of $OREY's supply, a holder (this check needs 0.01%).\n"
      + "An app gets the same answer with two calls from orrery-node: holderCheckProof(wallet, 'notes-app'), signed by the user's wallet, then checkHolder(routerUrl, proof).");
    assert.ok(holderCheckText({ wallet, app: 'notes-app', holder: false, share: '2.00%', needs: '3%' }, 'OREY').startsWith("notes-app: 9WzD\u2026AWWM holds 2.00% of $OREY's supply, not a holder (this check needs 3%)."));
  });
});

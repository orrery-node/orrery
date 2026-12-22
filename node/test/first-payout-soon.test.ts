import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ProviderNode } from '../src/provider/node.ts';
import { FIRST_PAYOUT_AFTER_MS } from '../src/provider/firstanswer.ts';

type Node = {
  cfg: { redeem?: { everySecs?: number } }; timer: unknown; firstPayoutTimer: unknown; paidOut: boolean; paying: boolean;
  redeemRound: () => Promise<unknown>; burnDue: () => Promise<unknown>; payFirstSoon: () => void; payRound: () => Promise<void>;
};
let rounds = 0, burns = 0;
const node = (o: Partial<Node> = {}): Node => Object.assign(Object.create(ProviderNode.prototype) as Node, {
  cfg: { redeem: { everySecs: 300 } }, timer: 1, firstPayoutTimer: null, paidOut: false, paying: false,
  redeemRound: async () => { rounds += 1; return []; }, burnDue: async () => { burns += 1; return null; }, ...o,
});

describe('the first payout of a node never paid out on chain', () => {
  beforeEach(() => { rounds = 0; burns = 0; mock.timers.enable({ apis: ['setTimeout'] }); });
  afterEach(() => mock.timers.reset());

  it('goes out seconds after the first signed payment, once for the payments right behind it', () => {
    const n = node();
    n.payFirstSoon();
    n.payFirstSoon();
    mock.timers.tick(FIRST_PAYOUT_AFTER_MS - 1);
    assert.equal(rounds, 0);
    n.payFirstSoon();
    mock.timers.tick(1);
    assert.equal(rounds, 1);
    n.payFirstSoon();
    mock.timers.tick(FIRST_PAYOUT_AFTER_MS * 3);
    assert.equal(rounds, 1, 'later payments wait for the rounds');
  });

  it('leaves alone a node already paid out, one whose rounds are set far apart, and one that is not running', () => {
    for (const o of [{ paidOut: true }, { cfg: { redeem: { everySecs: 3_600 } } }, { timer: null }]) node(o).payFirstSoon();
    mock.timers.tick(FIRST_PAYOUT_AFTER_MS * 3);
    assert.equal(rounds, 0);
    node({ cfg: {} }).payFirstSoon();
    mock.timers.tick(FIRST_PAYOUT_AFTER_MS);
    assert.equal(rounds, 1, 'the usual round is a minute');
  });
});

describe('a payout round', () => {
  beforeEach(() => { rounds = 0; burns = 0; });

  it('never runs beside another, so no payment is sent twice', async () => {
    let done!: () => void;
    const n = node({ redeemRound: () => { rounds += 1; return new Promise((r) => { done = () => r([]); }); } });
    const one = n.payRound(), two = n.payRound();
    await two;
    assert.equal(rounds, 1);
    done();
    await one;
    assert.equal(burns, 1);
    const three = n.payRound();
    done();
    await three;
    assert.equal(rounds, 2, 'the next one runs once the first is over');
  });

  it('that fails leaves the way open for the next', async () => {
    const n = node({ redeemRound: async () => { rounds += 1; throw new Error('no answer from the RPC'); } });
    await n.payRound();
    await n.payRound();
    assert.equal(rounds, 2);
    assert.equal(burns, 0);
  });
});

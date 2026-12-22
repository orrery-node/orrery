import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { GENESIS_WEEK, genesisRows, inGenesisWeek, OPERATOR_CAP, paidByDemo, poolShares, TEAM_NODES, type RegEntry } from '../../web/src/lib/genesis-rows.ts';

const now = GENESIS_WEEK.from + 3_600_000;
const node = (address: string, daysAgo: number, more: Partial<RegEntry> = {}): RegEntry => ({
  address, manifest: { name: address.toLowerCase(), region: 'eu', models: [{ id: 'a' }, { id: 'b' }, { id: 'a' }] },
  account: { registeredAt: BigInt(Math.floor((now - daysAgo * 86_400_000) / 1000)), settled: 5n, active: true }, ...more,
});

describe('the Genesis list', () => {
  it('numbers every node in the order it listed on chain, and a node that is off keeps its place', () => {
    const rows = genesisRows([node('C', 1), node(TEAM_NODES[0], 40), node('B', 9, { manifest: null, problem: 'fetch failed' }), node('C', 1)], null, now);
    assert.deepEqual(rows.map((r) => [r.n, r.address, r.live, r.newcomer, r.team]), [[1, TEAM_NODES[0], true, false, true], [2, 'B', false, false, false], [3, 'C', true, true, false]]);
    assert.deepEqual(rows[2].models, ['a', 'b']);
    assert.equal(rows[0].demoUnits, null);
  });

  it('says when a node was last paid from its own account, and nothing before the first time', () => {
    const at = BigInt(Math.floor(now / 1000) - 60);
    const acc = node('C', 1).account;
    const rows = genesisRows([node('C', 1, { account: { ...acc, lastSettledAt: at } }), node('D', 2, { account: { ...acc, lastSettledAt: 0n } }), node('E', 3)], null, now);
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.address, r.lastPaidAt])), { C: Number(at) * 1000, D: null, E: null });
  });

  it('adds up what the demo has signed to a node over its channels', () => {
    const paid = paidByDemo([{ provider: 'C', cumulative: 5n }, { provider: 'B', cumulative: 1n }, { provider: 'C', cumulative: 7n }]);
    assert.deepEqual(genesisRows([node('C', 1), node('D', 2)], paid, now).map((r) => r.demoUnits), ['0', '12']);
  });
});

describe('the Genesis week pool', () => {
  const n = (address: string, wallet: string, demoPaid = 1n, live = true) => ({ address, wallet, demoPaid, live });

  it('is the same for every operator, whatever a node charged or how often it was asked', () => {
    const s = poolShares([n('1', 'a', 1n), n('2', 'b', 900_000n), n('3', 'c'), n('4', 'd'), n('5', 'e')], 1000);
    assert.deepEqual([...s.values()], [200, 200, 200, 200, 200]);
  });

  it('counts an operator once: by wallet, and by the wallets known to be one operator\u2019s', () => {
    const s = poolShares([n('1', 'a'), n('2', 'a'), n('3', 'b'), n('4', 'c')], 1000, [['b', 'c']]);
    assert.deepEqual([...s.keys()], ['a', 'b']);
  });

  it('pays no one more than the cap, and leaves the rest where it is', () => {
    assert.deepEqual([...poolShares([n('1', 'a')], 1000)], [['a', 1000 * OPERATOR_CAP]]);
  });

  it('pays nothing to the team, a node that is off, or one the demo has not paid', () => {
    assert.equal(poolShares([n(TEAM_NODES[0], 'team'), n('2', 'b', 1n, false), n('3', 'c', 0n)], 1000).size, 0);
  });

  it('asks for no payout on chain on the page: a node past its first payout may not reach its floor within the week', () => {
    const page = readFileSync(new URL('../../web/src/app/run/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /You are in when the demo has paid your node for an answer this week/);
    assert.doesNotMatch(page, /redeemed a payment from the demo/);
  });
});

it('in Genesis week the demo owes every node outside the team a question, and before and after it none', () => {
  assert.equal(inGenesisWeek('old-node', now), true);
  assert.equal(inGenesisWeek(TEAM_NODES[0], now), false, 'the team runs this one');
  assert.equal(inGenesisWeek('old-node', GENESIS_WEEK.from - 1), false);
  assert.equal(inGenesisWeek('old-node', GENESIS_WEEK.to), false);
});

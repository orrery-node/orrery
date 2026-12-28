import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { GENESIS_WEEK, genesisRows, inGenesisWeek, nextShare, OPERATOR_CAP, paidByDemo, place, poolNow, poolShares, TEAM_NODES, timeLeft, weekOffer, type RegEntry, GENESIS_SHARED, weekStage } from '../../web/src/lib/genesis-rows.ts';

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

describe('when Genesis week is over', () => {
  const page = readFileSync(new URL('../../web/src/app/run/page.tsx', import.meta.url), 'utf8');
  const sent = [{ address: 'A', name: 'a', tokens: 5, signature: 's' }];

  it('closes on the minute, and is shared out only once the transfers are written down', () => {
    assert.equal(weekStage(GENESIS_WEEK.from - 1, []), 'before');
    assert.equal(weekStage(GENESIS_WEEK.to - 1, sent), 'open');
    assert.equal(weekStage(GENESIS_WEEK.to, []), 'closed');
    assert.equal(weekStage(GENESIS_WEEK.to, sent), 'sent');
  });

  it('offers nobody a share that can no longer be had', () => {
    const open = page.slice(page.indexOf('{POOL_OPEN && !ended && (')), over = page.slice(page.indexOf('{POOL_OPEN && ended && ('), page.indexOf('{POOL_OPEN && !ended && ('));
    assert.ok(over.length > 400 && open.length > 400);
    assert.match(open, /You are in when the demo has paid your node/);
    assert.doesNotMatch(over, /You are in|would get|this week|If the week ended/);
    assert.match(page, /POOL_OPEN && !ended && g\.pool\.tokens !== null && <span>Genesis pool/);
  });

  it('writes down equal shares, one to an operator, none to the team, each with its transfer', () => {
    assert.equal(new Set(GENESIS_SHARED.map((x) => x.address)).size, GENESIS_SHARED.length);
    assert.equal(new Set(GENESIS_SHARED.map((x) => x.signature)).size, GENESIS_SHARED.length);
    assert.ok(new Set(GENESIS_SHARED.map((x) => x.tokens)).size <= 1);
    for (const x of GENESIS_SHARED) {
      assert.ok(!TEAM_NODES.includes(x.address), x.name);
      assert.match(x.signature, /^[1-9A-HJ-NP-Za-km-z]{86,88}$/);
    }
  });
});

describe('where a node stands in Genesis week, as /run says it', () => {
  const r = (address: string, demoUnits: string | null, live = true, team = false) => ({ ...genesisRows([node(address, 1)], null, now)[0], demoUnits, live, team });

  it('is in once the demo has paid it and while it answers, and otherwise says what is left', () => {
    assert.deepEqual(place(r('A', '12'), now), { in: true, text: 'in the Genesis pool' });
    assert.deepEqual(place(r('A', '0'), now), { in: false, text: 'in the Genesis pool once the demo has paid it for an answer' });
    assert.deepEqual(place(r('A', '12', false), now), { in: false, text: 'back in the Genesis pool when it answers again' });
    assert.deepEqual(place(r('A', '0', false), now), { in: false, text: 'in the Genesis pool once it answers the demo' });
  });

  it('says nothing about the team\u2019s nodes, outside the week, or when the demo\u2019s record was not read', () => {
    assert.equal(place(r('A', '12', true, true), now), null);
    assert.equal(place(r('A', '12'), GENESIS_WEEK.from - 1), null);
    assert.equal(place(r('A', '12'), GENESIS_WEEK.to), null);
    assert.equal(place(r('A', null), now), null);
  });

  it('says what each would get if the week ended now, by the split the pool is paid with', () => {
    const team = { ...r(TEAM_NODES[0], '99', true, true) };
    const pool = 3_000_000;
    assert.deepEqual(poolNow([team, r('A', '0')], pool, now), { operators: 0, each: 750_000 });
    assert.deepEqual(poolNow([team, r('A', '5'), r('B', '5', false)], pool, now), { operators: 1, each: 750_000 });
    const four = ['A', 'B', 'C', 'D'].map((k) => r(k, '5'));
    assert.deepEqual(poolNow(four, pool, now), { operators: 4, each: 750_000 });
    assert.deepEqual(poolNow([...four, r('E', '5')], pool, now), { operators: 5, each: 600_000 });
    const paid = poolShares([...four, r('E', '5')].map((x) => ({ address: x.address, wallet: x.address, demoPaid: BigInt(x.demoUnits!), live: x.live })), pool);
    assert.equal(poolNow([...four, r('E', '5')], pool, now)!.each, paid.get('A'));
  });

  it('says what one more operator would get, and how many can come in before that gets smaller', () => {
    const team = { ...r(TEAM_NODES[0], '5'), team: true }, pool = 3_000_000, off = r('Z', '5', false), four = ['A', 'B', 'C', 'D'].map((k) => r(k, '5'));
    assert.deepEqual(nextShare([team], pool, now), { each: 750_000, before: 4 });
    assert.deepEqual(nextShare([team, four[0], off, r('Y', '0')], pool, now), { each: 750_000, before: 3 }, 'a node that is off or was never paid is not in');
    assert.deepEqual(nextShare(four.slice(0, 3), pool, now), { each: 750_000, before: 1 });
    assert.deepEqual(nextShare(four, pool, now), { each: 600_000, before: 0 }, 'a fifth makes every share smaller');
    for (let n = 0; n < 7; n++) {
      const rows = Array.from({ length: n }, (_, i) => r(`N${i}`, '5'));
      assert.equal(nextShare(rows, pool, now)!.each, poolNow([...rows, r('NEW', '5')], pool, now)!.each, `the same as the pool gives once it is in, with ${n} there`);
    }
    assert.equal(nextShare([r('A', '5')], null, now), null);
    assert.equal(nextShare([r('A', '5')], pool, GENESIS_WEEK.to), null);
  });

  it('offers a newcomer on the home page the most one share can be, and takes it down before a kept page can outlive the week', () => {
    assert.equal(weekOffer(3_000_000, now), 750_000);
    for (const rows of [0, 1, 3, 9]) assert.ok(weekOffer(3_000_000, now)! >= Math.min(750_000, 3_000_000 / (rows + 1)), 'never less than what the split pays');
    assert.equal(weekOffer(3_000_000, GENESIS_WEEK.to - 1), 750_000);
    assert.equal(weekOffer(3_000_000, GENESIS_WEEK.to - 1_800_000, 1_800_000), null);
    for (const t of [GENESIS_WEEK.from - 1, GENESIS_WEEK.to]) assert.equal(weekOffer(3_000_000, t), null);
    for (const none of [null, 0]) assert.equal(weekOffer(none, now), null, 'no number that was not read');
    const home = readFileSync(new URL('../../web/src/app/page.tsx', import.meta.url), 'utf8');
    assert.match(home, /weekOffer\(tokens, Date\.now\(\), revalidate \* 1000\)/);
    assert.match(home, /\{offer \? <span>Run a node<span className="hero__by"> by .+, get up to .+<\/span> : 'Run a node, get paid'\}/);
  });

  it('says how long there is to get in, never more than there is, and nothing outside the week', () => {
    const h = 3_600_000, left = (ms: number) => timeLeft(GENESIS_WEEK.to - ms);
    assert.deepEqual([48 * h, 48 * h - 1, 30 * h, 2 * h, 2 * h - 1, h, h - 1, 1].map(left), ['2 days left', '47 hours left', '30 hours left', '2 hours left', '1 hour left', '1 hour left', 'under an hour left', 'under an hour left']);
    assert.equal(timeLeft(GENESIS_WEEK.from), '7 days left');
    for (const t of [GENESIS_WEEK.from - 1, GENESIS_WEEK.to]) assert.equal(timeLeft(t), null);
  });

  it('gives no number it could not work out: no pool read, no record of the demo\u2019s, or outside the week', () => {
    assert.equal(poolNow([r('A', '5')], null, now), null);
    assert.equal(poolNow([r('A', '5')], 0, now), null);
    assert.equal(poolNow([r('A', null)], 3_000_000, now), null);
    assert.equal(poolNow([r('A', '5')], 3_000_000, GENESIS_WEEK.to), null);
  });
});

it('in Genesis week the demo owes every node outside the team a question, and before and after it none', () => {
  assert.equal(inGenesisWeek('old-node', now), true);
  assert.equal(inGenesisWeek(TEAM_NODES[0], now), false, 'the team runs this one');
  assert.equal(inGenesisWeek('old-node', GENESIS_WEEK.from - 1), false);
  assert.equal(inGenesisWeek('old-node', GENESIS_WEEK.to), false);
});

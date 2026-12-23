import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GENESIS_WEEK, genesisRows, TEAM_NODES, type RegEntry } from '../../web/src/lib/genesis-rows.ts';
import { monitorAnswer, standing } from '../../web/src/lib/standing.ts';

const now = GENESIS_WEEK.from + 3_600_000, asked = now - 600_000, POOL = 3_000_000;
const entry = (address: string, more: Partial<RegEntry> = {}, active = true): RegEntry =>
  ({ address, manifest: { name: `Node ${address}`, models: [{ id: 'llama-3.1-8b' }] }, problem: null, checkedAt: asked, account: { registeredAt: 1n, settled: 0n, active }, ...more });
const off = { manifest: null, problem: 'fetch failed' };
const at = (entries: RegEntry[], paid: [string, bigint][], address: string, ms = now) => standing(genesisRows(entries, new Map(paid), ms), address, POOL, ms);

describe('where one node stands', () => {
  it('says that it is on, when it was asked, and what its share is as things stand', () => {
    assert.deepEqual(at([entry('A'), entry('B')], [['A', 40n]], 'A'), {
      name: 'Node A', state: 'on', checkedAt: asked, pool: { in: true, text: 'in the Genesis pool', each: 750_000, until: GENESIS_WEEK.to },
    });
  });

  it('gives a node that is not in yet the share it would get, with what is left to do', () => {
    const five = ['A', 'B', 'C', 'D', 'E'], s = at(five.map((a) => entry(a)), five.slice(0, 4).map((a) => [a, 1n]), 'E')!;
    assert.deepEqual(s.pool, { in: false, text: 'in the Genesis pool once the demo has paid it for an answer', each: 600_000, until: GENESIS_WEEK.to }, 'the fifth gets a fifth');
    assert.equal(at([entry('A', off)], [['A', 5n]], 'A')!.pool!.text, 'back in the Genesis pool when it answers again');
  });

  it('tells a node that is off from one its operator took off the network', () => {
    assert.equal(at([entry('A', off)], [], 'A')!.state, 'off');
    assert.equal(at([entry('A', { unansweredAt: asked })], [], 'A')!.state, 'off');
    const left = at([entry('A', {}, false)], [['A', 5n]], 'A')!;
    assert.deepEqual([left.state, left.pool], ['closed', null]);
  });

  it('has no pool to speak of for the team\u2019s nodes or once the week is over, and nothing for an address that lists no node', () => {
    assert.equal(at([entry(TEAM_NODES[0])], [[TEAM_NODES[0], 5n]], TEAM_NODES[0])!.pool, null);
    assert.equal(at([entry('A')], [['A', 5n]], 'A', GENESIS_WEEK.to)!.pool, null);
    assert.equal(at([entry('A')], [], 'Z'), null);
  });
});

describe('the address an uptime monitor is given', () => {
  const says = (entries: RegEntry[], address: string) => monitorAnswer(at(entries, [['A', 5n]], address), true);

  it('answers 200 while the node is on and 503 while it is off', () => {
    assert.deepEqual(says([entry('A')], 'A'), { status: 200, body: { name: 'Node A', on: true, checkedAt: new Date(asked).toISOString(), genesis: { in: true, orey: 750_000, until: '2026-12-29T13:00:00.000Z' } } });
    const down = says([entry('A', off)], 'A');
    assert.deepEqual([down.status, down.body.on], [503, false]);
  });

  it('tells a closed listing and an unknown address apart from a node that is off', () => {
    assert.equal(says([entry('A', {}, false)], 'A').status, 410);
    assert.equal(says([entry('A')], 'Z').status, 404);
  });

  it('wakes nobody when the list itself could not be read', () => {
    const { status, body } = monitorAnswer(null, false);
    assert.deepEqual([status, body.on], [200, null]);
  });
});

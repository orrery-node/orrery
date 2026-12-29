import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GENESIS_WEEK, genesisRows, TEAM_NODES, type RegEntry } from '../../web/src/lib/genesis-rows.ts';
import { readFileSync } from 'node:fs';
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

describe('a node that is up while the model behind it is not', () => {
  const two = entry('A', { manifest: { name: 'Node A', models: [{ id: 'one' }, { id: 'two' }] } }), rows = (e: RegEntry) => genesisRows([e], new Map([['A', 5n]]), now), since = now - 7_200_000;
  const said = (away: { model: string; since: number }[], e = two) => standing(rows(e), 'A', POOL, now, away)!;

  it('says with which of its models, since when, and whether that is all of them', () => {
    assert.deepEqual(said([{ model: 'two', since }]).turned, { models: ['two'], all: false, since });
    assert.deepEqual(said([{ model: 'one', since: since + 60_000 }, { model: 'two', since }]).turned, { models: ['one', 'two'], all: true, since });
    assert.equal(said([{ model: 'one', since }, { model: 'two', since }]).state, 'on', 'the node itself is there');
    assert.ok(!('turned' in said([])) && !('turned' in said([{ model: 'no longer listed', since }])) && !('turned' in said([{ model: 'one', since }], entry('A', off))), 'nothing to say, or it is off anyway');
  });

  it('wakes its owner when no question gets an answer, and not while one model still answers', () => {
    const all = monitorAnswer(said([{ model: 'one', since }, { model: 'two', since }]), true), one = monitorAnswer(said([{ model: 'one', since }]), true);
    assert.deepEqual([all.status, all.body.on, all.body.turnedAway], [503, true, { models: ['one', 'two'], all: true, since: new Date(since).toISOString() }]);
    assert.deepEqual([one.status, one.body.turnedAway], [200, { models: ['one'], all: false, since: new Date(since).toISOString() }]);
  });

  it('is told on its page and on /run from the same record, and no visitor is counted on it', () => {
    const src = (f: string) => readFileSync(new URL(`../../web/src/app/${f}`, import.meta.url), 'utf8'), page = src('address/[wallet]/page.tsx'), run = src('run/page.tsx');
    assert.match(page, /g\.away\.get\(address\)\)/);
    assert.match(src('api/node/[address]/route.ts'), /g\.away\.get\(address!\)\)/);
    assert.match(page, /has turned every one away\. So this site sends nobody to it/);
    assert.match(run, /const up = g\.rows\.filter\(\(r\) => r\.live && !mute\(r\)\)\.length;/);
    assert.match(run, /\{mute\(r\) && <span className="runp__off">its model is not answering right now<\/span>\}/);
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

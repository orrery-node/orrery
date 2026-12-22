import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Carry } from '../src/provider/carry.ts';
import { couldLend, joinedLines, lendLine, lendProblem, lendSettings } from '../src/provider/join.ts';
import { askDoors } from '../../web/src/lib/doors.ts';
import { doorOf, lending, mayLend, waysIn, type RegEntry } from '../../web/src/lib/genesis-rows.ts';

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), KEY = '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg';

describe('a node lends its address to nodes that have none', () => {
  it('is asked of a node with an address of its own, and of no other', () => {
    assert.ok(couldLend({ publicUrl: 'https://gpu.example.org' }));
    assert.ok(!couldLend({ publicUrl: 'https://gpu.example.org', carry: true }), 'it lends already');
    assert.ok(!couldLend({ publicUrl: `https://gpu.example.org/n/${KEY}`, through: 'https://gpu.example.org' }), 'the address is another node\u2019s');
    assert.ok(!couldLend({ publicUrl: 'http://gpu.example.org' }) && !couldLend({ publicUrl: 'https://192.168.1.20' }) && !couldLend({}));
    assert.ok(couldLend({ publicUrl: 'http://127.0.0.1:7272' }, true));
  });

  it('says what it takes and that it is not paid, after the lines every node gets', () => {
    const said = joinedLines({ listing: KEY, config: 'c', typed: 'npx -y orrery-node', stay: true, lend: true });
    assert.equal(said.length, 3);
    assert.equal(said[2], lendLine('npx -y orrery-node'));
    assert.match(said[2], /npx -y orrery-node join --carry lends it to up to 16 of them, 5 GB a day at most\. .*it pays you nothing/);
    assert.equal(joinedLines({ listing: KEY, config: 'c' }).length, 1);
  });

  it('keeps the limits an operator set, and leaves the rest of the settings alone', () => {
    const c = { publicUrl: 'https://gpu.example.org', name: 'Attic' };
    assert.deepEqual(lendSettings(c, true), { ...c, carry: true });
    assert.deepEqual(lendSettings({ ...c, carry: { nodes: 4 } }, true), { ...c, carry: { nodes: 4 } });
    assert.deepEqual(lendSettings({ ...c, carry: { nodes: 4 } }, false), c);
  });

  it('has nothing to lend without an address', () => {
    assert.equal(lendProblem({ publicUrl: 'https://gpu.example.org' }), null);
    assert.match(lendProblem({})!, /--public-url/);
    assert.match(lendProblem({ publicUrl: 'x', through: 'https://seed.example.org' })!, /reached through seed\.example\.org/);
  });

  it('orrery join --carry stops before anything is made or changed when there is nothing to lend', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-lend-')), at = join(dir, 'provider.json');
    const run = (args: string[]) => new Promise<{ code: number; said: string }>((done) =>
      execFile(process.execPath, ['--import', 'tsx', CLI, 'join', '--config', at, '--rpc', 'http://127.0.0.1:9', ...args], { env: { ...process.env, ORRERY_HOME: dir, HOME: dir } }, (e, out, err) => done({ code: e ? Number(e.code) : 0, said: out + err })));
    try {
      const bare = await run(['--carry']);
      assert.equal(bare.code, 1);
      assert.match(bare.said, /give this one\u2019s with --public-url/);
      const attic = JSON.stringify({ name: 'Attic', through: 'https://seed.example.org' });
      writeFileSync(at, attic);
      const behind = await run(['--carry']);
      assert.equal(behind.code, 1);
      assert.match(behind.said, /this one has none: it is reached through seed\.example\.org/);
      assert.equal(readFileSync(at, 'utf8'), attic);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('/run says who lends an address', () => {
  const node = (address: string, endpoint: string, more: Partial<RegEntry> = {}): RegEntry => ({ address, manifest: { name: `Node ${address}` }, account: { registeredAt: 1n, settled: 0n, active: true, endpoint }, ...more });

  it('asks nodes that are up at an address of their own', () => {
    assert.ok(mayLend(node('A', 'https://a.example.org')));
    assert.ok(!mayLend(node('B', `https://a.example.org/n/${KEY}`)) && !mayLend(node('C', 'https://c.example.org', { problem: 'fetch failed' })) && !mayLend(node('D', '')));
  });

  it('takes the count a node gives, and nothing that is not one', () => {
    assert.deepEqual(doorOf('{"carries":2,"max":16,"room":14}'), { carries: 2, room: 14 });
    for (const bad of ['', 'null', '{}', '{"carries":-1,"room":3}', '{"carries":1,"room":"14"}', '{"carries":1,"room":1e9}', '<html>']) assert.equal(doorOf(bad), null, bad);
  });

  it('names the node another one is reached through, and the room at one that lends', () => {
    const list = [node('A', 'https://a.example.org/'), node('B', `https://a.example.org/n/${KEY}`), node('C', `https://gone.example.org/n/${KEY}/`), node('D', 'https://d.example.org')];
    assert.deepEqual([...waysIn(list, new Map([['A', { carries: 1, room: 15 }]]))], [['A', 'lends its address: room for 15 more'], ['B', 'reached through Node A'], ['C', 'reached through gone.example.org']]);
    assert.equal(waysIn(list, new Map([['A', { carries: 16, room: 0 }]])).get('A'), 'lends its address: full right now');
  });

  it('adds the room up in a sentence, and says nothing while nobody lends', () => {
    assert.equal(lending(new Map()), null);
    assert.equal(lending(new Map([['A', { carries: 1, room: 15 }]])), 'Right now one node lends its address, with room for 15 more.');
    assert.equal(lending(new Map([['A', { carries: 1, room: 15 }], ['B', { carries: 0, room: 16 }]])), 'Right now 2 nodes lend their address, with room for 31 more.');
  });

  const open: { close(): unknown }[] = [];
  after(() => open.forEach((s) => s.close()));
  const serve = async (h: http.RequestListener) => {
    const s = http.createServer(h);
    open.push(s);
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  };

  it('reads the same answer a node gives a computer that looks for a way in', async () => {
    const carry = new Carry({ url: 'https://a.example.org', config: { nodes: 3 }, listedAs: async () => null, log: () => {} });
    const asked: string[] = [];
    const lends = await serve((q, r) => { asked.push(q.url!); r.end(JSON.stringify(carry.room())); });
    const not = await serve((_q, r) => { r.statusCode = 404; r.end('{"carries":1,"room":1}'); });
    try {
      assert.deepEqual([...await askDoors([node('A', `${lends}/`), node('B', not), node('C', 'http://127.0.0.1:1')], { allow: () => true, timeoutMs: 1_000 })], [['A', { carries: 0, room: 3 }]]);
      assert.deepEqual(asked, ['/orrery/door']);
      assert.equal((await askDoors([node('A', lends)])).size, 0, 'an address inside a private network is not asked');
      assert.equal(asked.length, 1);
    } finally {
      carry.close();
    }
  });
});

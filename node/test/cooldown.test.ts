import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearQuoteLine, parseModel, rank, Stats, stripNear } from '../src/router/policy.ts';
import { away, nextWait, patienceFrom } from '../src/router/patience.ts';
import { ChannelUnknown } from '../src/router/channels.ts';
import type { ProviderEntry } from '../src/router/registry.ts';
import type { ModelOffer } from '../src/manifest.ts';

const offerAt = (address: string, input = 100_000) => ({
  entry: { address, account: { bonded: 0n, settled: 0n, redeems: 0n, registeredAt: BigInt(Math.floor(Date.now() / 1000)) }, manifest: null, problem: null, checkedAt: 0, tee: null } as unknown as ProviderEntry,
  offer: { id: 'm', context: 8_000, maxOutput: 1_000, price: { input, output: input * 2 } } as unknown as ModelOffer,
});
const names = (cs: { entry: ProviderEntry }[]) => cs.map((c) => c.entry.address);

test('a cooldown sends requests to another node; when there is no other, the only node is tried again', () => {
  const stats = new Stats();
  const a = offerAt('A'), b = offerAt('B', 200_000);
  stats.fail('A');
  assert.ok(stats.get('A').cooldownUntil > Date.now(), 'the node that failed is cooling down');
  for (const route of ['auto', 'price', 'speed', 'reputation'] as const) {
    assert.deepEqual(names(rank([a, b], route, 100, 100, stats)), ['B'], `${route}: the other node answers while A cools down`);
    assert.deepEqual(names(rank([a], route, 100, 100, stats)), ['A'], `${route}: A is the only node of this model, so it is asked again`);
  }
  stats.fail('B');
  assert.deepEqual(names(rank([a, b], 'price', 100, 100, stats)), ['A', 'B'], 'both cooling down: both are asked, cheapest first');
});

test('a node is rested by the failures it had in a row, and one answer ends that', () => {
  const stats = new Stats(), rest = () => Math.max(0, Math.round((stats.get('A').cooldownUntil - Date.now()) / 1_000)), fails = (n: number) => Array.from({ length: n }, () => { stats.fail('A'); return rest(); });
  assert.deepEqual(fails(7), [15, 30, 60, 120, 240, 240, 240]);
  stats.ok('A', 900);
  assert.equal(rest(), 0, 'it answers, so nobody waits for it any longer');
  assert.deepEqual(names(rank([offerAt('A'), offerAt('B', 200_000)], 'price', 100, 100, stats)), ['A', 'B']);
  assert.deepEqual(fails(2), [15, 30], 'seven failures it has answered since say nothing about this one');
  assert.deepEqual([stats.get('A').ok, stats.get('A').fail], [1, 9], 'its record still has all of them');
  stats.fail('A', 'm');
  assert.equal(rest(), 30, 'a model turned away is that model\u2019s own');
});

test('a model its node\u2019s model server turned away is rested by itself, and the node goes on with its other one', () => {
  const stats = new Stats(), a = offerAt('A'), b = offerAt('B', 200_000), other = { ...a, offer: { ...a.offer, id: 'other' } };
  stats.fail('A', 'm');
  assert.deepEqual([stats.get('A').fail, stats.get('A').cooldownUntil], [1, 0], 'it counts, and the node is not cooling down');
  assert.deepEqual(names(rank([a, b], 'price', 100, 100, stats)), ['B']);
  assert.deepEqual(names(rank([other, { ...b, offer: { ...b.offer, id: 'other' } }], 'price', 100, 100, stats))[0], 'A', 'the model it does answer with');
  assert.deepEqual(names(rank([a], 'price', 100, 100, stats)), ['A'], 'with nobody else to ask it is asked again');
  const rest = () => Math.round((stats.turnedUntil('A', 'm') - Date.now()) / 1_000), rests = [rest()];
  for (let i = 0; i < 6; i++) { stats.fail('A', 'm'); rests.push(rest()); }
  assert.deepEqual(rests, [15, 30, 60, 120, 240, 240, 240]);
  stats.ok('A', 900, 'other');
  assert.ok(stats.turnedUntil('A', 'm') > Date.now(), 'an answer from the other model says nothing about this one');
  stats.ok('A', 900, 'm');
  assert.equal(stats.turnedUntil('A', 'm'), 0);
  assert.deepEqual(names(rank([a, b], 'price', 100, 100, stats)), ['A', 'B']);
});

test('what counts as a node being away for a moment, and what is a refusal', () => {
  for (const e of [new TypeError('fetch failed'), new Error('provider answered 502'), new Error('provider answered 503'), new Error('provider answered 504'), new Error('connect ECONNREFUSED 127.0.0.1:1'),
    new Error('read ECONNRESET'), new Error('the proxy at 127.0.0.1:8118 refused a tunnel to node.example:443 (502)'), new ChannelUnknown('an open channel to this node is on chain, but the node did not say where it stands')]) assert.equal(away(e), true, e.message);
  for (const e of [new Error('provider answered 500'), new Error('provider answered 400'), new Error('payment refused: channel_closing'), new Error('enclave not verified'),
    new Error('provider closed the stream without a usage record')]) assert.equal(away(e), false, e.message);
});

test('a request may say how long it waits for an absent node, in seconds, up to 30', () => {
  assert.equal(patienceFrom(undefined, 8_000), 8_000, 'nothing said: the router\'s own setting');
  assert.equal(patienceFrom('0', 8_000), 0);
  assert.equal(patienceFrom('2.5', 8_000), 2_500);
  assert.equal(patienceFrom(' 20 ', 8_000), 20_000);
  for (const bad of ['', 'forever', '-1', '31', 'NaN', '1e9', '5s']) assert.throws(() => patienceFrom(bad, 8_000), /x-orrery-patience is a number of seconds from 0 to 30/, bad);
});

test('more patience means more rounds, each at most 3 seconds apart, never past the limit', () => {
  assert.equal(nextWait(0, 0, 8_000), 1_500);
  assert.equal(nextWait(1, 1_600, 8_000), 3_000);
  assert.equal(nextWait(2, 4_700, 8_000), 3_000, 'a third round still fits in 8 seconds');
  assert.equal(nextWait(3, 7_800, 8_000), null);
  assert.equal(nextWait(6, 20_000, 30_000), 3_000, 'an agent that asked for 30 seconds keeps asking');
  assert.equal(nextWait(0, 0, 0), null, 'patience 0: no round at all');
});

test('the near route asks a node on this network first, then the fastest and cheapest, and still answers without one', () => {
  const stats = new Stats();
  const here = { ...offerAt('HERE', 300_000), entry: { ...offerAt('HERE', 300_000).entry, lan: { url: 'http://192.168.1.20:7070', listed: 'https://n.example' } } as unknown as ProviderEntry };
  const cheap = offerAt('CHEAP', 100_000), mid = offerAt('MID', 200_000);
  stats.ok('MID', 50);
  stats.ok('CHEAP', 400);
  stats.ok('HERE', 900);
  assert.deepEqual(names(rank([cheap, mid, here], 'near', 100, 100, stats)), ['HERE', 'MID', 'CHEAP'], 'the node on this network first, though slower and dearer, then by speed');
  assert.deepEqual(names(rank([cheap, mid], 'near', 100, 100, stats)), ['MID', 'CHEAP'], 'none on this network: the fastest, as the speed route would');
  assert.deepEqual(parseModel('llama-3.3-70b:near', 'auto'), { model: 'llama-3.3-70b', route: 'near' });
});

test('a quote for <model>:near reads the name without it and says which nodes on this network the near route asks first', () => {
  assert.deepEqual(stripNear('qwen3-32b:near'), { raw: 'qwen3-32b', near: true });
  assert.deepEqual(stripNear('qwen3-32b:NEAR'), { raw: 'qwen3-32b', near: true });
  assert.deepEqual(stripNear('qwen3-32b'), { raw: 'qwen3-32b', near: false });
  assert.deepEqual(stripNear(':near'), { raw: ':near', near: false });
  assert.equal(nearQuoteLine('qwen3-32b', ['Vault Nine']), ':near asks Vault Nine first, on this network; the rest still answer if it does not');
  assert.equal(nearQuoteLine('qwen3-32b', ['Vault Nine', 'Halo']), ':near asks Vault Nine, Halo first, on this network; the rest still answer if they do not');
  assert.equal(nearQuoteLine('deepseek-v3', []), ':near: no node reached on this network lists deepseek-v3, so the rest answer it as usual');
});

test('holders go first in the room: among the nodes on this network, the near route asks the one giving this wallet its holder price first', () => {
  const stats = new Stats();
  const lanOf = (o: ReturnType<typeof offerAt>) => ({ ...o, entry: { ...o.entry, lan: { url: 'http://192.168.1.20:7070', listed: 'https://n.example' } } as unknown as ProviderEntry });
  const plain = lanOf(offerAt('PLAIN', 100_000)), holderNode = lanOf(offerAt('HOLDER', 100_000)), far = offerAt('FAR', 50_000);
  stats.ok('PLAIN', 50);
  stats.ok('HOLDER', 400);
  const off = (e: ProviderEntry) => (e.address === 'HOLDER' ? 3_500 : 0);
  assert.deepEqual(names(rank([plain, far, holderNode], 'near', 100, 100, stats, 0, off)), ['HOLDER', 'PLAIN', 'FAR'], 'the holder price here first, though slower, then the rest of the room, then elsewhere');
  assert.deepEqual(names(rank([plain, far, holderNode], 'near', 100, 100, stats)), ['PLAIN', 'HOLDER', 'FAR'], 'with no holder price, the fastest here first as before');
  assert.equal(nearQuoteLine('gemma-3-27b', [{ name: 'Halo Compute', off: 3_500 }]), ':near asks Halo Compute (your holder price, \u221235%) first, on this network; the rest still answer if it does not');
  assert.equal(nearQuoteLine('qwen3-32b', [{ name: 'Vault Nine', off: 0 }]), ':near asks Vault Nine first, on this network; the rest still answer if it does not');
});

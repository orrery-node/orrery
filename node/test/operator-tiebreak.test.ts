import { test } from 'node:test';
import assert from 'node:assert/strict';
import { operatorFirst, rank, Stats, tiedAtTop, tiedOnRoute, TIEBREAK_ROUTES, type Candidate } from '../src/router/policy.ts';
import type { ProviderEntry } from '../src/router/registry.ts';
import type { ModelOffer } from '../src/manifest.ts';

// Every node registered the same second, so twins stand the same however long the test takes.
const registeredAt = BigInt(Math.floor(Date.now() / 1000));
const offerAt = (address: string, input = 100_000) => ({
  entry: { address, account: { bonded: 0n, settled: 0n, redeems: 0n, registeredAt }, manifest: null, problem: null, checkedAt: 0, tee: null } as unknown as ProviderEntry,
  offer: { id: 'm', context: 8_000, maxOutput: 1_000, price: { input, output: input * 2 } } as unknown as ModelOffer,
});
const names = (cs: { entry: ProviderEntry }[]) => cs.map((c) => c.entry.address);
const cand = (address: string, over: Partial<Candidate> = {}): Candidate => ({ ...offerAt(address), expected: 100n, ttftMs: null, reputation: 0.6, sealed: false, off: 0, cached: 0, ...over });

test('two nodes a route cannot tell apart: the same cost, first tokens within a tenth, the same standing', () => {
  assert.equal(tiedOnRoute(cand('A'), cand('B')), true, 'neither measured yet');
  assert.equal(tiedOnRoute(cand('A', { ttftMs: 400 }), cand('B', { ttftMs: 430 })), true, 'within a tenth');
  assert.equal(tiedOnRoute(cand('A', { ttftMs: 400 }), cand('B', { ttftMs: 460 })), false, 'more than a tenth apart');
  assert.equal(tiedOnRoute(cand('A', { ttftMs: 400 }), cand('B')), false, 'one measured, one not');
  assert.equal(tiedOnRoute(cand('A'), cand('B', { expected: 101n })), false, 'one costs more');
  assert.equal(tiedOnRoute(cand('A'), cand('B', { reputation: 0.7 })), false, 'one stands higher');
});

test('the operator tiebreak: among the nodes tied at the top, the one whose operator holds $OREY goes first; a cheaper node still comes first', () => {
  const holds = (who: string[]) => (c: Candidate) => who.includes(c.entry.address);
  const tied = [cand('A'), cand('B'), cand('C'), cand('D', { expected: 200n })];
  const one = operatorFirst(tied, holds(['B']));
  assert.deepEqual(names(one.order), ['B', 'A', 'C', 'D'], 'B moves to the front of the tie, the rest keep their order');
  assert.equal(one.won?.node.entry.address, 'B');
  assert.equal(one.won?.past.entry.address, 'A');
  const two = operatorFirst(tied, holds(['C', 'B']));
  assert.deepEqual(names(two.order), ['B', 'C', 'A', 'D'], 'two holders keep the route’s order between them');
  const first = operatorFirst(tied, holds(['A']));
  assert.deepEqual(names(first.order), ['A', 'B', 'C', 'D'], 'already first: nothing moves');
  assert.equal(first.won, undefined, 'and nothing was won on the tie');
  assert.equal(operatorFirst(tied, holds(['D'])).won, undefined, 'a node behind the tie is not moved up');
  assert.deepEqual(names(operatorFirst(tied, holds(['A', 'B', 'C'])).order), ['A', 'B', 'C', 'D'], 'every tied operator holds: the route’s order');
  const cheaper = [cand('A', { expected: 90n }), cand('B'), cand('C')];
  assert.deepEqual(tiedAtTop(cheaper), [], 'a cheaper node alone at the top: no tie');
  assert.deepEqual(names(operatorFirst(cheaper, holds(['B'])).order), ['A', 'B', 'C'], 'the cheaper node still comes first');
  assert.deepEqual(TIEBREAK_ROUTES, ['auto', 'price', 'speed', 'privacy']);
});

test('ranked twins on the price route tie at the top', () => {
  const order = rank([offerAt('A'), offerAt('B'), offerAt('C', 200_000)], 'price', 100, 100, new Stats());
  assert.deepEqual(names(tiedAtTop(order)), ['A', 'B'], 'the two at the same price, not the dearer one');
});

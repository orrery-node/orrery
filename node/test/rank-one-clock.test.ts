import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rank, Stats, tiedAtTop } from '../src/router/policy.ts';
import type { ProviderEntry } from '../src/router/registry.ts';
import type { ModelOffer } from '../src/manifest.ts';

const start = Date.now();
const registeredAt = BigInt(Math.floor(start / 1000));
const offerAt = (address: string, input = 100_000) => ({
  entry: { address, account: { bonded: 0n, settled: 0n, redeems: 0n, registeredAt }, manifest: null, problem: null, checkedAt: 0, tee: null } as unknown as ProviderEntry,
  offer: { id: 'm', context: 8_000, maxOutput: 1_000, price: { input, output: input * 2 } } as unknown as ModelOffer,
});

test('nodes registered the same second keep the order they are listed in, however far the clock moves while a route is ranked', (t) => {
  let ms = start;
  t.mock.method(Date, 'now', () => (ms += 1_000));
  for (const route of ['price', 'auto', 'speed'] as const) {
    const order = rank([offerAt('A'), offerAt('B'), offerAt('C'), offerAt('D', 200_000)], route, 100, 100, new Stats());
    assert.deepEqual(order.map((c) => c.entry.address), ['A', 'B', 'C', 'D'], `${route}: the twins in the order they came, the dearer one last`);
    assert.equal(new Set(order.slice(0, 3).map((c) => c.reputation)).size, 1, `${route}: the twins stand the same`);
    assert.deepEqual(tiedAtTop(order).map((c) => c.entry.address), ['A', 'B', 'C'], `${route}: all three tie at the top`);
  }
});

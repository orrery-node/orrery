import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { newcomersToAsk, turnsOf } from '../../web/src/lib/newcomers.ts';
import { ASLEEP_MS, asleep, SLOW_MS, Wake, WAKE } from '../../web/src/lib/wake.ts';

const MIN = 60_000, home = { address: 'home', model: 'llama3.2-3b', name: 'Home' };
const trip = (atMin: number, ttftMs: number | null, provider = 'home', model = 'llama3.2-3b') => ({ provider, model, at: atMin * MIN, ttftMs });

test('a model nobody asked for a while is asleep when it was slow to begin after such a while', () => {
  assert.equal(asleep([], home, 100 * MIN), false, 'nothing is known about a node that was never asked');
  assert.equal(asleep([trip(0, 7_000)], home, 4 * MIN), false, 'it was asked four minutes ago');
  assert.equal(asleep([trip(0, 7_000)], home, 5 * MIN), true);
  assert.equal(asleep([trip(0, 1_400)], home, 60 * MIN), false, 'a node that keeps its model ready needs no waking');
  assert.ok(ASLEEP_MS < 5 * MIN && SLOW_MS > 2_000);
});

test('only first words after a quiet while say how long waking takes', () => {
  const warmAfterwards = [trip(0, 8_000), trip(1, 400), trip(2, 380), trip(3, 390)];
  assert.equal(asleep(warmAfterwards, home, 20 * MIN), true, 'the quick ones came while it was awake');
  const upgraded = [trip(0, 8_000), trip(10, 900), trip(20, 800), trip(30, 850)];
  assert.equal(asleep(upgraded, home, 60 * MIN), false, 'since then it has kept its model ready');
  assert.equal(asleep([trip(0, 8_000, 'home', 'other-model')], home, 60 * MIN), false, 'another model of the same node');
  assert.equal(asleep([trip(0, null)], home, 60 * MIN), false, 'nobody measured it');
});

const at = (o: { trips?: ReturnType<typeof trip>[]; spent?: bigint; ok?: boolean; throws?: boolean } = {}) => {
  const asked: string[] = [], said: string[] = [];
  const wake = new Wake({
    trips: () => o.trips ?? [trip(0, 7_000)],
    ask: async (n) => { asked.push(`${n.address} ${n.model}`); if (o.throws) throw new Error('gone'); return { ok: o.ok ?? true, ms: 6_400 }; },
    spent: () => o.spent ?? 0n, cap: 500_000n, log: (l) => said.push(l),
  });
  return { wake, asked, said };
};

test('however many visitors open the page, one word is asked, and again only after a quiet while', async () => {
  const { wake, asked, said } = at();
  const first = await Promise.all([1, 2, 3, 4].map(() => wake.look(home, 10 * MIN)));
  assert.deepEqual(first, [true, false, false, false]);
  assert.equal(await wake.look(home, 13 * MIN), false);
  assert.equal(await wake.look(home, 15 * MIN), true);
  assert.deepEqual(asked, ['home llama3.2-3b', 'home llama3.2-3b']);
  assert.match(said[0]!, /^Home has llama3\.2-3b ready again, before anybody asked \(6400 ms\)$/);
});

test('nothing is asked when nobody is next, when half of the day is spent, and a node that is gone breaks nothing', async () => {
  assert.equal(await at().wake.look(null, 10 * MIN), false);
  const poor = at({ spent: 250_000n });
  assert.equal(await poor.wake.look(home, 10 * MIN), false);
  assert.equal(poor.asked.length, 0);
  assert.equal(await at({ spent: 249_999n }).wake.look(home, 10 * MIN), true);
  const gone = at({ throws: true });
  assert.equal(await gone.wake.look(home, 10 * MIN), false);
  assert.equal(await gone.wake.look(home, 11 * MIN), false);
  assert.equal(gone.asked.length, 1);
  assert.equal(gone.said.length, 0);
});

test('being woken takes nobody\u2019s turn, and is not the question a new node is owed', () => {
  const real = [trip(0, 1_000, 'a'), trip(1, 1_000, 'b')], woken = [...real, { ...trip(2, 7_000, 'a'), woke: true }];
  assert.equal(turnsOf(woken)('a'), turnsOf(real)('a'));
  const price = { input: 10n, output: 10n }, node = { address: 'a', account: { registeredAt: 1 }, manifest: { models: [{ id: 'llama3.2-3b', price }] } };
  assert.equal(newcomersToAsk([node], [{ provider: 'a', at: 5, woke: true }], 10, 0).length, 1);
  assert.equal(newcomersToAsk([node], [{ provider: 'a', at: 5 }], 10, 0).length, 0);
});

test('the site wakes it when a page opens, with one word that has nothing of the visitor in it', () => {
  assert.deepEqual(WAKE, { say: 'Hi', words: 1, wake: true });
  const route = readFileSync(new URL('../../web/src/app/api/try/route.ts', import.meta.url), 'utf8'), get = route.slice(route.indexOf('export async function GET'), route.indexOf('export async function POST'));
  assert.match(get, /if \(page\(req\)\) void d\.wake\.look\(next\);/);
  assert.match(get, /\.filter\(\(t\) => !t\.woke\)/, 'it is not shown among the answers people asked for');
  const demo = readFileSync(new URL('../../web/src/lib/demo.ts', import.meta.url), 'utf8');
  assert.match(demo, /ask: \(n\) => ownQuestion\(d, n, DEMO_PORT, WAKE\)/);
});

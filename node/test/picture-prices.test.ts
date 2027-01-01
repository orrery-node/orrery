// A model that draws is paid by the picture. Every page that shows prices says it that way: read as a price for a million
// tokens, it would look like a very dear model that writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boardRows, inOrder, modelBoard, type BoardEntry } from '../../web/src/lib/board.ts';
import { aPicture, listingsOf, requestCost } from '../../web/src/lib/listings.ts';
import { changes } from '../../web/src/lib/relist.ts';
import { choices } from '../../web/src/lib/several.ts';
import { IMAGE_TOKENS, speechTokens } from '../src/manifest.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const seed = JSON.parse(readFileSync(new URL('../deploy/seed-provider.json', import.meta.url), 'utf8')) as { models: { id: string; kind?: string; context: number; price: { input: number; output: number } }[] };
const pen = seed.models.find((m) => m.kind === 'image')!, writes = { id: 'muse', context: 8192, price: { input: 50_000, output: 200_000 } };
const entry = (address: string, models: unknown[]) => ({
  address, manifest: { name: `Node ${address}`, models }, tee: null,
  account: { registeredAt: 1_000n, settled: 0n, active: true, lastSettledAt: 0n, redeems: 0n, channels: 0n },
}) as unknown as BoardEntry;

test('a picture costs what the node bills for it, said in dollars', () => {
  assert.equal(aPicture(pen.price.output), '$0.024');
  assert.deepEqual([3_000_000, 15_500_000, 40_000].map(aPicture), ['$0.003', '$0.0155', '$0.000040']);
  // The long way round: what the router settles for one picture of a hundred words is that, to a hundredth of a cent.
  const units = requestCost({ input: pen.price.input, output: pen.price.output, cachedInput: null }, speechTokens('x'.repeat(600)), IMAGE_TOKENS, 0);
  assert.equal(Number((units / 1e6).toFixed(4)), Number(aPicture(pen.price.output).slice(1)));
});

test('the lists the pages are made from say which model draws', () => {
  const rows = boardRows([entry('A', [writes, pen]), entry('B', [pen])], [], 10_000_000);
  assert.deepEqual(rows[0].models.map((m) => m.picture ?? false), [false, true]);
  assert.deepEqual(modelBoard(rows).map((m) => [m.id, m.picture ?? false, m.nodes]), [[pen.id, true, 2], ['muse', false, 1]]);
  assert.deepEqual(listingsOf([entry('A', [writes, pen])] as never).map((l) => [l.model, l.picture ?? false]), [['muse', false], [pen.id, true]]);
});

test('a price for a picture is not weighed against prices for words', () => {
  const dear = { ...writes, price: { input: 30_000_000, output: 60_000_000 } };
  const rows = boardRows([entry('A', [dear]), entry('B', [pen]), entry('C', [writes])], [], 10_000_000);
  assert.deepEqual(inOrder(rows, 'cheapest').map((r) => r.address), ['C', 'A', 'B'], 'one that only draws comes after those that write');
  assert.deepEqual(inOrder(rows, 'cheapest', pen.id).map((r) => r.address), ['B']);
});

test('the owner signs a price per picture, not one per million tokens', () => {
  const { rows } = changes([writes], [writes, pen]);
  assert.deepEqual(rows, [{ id: pen.id, was: null, now: { input: pen.price.input, output: pen.price.output }, picture: true }]);
  assert.deepEqual(changes([writes, pen], [writes]).rows.map((c) => c.picture), [true], 'also when it leaves');
  const box = src('components/NewList.tsx');
  assert.match(box, /\{both\(c\.was, c\.picture\)\}[\s\S]*\{both\(c\.now, c\.picture\)\}/);
});

test('one that draws is never one of the models asked side by side', () => {
  const rows = boardRows([entry('A', [writes, pen])], [], 10_000_000);
  const { all, first } = choices(rows, ['muse']);
  assert.deepEqual([all.map((c) => c.model), first], [['muse'], ['muse']]);
});

test('every page with prices on it says "a picture"', () => {
  for (const p of ['components/NetworkBoard.tsx', 'components/NewList.tsx', 'app/models/page.tsx']) assert.match(src(p), /a picture/, p);
  const calc = src('components/PriceCalc.tsx');
  assert.match(calc, /listings\.filter\(\(l\) => !l\.picture\)/, 'the calculator counts tokens, so it leaves them out');
  assert.match(calc, /Pictures are sold one at a time/);
  assert.match(src('app/models/[id]/page.tsx'), /draws \? <th scope="col">A picture<\/th>/);
});

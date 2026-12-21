import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderReprice, type RepriceRow } from '../src/provider/reprice.ts';

const row = (model: string, from: [number, number], to: [number, number] | null, note: string): RepriceRow => ({
  model, from: { input: from[0], output: from[1] }, to: to ? { input: to[0], output: to[1] } : { input: from[0], output: from[1] }, changed: !!to, rival: to ? 'Dawn Works' : null, note,
});

test('the price table names the node, keeps every column on one edge and clips a long model name so its price still has room', () => {
  const rows = [
    row('qwen3-8b', [120_000, 240_000], [100_000, 200_000], '12% under Dawn Works ($0.11/M / $0.23/M)'),
    row('a-very-long-model-name-that-goes-on', [50_000, 90_000], null, 'already the cheapest'),
  ];
  const [head, cols, changed, same, foot] = renderReprice('Kestrel Compute', rows, false).split('\n');
  assert.equal(head, '"Kestrel Compute" against every other listing on chain · prices per million tokens, input / output');
  assert.equal(cols.indexOf('now') + 3, 42, '"now" ends where the current prices end');
  assert.equal(cols.indexOf('new') + 3, 66, '"new" ends where the new prices end');
  assert.equal(cols.indexOf('why'), 69);
  assert.equal(changed.slice(0, 22).trimEnd(), 'qwen3-8b');
  assert.equal(same.slice(0, 22), 'a-very-long-model-nam ', 'clipped to 21 characters, a space before the price');
  assert.equal(changed.slice(22, 42), '$0.12/M / $0.24/M'.padStart(20));
  assert.equal(same.slice(22, 42), '$0.050/M / $0.090/M'.padStart(20), 'under $0.10 a million, three decimals');
  assert.equal(changed[44], '→');
  assert.equal(same[44], '=');
  assert.equal(changed.slice(46, 66), '$0.10/M / $0.20/M'.padStart(20));
  assert.equal(same.slice(46, 66), 'unchanged'.padStart(20));
  assert.equal(changed.slice(69), '12% under Dawn Works ($0.11/M / $0.23/M)');
  assert.equal(same.slice(69), 'already the cheapest');
  assert.equal(foot, '1 price would change. Run again with --write to save them to your provider.json.');
});

test('the last line counts the prices that change, says whether they were written, and says nothing changes when none does', () => {
  const up = row('qwen3-8b', [120_000, 240_000], [100_000, 200_000], 'x');
  const keep = row('llama', [120_000, 240_000], null, 'y');
  const last = (rows: RepriceRow[], wrote: boolean) => renderReprice('N', rows, wrote).split('\n').at(-1);
  assert.equal(last([up, up], true), '2 prices written. Pin the new list on chain with orrery provider register, then restart the node.');
  assert.equal(last([up, keep], true), '1 price written. Pin the new list on chain with orrery provider register, then restart the node.');
  assert.equal(last([up, up, keep], false), '2 prices would change. Run again with --write to save them to your provider.json.');
  assert.equal(last([keep], true), 'Nothing to change.');
  assert.deepEqual(renderReprice('N', [], false).split('\n').slice(2), ['Nothing to change.'], 'no listing: the two header lines and that');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { servedContext } from '../src/provider/init.ts';

test('a model server’s stated context is taken only as a positive whole number a price list can carry', () => {
  assert.equal(servedContext({ max_model_len: 32_768 }), 32_768);
  assert.equal(servedContext({ max_model_len: 1 }), 1);
  for (const bad of [0, -4096, 8192.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, '32768', null, undefined, [32_768], { n: 1 }]) {
    assert.equal(servedContext({ max_model_len: bad }), null, `refuses ${String(bad)}`);
  }
  assert.equal(servedContext({}), null, 'a server that does not say');
});

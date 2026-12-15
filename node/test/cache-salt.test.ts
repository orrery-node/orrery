import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { cacheSaltFor, upstreamBody } from '../src/provider/node.ts';

const CHANNEL_A = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const CHANNEL_B = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';

test('each channel gets its own cache salt, the same every time under one secret', () => {
  const secret = randomBytes(32);
  const a = cacheSaltFor(secret, CHANNEL_A);
  assert.equal(cacheSaltFor(secret, CHANNEL_A), a);
  assert.notEqual(cacheSaltFor(secret, CHANNEL_B), a);
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
});

test('a salt names no wallet: it holds nothing of the channel, and under a new secret (a restart) it is new', () => {
  const a = cacheSaltFor(randomBytes(32), CHANNEL_A);
  assert.ok(!a.includes(CHANNEL_A.slice(0, 8)) && !CHANNEL_A.includes(a.slice(0, 8)));
  assert.notEqual(cacheSaltFor(randomBytes(32), CHANNEL_A), a);
});

test('a cache_salt sent by a caller never reaches the model server', () => {
  const out = upstreamBody({ model: 'x', messages: [{ role: 'user', content: 'hi' }], cache_salt: 'from-the-caller', prompt_cache_key: 'k' }, 'served-name', 256);
  assert.equal(out.cache_salt, undefined);
  assert.equal(out.prompt_cache_key, undefined);
  assert.equal(out.model, 'served-name');
});

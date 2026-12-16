import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promptCacheCheckLine, renderCheck } from '../src/provider/check.ts';

test('provider check passes an enclave node that keeps each wallet\'s prompt cache apart', () => {
  const l = promptCacheCheckLine({ tee: { mode: 'tdx' }, upstream: { cacheSalt: true } });
  assert.equal(l?.ok, true);
  assert.equal(renderCheck('Vault Nine', [l!]).split('\n')[1],
    "✓ prompt cache   kept to each wallet: every sealed request reaches your model server with a salt made inside the enclave for the channel it was paid from, so no wallet is answered from another's cache");
});

test('provider check tells an enclave node with one cache for every wallet what another wallet can learn, and what to set', () => {
  const l = promptCacheCheckLine({ tee: { mode: 'snp' }, upstream: {} });
  assert.equal(l?.ok, null, 'a note, not a failure: not every model server takes a cache salt');
  assert.equal(l?.detail, 'one cache for every wallet: another wallet can send a guess and time the reply to learn a prompt sealed to you. With vLLM, set "cacheSalt": true under upstream in provider.json');
  assert.equal(promptCacheCheckLine({ tee: { mode: 'dev' }, upstream: { cacheSalt: false } })?.ok, null);
});

test('provider check says nothing of the cache on a node with no enclave, and says the setting does nothing there when set', () => {
  assert.equal(promptCacheCheckLine({ upstream: {} }), null);
  assert.equal(promptCacheCheckLine({ tee: null, upstream: { cacheSalt: false } }), null);
  const l = promptCacheCheckLine({ upstream: { cacheSalt: true } });
  assert.equal(l?.ok, null);
  assert.match(l?.detail ?? '', /this node claims no enclave, so it does nothing here$/);
});

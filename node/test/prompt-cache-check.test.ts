import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promptCacheCheckLine, renderCheck } from '../src/provider/check.ts';

test('provider check passes an enclave node that keeps each wallet\'s prompt cache apart', () => {
  const l = promptCacheCheckLine({ tee: { mode: 'tdx' }, upstream: { cacheSalt: true } });
  assert.equal(l?.ok, true);
  assert.equal(renderCheck('Vault Nine', [l!]).split('\n')[1],
    "✓ prompt cache   kept to each wallet: every sealed request reaches your model server with a salt made inside the enclave for the channel it was paid from, so no wallet is answered from another's cache");
});

const HOME = 'http://127.0.0.1:11434/v1', KEEPS = /^your model server keeps one store of prompts for every wallet, so the node keeps it to itself: .* answered no sooner than a new one$/;

test('provider check says what the node does in front of a server that keeps one store for every wallet', () => {
  for (const tee of [null, { mode: 'snp' }]) {
    const l = promptCacheCheckLine({ tee, upstream: { baseUrl: HOME } });
    assert.equal(l?.ok, true);
    assert.match(l?.detail ?? '', KEEPS);
  }
  assert.equal(promptCacheCheckLine({ upstream: { baseUrl: 'https://api.example.com/v1' } }), null, 'a service elsewhere keeps its own store');
});

test('provider check tells a node that was told to do neither what another wallet can learn, and what to take out', () => {
  for (const salts of [false, true]) {
    const l = promptCacheCheckLine({ tee: { mode: 'dev' }, upstream: { baseUrl: HOME, cacheSalt: false } }, salts);
    assert.equal(l?.ok, null, 'a note, not a failure');
    assert.equal(l?.detail, 'one cache for every wallet: another wallet can send a guess and time the reply to learn a prompt sent to you. Take "cacheSalt": false out of provider.json and the node keeps them apart');
  }
});

test('provider check says a node with no enclave keeps the cache apart too, where its model server can', () => {
  for (const l of [promptCacheCheckLine({ upstream: { baseUrl: HOME, cacheSalt: true } }), promptCacheCheckLine({ upstream: { baseUrl: HOME } }, true)]) {
    assert.equal(l?.ok, true);
    assert.match(l?.detail ?? '', /^kept to each wallet: every chat request .* so no wallet is answered from another's cache$/);
    assert.ok(!/enclave|sealed/.test(l?.detail ?? ''));
  }
  assert.match(promptCacheCheckLine({ tee: { mode: 'snp' }, upstream: { baseUrl: HOME } }, true)?.detail ?? '', /^kept to each wallet: every sealed request/, 'an enclave in front of vLLM needs no setting');
});

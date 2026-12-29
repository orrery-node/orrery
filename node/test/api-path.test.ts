import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { apiPath } from '../src/router/api-path.ts';

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

describe('the address a tool was given', () => {
  it('means the same call with /v1 on it, without it, and with it twice', () => {
    for (const call of ['chat/completions', 'messages', 'messages/count_tokens', 'responses', 'embeddings', 'rerank', 'audio/speech', 'images/generations', 'models']) {
      for (const as of [`/v1/${call}`, `/${call}`, `/v1/v1/${call}`, `/v1/v1/${call}/`, `/v1/${call}//`]) assert.equal(apiPath(as), `/v1/${call}`, as);
    }
  });

  it('leaves every other path as it came', () => {
    for (const p of ['/', '/v1', '/v1/v1', '/orrery/status', '/orrery/messages', '/v1/v1/v1/messages', '/v2/messages', '/v1/messages/batches', '/v1/chat', '/v1/files', '/v1/models/gpt-oss-120b', '/chat/completions/x', '/x/v1/models', '/v1messages', '//models']) assert.equal(apiPath(p), p, p);
  });

  it('is read this way by a router with a wallet and by one that a site pays for', () => {
    assert.match(src('router/server.ts'), /url\.pathname = apiPath\(url\.pathname\);\n\s+const origin/);
    assert.match(src('router/paidby.ts'), /const path = apiPath\(/);
    assert.equal(/pathname === '\/(?!v1\/|orrery|health|')/.test(src('router/server.ts')), false, 'each call is compared with one spelling only');
  });
});

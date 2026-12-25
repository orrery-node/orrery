import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { draftConfig } from '../src/provider/init.ts';
import { isGateway, keepsNothingLine } from '../src/provider/keeps-nothing.ts';

const GATEWAY = 'https://openrouter.ai/api/v1';

describe('a node behind a gateway asks only servers that keep nothing', () => {
  it('says so in provider check when it is set, and how to set it when it is not', () => {
    const set = keepsNothingLine({ upstream: { baseUrl: GATEWAY, body: { provider: { sort: 'price', zdr: true } } } });
    assert.equal(set?.ok, true);
    for (const body of [undefined, {}, { provider: { sort: 'price' } }, { provider: { zdr: false } }, { provider: { zdr: 'true' } }]) {
      const l = keepsNothingLine({ upstream: { baseUrl: GATEWAY, body } });
      assert.equal(l?.ok, null, JSON.stringify(body));
      assert.match(l!.detail, /"zdr": true/);
    }
  });

  it('says nothing about a node that asks its own model server', () => {
    for (const u of ['http://127.0.0.1:11434/v1', 'http://10.0.0.4:8000/v1', 'https://openrouter.ai.example.com/v1', 'https://notopenrouter.ai/v1', 'not a url']) {
      assert.equal(isGateway(u), false, u);
      assert.equal(keepsNothingLine({ upstream: { baseUrl: u } }), null, u);
    }
  });

  it('is written by init for a gateway and only for a gateway', () => {
    const models = ['openai/gpt-oss-120b'];
    assert.deepEqual(draftConfig({ name: 'x', baseUrl: GATEWAY, models }).upstream, { baseUrl: GATEWAY, body: { provider: { zdr: true, data_collection: 'deny' } } });
    assert.deepEqual(draftConfig({ name: 'vLLM', baseUrl: 'http://127.0.0.1:8000/v1', models }).upstream, { baseUrl: 'http://127.0.0.1:8000/v1' });
  });

  it('holds for the node this project runs', () => {
    const seed = JSON.parse(readFileSync(new URL('../deploy/seed-provider.json', import.meta.url), 'utf8'));
    assert.equal(keepsNothingLine(seed)?.ok, true);
    assert.deepEqual(seed.upstream.body.provider, { sort: 'price', zdr: true, data_collection: 'deny' });
  });
});

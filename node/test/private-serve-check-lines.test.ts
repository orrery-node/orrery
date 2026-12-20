import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { promptCacheCheckLine, renderCheck, renewCheckLine, sealedOnlyCheckLine, upstreamPlaceLine } from '../src/provider/check.ts';
import { SERVE_CONFIG, SERVE_SAYS } from '../../web/src/lib/private-serve.ts';

// /private quotes what orrery provider check says of a node set up as its provider.json shows: one line for each
// setting the check speaks to, in the order the check prints them, each as renderCheck writes it.
const cfg = JSON.parse(SERVE_CONFIG) as { upstream: { baseUrl: string; cacheSalt?: boolean }; tee: { mode: string; renew?: boolean; sealedOnly?: boolean } };

describe('the provider check lines on /private', () => {
  it('are the check\u2019s own lines for the provider.json the page shows, every one passing', () => {
    const lines = [renewCheckLine(cfg), sealedOnlyCheckLine(cfg), promptCacheCheckLine(cfg), upstreamPlaceLine(cfg)];
    for (const l of lines) assert.equal(l?.ok, true);
    assert.equal(renderCheck('node', lines.map((l) => l!)).split('\n').slice(1).join('\n'), SERVE_SAYS);
  });

  it('come in the order the check prints them', () => {
    const src = readFileSync(new URL('../src/provider/check.ts', import.meta.url), 'utf8');
    const order = ['renewCheckLine(cfg)', 'sealedOnlyCheckLine(cfg)', 'promptCacheCheckLine(cfg)', 'upstreamPlaceLine(cfg)'].map((f) => src.indexOf(`= ${f};`));
    assert.ok(order.every((at) => at > 0));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
  });

  it('are shown under the command on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    const at = page.indexOf('Before it earns, the node checks each of them itself, and where its sealed prompts go:');
    assert.ok(at > 0);
    assert.ok(page.indexOf('{SERVE_SAYS}', at) > at);
    assert.equal(SERVE_SAYS.split('\n').length, 4);
  });
});

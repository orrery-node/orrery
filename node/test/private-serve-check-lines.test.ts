import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { promptCacheCheckLine, renderCheck, renewCheckLine, sealedOnlyCheckLine, upstreamPlaceLine } from '../src/provider/check.ts';
import { enclaveKeyRestLine } from '../src/provider/key-rest.ts';
import { SERVE_CONFIG, SERVE_SAYS } from '../../web/src/lib/private-serve.ts';
import { LINUX_PATHS } from './on-windows.ts';

// /private quotes what orrery provider check says of a node set up as its provider.json shows: one line for each
// setting the check speaks to, in the order the check prints them, each as renderCheck writes it.
const cfg = JSON.parse(SERVE_CONFIG) as { dataDir: string; upstream: { baseUrl: string; cacheSalt?: boolean }; tee: { mode: string; renew?: boolean; sealedOnly?: boolean } };

describe('the provider check lines on /private', () => {
  it('are the check\u2019s own lines for the provider.json the page shows, every one passing', { skip: LINUX_PATHS }, () => {
    const lines = [renewCheckLine(cfg), sealedOnlyCheckLine(cfg), promptCacheCheckLine(cfg), upstreamPlaceLine(cfg), enclaveKeyRestLine(cfg.dataDir, '/dev/vda1 / ext4 rw,relatime 0 0\n')];
    for (const l of lines) assert.equal(l?.ok, true);
    assert.equal(renderCheck('node', lines.map((l) => l!)).split('\n').slice(1).join('\n'), SERVE_SAYS);
  });

  it('come in the order the check prints them', () => {
    const src = readFileSync(new URL('../src/provider/check.ts', import.meta.url), 'utf8');
    const order = ['renewCheckLine(cfg)', 'sealedOnlyCheckLine(cfg)', 'promptCacheCheckLine(cfg, takesSalt(models))', 'upstreamPlaceLine(cfg)'].map((f) => src.indexOf(`= ${f};`));
    order.push(src.indexOf('= cfg.tee ? enclaveKeyRestLine(node.dir, readMounts()) : null;'));
    assert.ok(order.every((at) => at > 0));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
  });

  it('are shown under the command on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    const at = page.indexOf('Before it earns, the node checks each of them itself, where its sealed prompts go and where its enclave key is kept:');
    assert.ok(at > 0);
    assert.ok(page.indexOf('{SERVE_SAYS}', at) > at);
    assert.equal(SERVE_SAYS.split('\n').length, 5);
  });
});

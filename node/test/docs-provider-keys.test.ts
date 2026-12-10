import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const between = (s: string, from: string, to: string) => s.slice(s.indexOf(from), s.indexOf(to, s.indexOf(from)));

describe('the provider.json reference on /docs', () => {
  it('has a row for every setting a node can give $OREY holders, on the node and on each model', () => {
    const docs = between(read('../../web/src/app/docs/page.tsx'), 'models[].upstreamModel', '</tbody>');
    const node = between(read('../src/provider/node.ts'), 'export type ProviderConfig = {', '\n};');
    const model = between(read('../src/manifest.ts'), 'export type ModelOffer = {', '\n};');
    const keys = (src: string) => [...src.matchAll(/^  (holder\w*)\??:/gm)].map((m) => m[1]);
    const top = keys(node).map((k) => (k === 'holder' ? 'holder.tiers' : k));
    const per = keys(model).map((k) => `models[].${k}`);
    assert.ok(top.includes('holderHours') && per.includes('models[].holderContext'), `read the settings: ${[...top, ...per].join(', ')}`);
    const missing = [...top, ...per].filter((k) => !docs.includes(`<tr><td><code>${k}</code>`));
    assert.deepEqual(missing, [], `rows missing from the provider.json reference: ${missing.join(', ')}`);
  });
});

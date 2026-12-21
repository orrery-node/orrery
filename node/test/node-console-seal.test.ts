import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { nodeSealCap, providerConsolePage } from '../src/provider/console.ts';

describe('the node console on how each recent answer came', () => {
  it('names a request sealed to the node\u2019s own key and one paid inside the seal', () => {
    assert.equal(nodeSealCap({ wire: true, inside: true }), '<span class=go>sealed to your node key</span> <span class=go>paid inside the seal</span> ');
    assert.equal(nodeSealCap({ wire: true }), '<span class=go>sealed to your node key</span> ');
    assert.equal(nodeSealCap({ sealed: true, inside: true }), '<span class=go>paid inside the seal</span> ');
  });

  it('adds nothing for an answer sealed to the enclave key alone, or one that came plain', () => {
    assert.equal(nodeSealCap({ sealed: true }), '');
    assert.equal(nodeSealCap({ sealed: true, wire: true }), '');
    assert.equal(nodeSealCap({}), '');
    assert.equal(nodeSealCap({ sealed: false, wire: false, inside: false }), '');
  });

  it('the page writes the notes beside sealed, from an inlined copy that runs on its own', () => {
    const html = providerConsolePage();
    assert.ok(html.includes("(r.sealed?'<span class=go>sealed</span> ':'')+nodeSealCap(r)"), 'beside the sealed note in the list');
    const at = html.indexOf('const nodeSealCap=') + 'const nodeSealCap='.length;
    assert.ok(at > 'const nodeSealCap='.length, 'inlined');
    const src = html.slice(at, html.indexOf(';\nconst ', at));
    for (const r of [{ wire: true, inside: true }, { sealed: true }, {}]) assert.equal(runInNewContext(`(${src})(r)`, { r }), nodeSealCap(r));
  });

  it('the node keeps both on each answer it lists, only when they hold', () => {
    const src = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.ok(src.includes('sealed: boolean; wire?: boolean; inside?: boolean;'), 'on the record of an answer');
    assert.ok(src.includes('sealed: !!sealKey && !wired, ...(wired ? { wire: true } : {}), ...(inside ? { inside: true } : {}), '), 'set where the answer is listed');
  });
});

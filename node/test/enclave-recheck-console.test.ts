import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { enclavesHtml } from '../src/router/console.ts';
import { recheckInLine } from '../src/router/enclaves.ts';
import { ENCLAVE_KEY_MOVED } from '../src/router/enclave-moved.ts';

// The router console's Enclaves panel says when a node that refused with 409 enclave_key is checked again, in the words
// orrery enclaves uses, from the recheckAt /orrery/enclaves gives; nothing for any other node.
const NOW = Date.UTC(2026, 11, 19, 21, 30);
const row = (node: string, verified: boolean, reason: string, recheckAt: string | null) => ({ node, kind: 'Intel TDX + NVIDIA CC', image: 'ab'.repeat(24), verified, reason, checkedAt: new Date(NOW - 23_000).toISOString(), privateModels: verified ? ['qwen3-32b'] : [], sealed24h: 4, recheckAt });

describe('the router console on a node waiting for its recheck after 409 enclave_key', () => {
  const served = { line: 'x', rows: [row('Harbor Nine', true, 'report verified', null), row('Vault Nine', false, ENCLAVE_KEY_MOVED, new Date(NOW + 37_000).toISOString())] };

  it('says when it is checked again, as orrery enclaves does, and nothing for other nodes', () => {
    const html = enclavesHtml(served, NOW);
    assert.ok(html.includes(`<span class=stop>refused</span> · ${ENCLAVE_KEY_MOVED}; ${recheckInLine(NOW + 37_000, NOW)}</td>`));
    assert.equal(recheckInLine(NOW + 37_000, NOW), 'checked again in 37 s');
    assert.equal(html.split('checked again in').length - 1, 1);
    assert.ok(enclavesHtml({ ...served, rows: [row('Vault Nine', false, ENCLAVE_KEY_MOVED, new Date(NOW - 1).toISOString())] }, NOW).includes('; checked again on this read of the map</td>'));
  });

  it('runs on its own, as the console inlines it', () => {
    const inlined = new Function(`const enclavesHtml=${enclavesHtml.toString()}; return enclavesHtml;`)() as typeof enclavesHtml;
    assert.equal(inlined(served, NOW), enclavesHtml(served, NOW));
    const src = readFileSync(new URL('../src/router/console.ts', import.meta.url), 'utf8');
    assert.ok(src.includes('const enclavesHtml=${enclavesHtml.toString()};'));
    assert.ok(src.includes("document.getElementById('enclaves').innerHTML=enclavesHtml(await (await fetch('/orrery/enclaves')).json());"));
  });
});

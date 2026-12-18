import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { upstreamPlaceLine } from '../src/provider/check.ts';

// The private inference page and /docs say where a node in an enclave keeps its model server, and the check a node
// runs says the same: the address /docs gives passes, and one on another machine fails.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const privatePage = read('../../web/src/app/private/page.tsx');
const docs = read('../../web/src/app/docs/page.tsx');

describe('the model server on the private inference page and /docs', () => {
  it('is a row of who can read your prompt, between the enclave and the project', () => {
    const who = privatePage.slice(privatePage.indexOf('const WHO'), privatePage.indexOf('];', privatePage.indexOf('const WHO')));
    const order = ['The enclave', 'The model server', '${NAME}'].map((w) => who.indexOf(`'${w}'`) >= 0 ? who.indexOf(`'${w}'`) : who.indexOf(`\`${w}\``));
    assert.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2], `rows: ${order.join(', ')}`);
    const row = who.slice(order[1], who.indexOf('\n', order[1]));
    assert.match(row, /same confidential VM/);
    assert.match(row, /orrery provider check fails a node whose model server is on another machine/);
    assert.match(row, /'part'\],$/);
  });

  it('is in the upstream.baseUrl row on /docs, with an address the check passes', () => {
    const row = docs.slice(docs.indexOf('<tr><td><code>upstream.baseUrl</code>'), docs.indexOf('</tr>', docs.indexOf('<tr><td><code>upstream.baseUrl</code>')));
    const url = row.match(/<code>(http:\/\/127\.0\.0\.1:\d+\/v1)<\/code>/)?.[1];
    assert.ok(url, row);
    assert.equal(upstreamPlaceLine({ tee: { mode: 'tdx' }, upstream: { baseUrl: url! } })?.ok, true);
    assert.match(row, /fails an address on another machine and notes one on a private network/);
    assert.equal(upstreamPlaceLine({ tee: { mode: 'tdx' }, upstream: { baseUrl: 'https://gpu.example.net/v1' } })?.ok, false);
    assert.equal(upstreamPlaceLine({ tee: { mode: 'tdx' }, upstream: { baseUrl: 'http://vllm:8000/v1' } })?.ok, null);
  });
});

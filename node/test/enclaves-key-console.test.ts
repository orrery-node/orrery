import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { enclavesHtml } from '../src/router/console.ts';
import { keyPinShown } from '../src/router/enclaves.ts';

const KEY = 'c3a91f0e5b7d24886e0f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f';
const IMG = 'aa'.repeat(48);
const row = (key: string | null | undefined, node = 'Vault Nine') => ({
  node, kind: 'Intel TDX + NVIDIA CC', image: IMG, ...(key === undefined ? {} : { key }), verified: true,
  reason: 'Intel TDX quote verified', checkedAt: '2026-12-20T17:00:00.000Z', privateModels: ['llama-3.3-70b'], sealed24h: 12,
});

test('the Enclaves panel has a key column right after the image, as orrery enclaves names the key after the image', () => {
  const html = enclavesHtml({ line: 'L', rows: [row(KEY)] });
  assert.ok(html.includes('<th>image</th><th>key</th><th>this router\'s check</th>'));
  assert.equal((html.match(/<th>/g) ?? []).length, 8);
});

test('each row names the first 16 characters of its key, the part x-orrery-enclave-key takes as it is, the whole key on the pointer', () => {
  const html = enclavesHtml({ line: 'L', rows: [row(KEY)] });
  assert.ok(html.includes(`<td title="${IMG}">${IMG.slice(0, 16)}…</td><td title="${KEY}">${keyPinShown(KEY)}</td><td><span class=go>verified</span>`));
  assert.equal(keyPinShown(KEY), KEY.slice(0, 16));
});

test('a row with no key, or anything but hex, says none instead of drawing it', () => {
  for (const k of [null, undefined, '', 'c3a91f0e', '<b>c3a91f0e5b7d2488</b>', KEY.toUpperCase()]) {
    const html = enclavesHtml({ line: 'L', rows: [row(k as string | null | undefined)] });
    assert.ok(html.includes(`${IMG.slice(0, 16)}…</td><td>none</td><td><span class=go>verified</span>`), String(k));
    assert.ok(!html.includes('<b>'));
  }
});

test('the panel the console inlines draws the key the same', () => {
  const served = { line: 'L', rows: [row(KEY), row(null, 'Harbor Nine')] };
  assert.equal(runInNewContext(`(${enclavesHtml.toString()})(r)`, { r: served }) as string, enclavesHtml(served));
});

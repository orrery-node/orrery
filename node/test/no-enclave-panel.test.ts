import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { enclavesHtml } from '../src/router/console.ts';

const row = { node: 'Vault Nine', kind: 'Intel TDX', image: 'ab'.repeat(24), verified: true, reason: 'Intel TDX quote verified', checkedAt: '2026-12-16T13:00:00.000Z', privateModels: ['llama-3.3-70b'], sealed24h: 4 };
const NE = 'No enclave this router verified serves bge-m3, deepseek-v3 and 4 more, so a :private request for any of them is refused until one does.';

test('the Enclaves panel names under its table the models no verified enclave serves, above the refused line', () => {
  const html = enclavesHtml({ line: 'L', rows: [row], noEnclave: { line: NE }, refused: { line: 'R' } });
  assert.ok(html.endsWith(`</tbody></table></div><p class="lede">${NE}</p><p class="lede refused">R</p>`));
  assert.ok(html.startsWith('<p class="lede">L</p><div class="wrap">'));
  assert.ok(enclavesHtml({ line: 'L', rows: [row], noEnclave: { line: NE } }).endsWith(`</tbody></table></div><p class="lede">${NE}</p>`));
});

test('with no enclave on the map the line still says what cannot go sealed, and a router with none to name shows the panel as before', () => {
  assert.equal(enclavesHtml({ line: 'L', rows: [], noEnclave: { line: 'a <b>' }, refused: { line: 'R' } }), '<p class="lede">L</p><p class="lede">a &lt;b&gt;</p><p class="lede refused">R</p>');
  const before = enclavesHtml({ line: 'L', rows: [row], refused: { line: 'R' } });
  assert.equal(enclavesHtml({ line: 'L', rows: [row], noEnclave: { line: null }, refused: { line: 'R' } }), before);
  assert.equal(enclavesHtml({ line: 'L', rows: [row], noEnclave: null, refused: { line: 'R' } }), before);
  assert.ok(before.endsWith('</tbody></table></div><p class="lede refused">R</p>'));
});

test('the console page runs the same function inlined, with no helper it needs from outside', () => {
  const src = `(${enclavesHtml.toString()})(r)`;
  const html = runInNewContext(src, { r: { line: 'L', rows: [row], noEnclave: { models: ['bge-m3'], line: NE }, refused: { line: 'R' } } }) as string;
  assert.equal(html, enclavesHtml({ line: 'L', rows: [row], noEnclave: { line: NE }, refused: { line: 'R' } }));
});

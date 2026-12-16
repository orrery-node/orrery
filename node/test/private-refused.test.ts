import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PrivateRefusals, privateRefusedLine } from '../src/router/private-refused.ts';
import { enclavesReport } from '../src/router/enclaves.ts';
import { enclavesHtml } from '../src/router/console.ts';

describe('requests that had to go sealed and found no verified enclave', () => {
  it('counts them by model, most first, with the last answer and when it was', () => {
    const p = new PrivateRefusals();
    p.note('deepseek-v3', 'no provider with a verified enclave serves deepseek-v3', 1_000);
    p.note('bge-m3', 'no provider with a verified enclave serves bge-m3', 2_000);
    p.note('deepseek-v3', 'no provider with a verified enclave serves deepseek-v3, and task t is private', 3_000);
    const rows = p.rows((m) => (m === 'bge-m3' ? ['Vault Nine'] : []));
    assert.equal(p.total, 3);
    assert.deepEqual(rows.map((r) => [r.model, r.refused, r.lastAt, r.servedNow]), [['deepseek-v3', 2, new Date(3_000).toISOString(), []], ['bge-m3', 1, new Date(2_000).toISOString(), ['Vault Nine']]]);
    assert.equal(rows[0].last, 'no provider with a verified enclave serves deepseek-v3, and task t is private');
  });

  it('keeps the 50 models refused most recently', () => {
    const p = new PrivateRefusals();
    for (let i = 0; i < 52; i++) p.note(`m${i}`, 'no', i);
    p.note('m0', 'no', 99);
    const models = p.rows(() => []).map((r) => r.model);
    assert.equal(models.length, 50);
    assert.ok(models.includes('m0') && !models.includes('m1') && !models.includes('m2') && models.includes('m51'));
  });

  it('says which of the models a verified enclave serves now, and which still have none', () => {
    assert.equal(privateRefusedLine([]), '');
    assert.equal(privateRefusedLine([{ model: 'deepseek-v3', refused: 1, servedNow: [] }]),
      'Since this router started, 1 request that had to go sealed found no verified enclave serving its model, so nothing was sent: deepseek-v3 (1). No verified enclave serves it yet.');
    assert.equal(privateRefusedLine([{ model: 'deepseek-v3', refused: 4, servedNow: [] }, { model: 'bge-m3', refused: 1, servedNow: [] }]),
      'Since this router started, 5 requests that had to go sealed found no verified enclave serving their model, so nothing was sent: deepseek-v3 (4), bge-m3 (1). None of them has a verified enclave yet.');
    assert.equal(privateRefusedLine([{ model: 'deepseek-v3', refused: 4, servedNow: [] }, { model: 'qwen3-32b', refused: 2, servedNow: ['Vault Nine', 'Ironbridge', 'Kestrel'] }]),
      'Since this router started, 6 requests that had to go sealed found no verified enclave serving their model, so nothing was sent: deepseek-v3 (4), qwen3-32b (2). A verified enclave serves qwen3-32b at Vault Nine and 2 more now; deepseek-v3 still has none.');
    assert.equal(privateRefusedLine([{ model: 'qwen3-32b', refused: 2, servedNow: ['Vault Nine'] }]),
      'Since this router started, 2 requests that had to go sealed found no verified enclave serving their model, so nothing was sent: qwen3-32b (2). A verified enclave serves it now (qwen3-32b at Vault Nine), so the same request would be sealed today.');
    const many = Array.from({ length: 7 }, (_, i) => ({ model: `m${i}`, refused: 1, servedNow: [] }));
    assert.match(privateRefusedLine(many), /: m0 \(1\), m1 \(1\), m2 \(1\), m3 \(1\), m4 \(1\), and 2 more models\. None of them has a verified enclave yet\.$/);
  });

  it('ends orrery enclaves and the Enclaves panel with that line, and leaves both as they were when there is none', () => {
    const refused = { line: 'Since this router started, 1 request that had to go sealed found no verified enclave serving its model, so nothing was sent: deepseek-v3 (1). No verified enclave serves it yet.' };
    const row = { node: 'Vault Nine', address: 'x', kind: 'Intel TDX', image: 'ab'.repeat(24), verified: true, dev: false, reason: 'hardware report verified', checkedAt: null, privateModels: ['qwen3-32b'], sealed24h: 0 };
    assert.deepEqual(enclavesReport({ line: 'L', rows: [row], refused }).slice(-1), [refused.line]);
    assert.equal(enclavesReport({ line: 'L', rows: [row] }).length, 2);
    assert.equal(enclavesReport({ line: 'L', rows: [], refused }).join('|'), `L|${refused.line}`);
    const html = enclavesHtml({ line: 'L', rows: [row], refused });
    assert.ok(html.startsWith('<p class="lede">L</p><div class="wrap">') && html.endsWith(`</tbody></table></div><p class="lede refused">${refused.line}</p>`));
    assert.equal(enclavesHtml({ line: 'L', rows: [], refused: { line: 'a <b>' } }), '<p class="lede">L</p><p class="lede refused">a &lt;b&gt;</p>');
    assert.ok(enclavesHtml({ line: 'L', rows: [row] }).endsWith('</tbody></table></div>'));
  });
});

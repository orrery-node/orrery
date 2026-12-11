import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { keptJson, keptStatusLine, nodeKept } from '../src/provider/kept.ts';

const trip = (at: number) => JSON.stringify({ at, model: 'qwen3-32b', provider: 'p', providerName: 'p', inputTokens: 120, outputTokens: 40, cost: '9', ttftMs: 210 });

test('provider status says the same of the folder, under the last answer, and its JSON gives a monitor clean and the answers held', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kept-'));
  writeFileSync(join(dir, 'served.jsonl'), `${Array.from({ length: 1_204 }, (_, i) => trip(i)).join('\n')}\n`);
  const clean = nodeKept(dir);
  assert.equal(keptStatusLine(clean), `  kept here             ${dir}: 1,204 answers served, 0 payouts, 0 refusals, 0 days of books · models, token counts, prices, timings and payouts, never a prompt or an answer (every line read)`);
  assert.deepEqual(keptJson(clean), { clean: true, answers: 1_204, detail: clean!.detail });
  writeFileSync(join(dir, 'refused.jsonl'), `${JSON.stringify({ at: 3, model: 'm', answer: 'hi' })}\n`);
  const dirty = nodeKept(dir);
  assert.equal(keptStatusLine(dirty), `  kept here             ✗ ${dirty!.detail}`);
  assert.deepEqual(keptJson(dirty), { clean: false, answers: null, detail: dirty!.detail });
  writeFileSync(join(dir, 'refused.jsonl'), '');
  writeFileSync(join(dir, 'served.jsonl'), `${trip(1)}\n`);
  assert.equal(keptJson(nodeKept(dir))?.answers, 1);
  assert.equal(keptStatusLine(nodeKept(join(dir, 'gone'))), null);
  assert.equal(keptJson(null), null);
});

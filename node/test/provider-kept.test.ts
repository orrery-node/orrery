import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { nodeKept } from '../src/provider/kept.ts';

const trip = (at: number) => JSON.stringify({ at, model: 'qwen3-32b', provider: 'p', providerName: 'p', inputTokens: 120, outputTokens: 40, cost: '9', ttftMs: 210 });

test('counts what the node keeps, the rolled-over log included, and finds no prompt in it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kept-'));
  writeFileSync(join(dir, 'served.jsonl.1'), `${trip(1)}\n${trip(2)}\n`);
  writeFileSync(join(dir, 'served.jsonl'), `${trip(3)}\n\n`);
  writeFileSync(join(dir, 'payouts.jsonl'), `${JSON.stringify({ at: 4, units: '18', channels: 1, tx: 'abc' })}\n`);
  writeFileSync(join(dir, 'days.jsonl'), `${JSON.stringify({ day: '2026-12-10', answers: 3, billed: '27', payouts: 1, paid: '18' })}\n`);
  assert.deepEqual(nodeKept(dir), {
    ok: null,
    what: 'kept here',
    detail: `${dir}: 3 answers served, 1 payout, 0 refusals, 1 day of books · models, token counts, prices, timings and payouts, never a prompt or an answer (every line read)`,
  });
});

test('a line carrying the words of a request, however deep, fails the line and says where it is', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kept-'));
  writeFileSync(join(dir, 'served.jsonl'), `${trip(1)}\n${JSON.stringify({ at: 2, model: 'm', extra: [{ messages: [{ role: 'user' }] }] })}\n`);
  writeFileSync(join(dir, 'refused.jsonl'), `${JSON.stringify({ at: 3, model: 'm', kind: 'context', prompt: 'hello' })}\n`);
  const line = nodeKept(dir)!;
  assert.equal(line.ok, false);
  assert.match(line.detail, /served\.jsonl line 2 has "extra\.messages"; refused\.jsonl line 1 has "prompt"\. The node never writes a prompt or an answer/);
});

test('inputTokens and outputTokens are counts, not text; a line that is not JSON is named, not counted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kept-'));
  writeFileSync(join(dir, 'served.jsonl'), `${trip(1)}\nnot json\n`);
  const line = nodeKept(dir)!;
  assert.equal(line.ok, null);
  assert.match(line.detail, /: 1 answer served, 0 payouts, 0 refusals, 0 days of books · 1 line not JSON, not counted · /);
});

test('no folder yet, no line', () => {
  assert.equal(nodeKept(join(tmpdir(), 'kept-none-here-at-all')), null);
});

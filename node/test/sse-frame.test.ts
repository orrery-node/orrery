import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextWithin, sseFrame } from '../src/sse.ts';

test('a server-sent event frame carries its data, an event name only when given, and ends with a blank line', () => {
  assert.equal(sseFrame('{"x":1}'), 'data: {"x":1}\n\n');
  assert.equal(sseFrame('[DONE]', 'done'), 'event: done\ndata: [DONE]\n\n');
  assert.equal(sseFrame('', ''), 'data: \n\n');
});

async function* slow(ms: number) { await new Promise((r) => setTimeout(r, ms)); yield 'late'; }
async function* now() { yield 'first'; }

test('the next event of a stream comes back when it arrives in time, and the stream ending is said as done', async () => {
  const it = now();
  assert.deepEqual(await nextWithin(it, 1_000), { value: 'first', done: false });
  assert.deepEqual(await nextWithin(it, 1_000), { value: undefined, done: true });
});

test('a stream that says nothing within the wait gives null without waiting for it, and the read it gave up on keeps that event', async () => {
  const it = slow(400);
  const started = Date.now();
  assert.equal(await nextWithin(it, 10), null);
  assert.ok(Date.now() - started < 300);
  assert.deepEqual(await nextWithin(it, 1_000), { value: undefined, done: true });
});

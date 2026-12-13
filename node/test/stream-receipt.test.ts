import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asksReceipt, readReceipt, receiptFrame } from '../src/router/streamreceipt.ts';

const r = { node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'llama-3.3-70b', cost: '0.000031', ttftMs: 12, resumed: [{ from: 'Ironbridge Compute', chars: 34 }] };

test('a receipt is one SSE comment line that a stream reader skips, and reads back whole', () => {
  const f = receiptFrame(r);
  assert.ok(f.startsWith(': orrery {'));
  assert.ok(f.endsWith('\n\n'));
  assert.equal(f.trimEnd().split('\n').length, 1);
  assert.deepEqual(readReceipt(f.trimEnd()), r);
});

test('lines that are not a receipt read as null', () => {
  assert.equal(readReceipt('data: {"choices":[]}'), null);
  assert.equal(readReceipt(': keep-alive'), null);
  assert.equal(readReceipt(': orrery not json'), null);
  assert.equal(readReceipt(': orrery {"node":"x"}'), null);
  assert.equal(readReceipt('data: [DONE]'), null);
});

test('only x-orrery-receipt: 1 asks for it', () => {
  assert.equal(asksReceipt('1'), true);
  assert.equal(asksReceipt([' 1 ']), true);
  assert.equal(asksReceipt(undefined), false);
  assert.equal(asksReceipt('true'), false);
  assert.equal(asksReceipt('0'), false);
});

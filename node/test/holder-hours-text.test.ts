import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holderContextNote, holderContextRefusal, holderHoursLastEnd, holderHoursText } from '../src/manifest.ts';

const at = (iso: string) => Date.parse(iso);

test('the holder hours a node lists last ended today when today\u2019s end has passed, yesterday before it', () => {
  const h = { from: '14:00', to: '16:00' };
  assert.equal(holderHoursLastEnd(h, at('2026-12-21T17:30:00Z')), '2026-12-21T16:00:00.000Z');
  assert.equal(holderHoursLastEnd(h, at('2026-12-21T15:00:00Z')), '2026-12-20T16:00:00.000Z');
  assert.equal(holderHoursLastEnd(h, at('2026-12-21T16:00:00Z')), '2026-12-21T16:00:00.000Z');
});

test('holder hours that run past midnight end on the morning they reach, across a month too', () => {
  const h = { from: '22:00', to: '02:00' };
  assert.equal(holderHoursLastEnd(h, at('2026-12-21T01:00:00Z')), '2026-12-20T02:00:00.000Z');
  assert.equal(holderHoursLastEnd(h, at('2026-12-21T03:00:00Z')), '2026-12-21T02:00:00.000Z');
  assert.equal(holderHoursLastEnd(h, at('2027-01-01T00:30:00Z')), '2026-12-31T02:00:00.000Z');
});

test('the hours and the longer prompts holders get are said in the words a refusal uses', () => {
  assert.equal(holderHoursText({ from: '14:00', to: '16:00' }), 'from 14:00 to 16:00 UTC every day');
  assert.equal(holderContextNote(131_072, 'at this node', 'OREY'), ' A wallet that gets the $OREY holder price can send up to 131,072 tokens to this model at this node.');
  const refusal = holderContextRefusal({ context: 8_192, holderContext: 32_768 }, 0, 9_000, 'OREY');
  assert.ok(refusal?.endsWith(holderContextNote(32_768, 'at this node', 'OREY')));
});

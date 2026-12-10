import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { holderHoursCountSentence } from '../src/provider/console.ts';

describe('what a node\'s holder hours did, in its console and orrery provider status', () => {
  it('says the hours and what it answered and turned away in them since the node started', () => {
    assert.equal(holderHoursCountSentence({ from: '14:00', to: '16:00', answered: 12, refused: 3 }),
      'Kept for $OREY holders from 14:00 to 16:00 UTC every day: answered 12 for holders and turned away 3 without the holder price in those hours, since the node started.');
    assert.equal(holderHoursCountSentence({ from: '22:00', to: '02:00', answered: 0, refused: 1 }),
      'Kept for $OREY holders from 22:00 to 02:00 UTC every day: answered 0 for holders and turned away 1 without the holder price in those hours, since the node started.');
  });
  it('says nothing before it counted any, or without hours', () => {
    assert.equal(holderHoursCountSentence({ from: '14:00', to: '16:00', answered: 0, refused: 0 }), '');
    assert.equal(holderHoursCountSentence(null), '');
    assert.equal(holderHoursCountSentence(undefined), '');
  });
});

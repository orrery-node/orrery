import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holdersFirstWindowSentence } from '../src/provider/console.ts';

describe("a node's holders-first window, in its console and provider status", () => {
  const until = '2026-12-08T14:00:00Z';
  const before = Date.parse('2026-12-08T09:00:00Z');
  const after = Date.parse('2026-12-08T14:00:01Z');

  it('says until when and what it answered and turned away while it is open to holders first', () => {
    assert.equal(holdersFirstWindowSentence({ until, answered: 12, refused: 3 }, before),
      'Open to $OREY holders first until 8 Dec 14:00 UTC: answered 12 for holders and turned away 3 without the holder price, since the node started.');
    assert.equal(holdersFirstWindowSentence({ until, answered: 0, refused: 0 }, before),
      'Open to $OREY holders first until 8 Dec 14:00 UTC: answered 0 for holders and turned away 0 without the holder price, since the node started.');
  });

  it('says it is open to every wallet with the same counts once the window ends, and nothing when it counted none', () => {
    assert.equal(holdersFirstWindowSentence({ until, answered: 12, refused: 3 }, after),
      'Open to every wallet since 8 Dec 14:00 UTC; while $OREY holders came first it answered 12 for holders and turned away 3 without the holder price.');
    assert.equal(holdersFirstWindowSentence({ until, answered: 0, refused: 0 }, after), '');
    assert.equal(holdersFirstWindowSentence(null, before), '');
    assert.equal(holdersFirstWindowSentence({ until: 'soon', answered: 1, refused: 0 }, before), '');
  });
});

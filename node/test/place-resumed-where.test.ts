import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { placeResumedAt, placeResumedAtLine } from '../src/spend.ts';
import { spendText } from '../src/mcp.ts';
import { heldNote } from '../src/router/console.ts';

const now = Date.parse('2026-12-07T22:00:00Z');
const base = { model: 'm', provider: 'Abc123xyz', inputTokens: 1, outputTokens: 1, cost: '0.000010' };

describe('where the answers that went back to a kept place came from', () => {
  it('names the busy nodes that kept the place, the most answers first, only those in the window', () => {
    const trips = [
      { ...base, at: now - 1000, providerName: 'Long Haul', placeResumed: true },
      { ...base, at: now - 2000, providerName: 'Long Haul', placeResumed: true },
      { ...base, at: now - 3000, providerName: 'Beacon Lanes', placeResumed: true },
      { ...base, at: now - 4000, providerName: 'Quick Step' },
      { ...base, at: now - 9 * 86_400_000, providerName: 'Old Rack', placeResumed: true },
    ];
    const at = placeResumedAt(trips, 7 * 86_400_000, now);
    assert.deepEqual(at, [{ name: 'Long Haul', answers: 2 }, { name: 'Beacon Lanes', answers: 1 }]);
    assert.equal(placeResumedAtLine(at), 'Where: Long Haul (2 answers), Beacon Lanes (1 answer).');
    assert.equal(placeResumedAtLine([]), '');
  });

  it('goes under the count in the spend tool and the router console', () => {
    const placeResumed = { answers: 2, line: '2 of these answers went back to places busy nodes kept for you between the steps of a job, for holding $OREY.', atLine: 'Where: Long Haul (2 answers).' };
    const total = { key: 'total', answers: 2, inputTokens: 1, outputTokens: 1, usd: '0.00', cacheKept: 0 };
    const said = spendText({ since: '24h', by: 'model', rows: [], total, placeResumed } as Parameters<typeof spendText>[0]).split('\n');
    assert.equal(said[said.indexOf(placeResumed.line) + 1], placeResumed.atLine);
    assert.ok(heldNote({ placeResumed }).includes(`${placeResumed.line} ${placeResumed.atLine}`));
  });
});

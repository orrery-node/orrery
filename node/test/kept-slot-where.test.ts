import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { keptSlotAt, keptSlotAtLine } from '../src/spend.ts';
import { spendText } from '../src/mcp.ts';
import { heldNote } from '../src/router/console.ts';

const now = Date.parse('2026-12-07T21:00:00Z');
const base = { model: 'm', provider: 'Abc123xyz', inputTokens: 1, outputTokens: 1, cost: '0.000010' };

describe('where the answers from slots kept for $OREY holders came from', () => {
  it('names the busy nodes, the most answers first, only those in the window', () => {
    const trips = [
      { ...base, at: now - 1000, providerName: 'Halo Compute', keptSlot: true },
      { ...base, at: now - 2000, providerName: 'Beacon Lanes', keptSlot: true },
      { ...base, at: now - 3000, providerName: 'Beacon Lanes', keptSlot: true },
      { ...base, at: now - 4000, providerName: 'Quiet Rack' },
      { ...base, at: now - 9 * 86_400_000, providerName: 'Old Rack', keptSlot: true },
    ];
    const at = keptSlotAt(trips, 7 * 86_400_000, now);
    assert.deepEqual(at, [{ name: 'Beacon Lanes', answers: 2 }, { name: 'Halo Compute', answers: 1 }]);
    assert.equal(keptSlotAtLine(at), 'Where: Beacon Lanes (2 answers), Halo Compute (1 answer).');
  });

  it('keeps to three nodes and counts the rest, and says nothing with none', () => {
    const at = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name, answers: 1 }));
    assert.equal(keptSlotAtLine(at), 'Where: A (1 answer), B (1 answer), C (1 answer) and 2 more nodes.');
    assert.equal(keptSlotAtLine([]), '');
    assert.deepEqual(keptSlotAt([{ ...base, at: now, providerName: '', keptSlot: true }], 60_000, now), [{ name: 'Abc123\u2026', answers: 1 }]);
  });

  it('goes under the count in the spend tool and the router console', () => {
    const keptSlot = { answers: 2, line: '2 of these answers came from slots busy nodes keep for $OREY holders, with every other slot taken.', atLine: 'Where: Beacon Lanes (2 answers).' };
    const total = { key: 'total', answers: 2, inputTokens: 1, outputTokens: 1, usd: '0.00', cacheKept: 0 };
    const said = spendText({ since: '24h', by: 'model', rows: [], total, keptSlot } as Parameters<typeof spendText>[0]).split('\n');
    assert.equal(said[said.indexOf(keptSlot.line) + 1], keptSlot.atLine);
    assert.ok(heldNote({ keptSlot }).includes(`${keptSlot.line} ${keptSlot.atLine}`));
  });
});

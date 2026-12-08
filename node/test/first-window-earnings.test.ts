import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { nodeHeldNote } from '../src/provider/console.ts';
import { appendTrip, firstWindowAnswers, firstWindowNodeLine, holderNodeLines, readTrips, type LoggedTrip } from '../src/spend.ts';

const trip = (at: number, more: Partial<LoggedTrip> = {}): LoggedTrip => ({ at, model: 'qwen3-8b-dawn', provider: 'p', providerName: 'p', inputTokens: 10, outputTokens: 16, cost: '0.000004', ...more });

describe("a node's answers to $OREY holders while it is open to them first, in its own log", () => {
  it('are written to the log and read back, so a restart keeps them', () => {
    const dir = mkdtempSync(join(tmpdir(), 'first-window-'));
    try {
      const log = join(dir, 'served.jsonl');
      appendTrip(log, trip(1_000, { off: 3500, firstWindow: true }));
      appendTrip(log, trip(2_000, { off: 3500 }));
      const back = readTrips(log);
      assert.equal(back[0].firstWindow, true);
      assert.equal(back[1].firstWindow, undefined);
      assert.equal(firstWindowAnswers(back, 10_000, 5_000), 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('are counted in the window and said under the earnings, in the --holder view and in the console note', () => {
    const now = 100_000;
    const trips = [trip(now - 1_000, { off: 3500, saved: '0.000002', firstWindow: true }), trip(now - 2_000, { off: 3500, saved: '0.000002', firstWindow: true }), trip(now - 90_000, { firstWindow: true }), trip(now - 500)];
    assert.equal(firstWindowAnswers(trips, 60_000, now), 2);
    assert.equal(firstWindowNodeLine(0), '');
    assert.equal(firstWindowNodeLine(1), 'One of these answers went to a $OREY holder while this node was open to holders first.');
    assert.equal(firstWindowNodeLine(3), '3 of these answers went to $OREY holders while this node was open to them first.');
    assert.ok(holderNodeLines(trips, 60_000, now).includes('2 of these answers went to $OREY holders while this node was open to them first.'));
    assert.equal(nodeHeldNote({ firstWindow: { answers: 3, line: firstWindowNodeLine(3) } }), '3 of these answers went to $OREY holders while this node was open to them first.');
    assert.equal(nodeHeldNote({ firstWindow: { answers: 0, line: '' } }), '');
  });
});

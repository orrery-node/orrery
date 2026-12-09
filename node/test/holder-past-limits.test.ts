import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

describe('a node\'s earnings count the answers it gave $OREY holders past what other wallets get', () => {
  it('counts prompts past the context and answers past the tokens out, says each, and the console note joins them', async () => {
    const { holderNodeLines, longerAnswers, longerNodeLine, roomierAnswers, roomierNodeLine } = await import('../src/spend.ts');
    const { nodeHeldNote } = await import('../src/provider/console.ts');
    const now = 1_000_000_000;
    const trip = (x: object) => ({ at: now - 60_000, model: 'qwen3-roomy', provider: 'p', providerName: 'p', inputTokens: 10, outputTokens: 10, cost: '0', ...x });
    const trips = [trip({ roomierThan: 1_024 }), trip({ roomierThan: 1_024 }), trip({ model: 'qwen3-long', longerThan: 2_048 }), trip({}), trip({ at: now - 3 * 86_400_000, roomierThan: 1_024 })];
    assert.equal(roomierAnswers(trips, 86_400_000, now), 2);
    assert.equal(longerAnswers(trips, 86_400_000, now), 1);
    assert.equal(roomierNodeLine(1), 'One of these answers took a prompt longer than other wallets can send, because the wallet holds $OREY.');
    assert.equal(roomierNodeLine(2), '2 of these answers took prompts longer than other wallets can send, because the wallets hold $OREY.');
    assert.equal(longerNodeLine(1), 'One of these answers ran past the tokens out other wallets get, because the wallet holds $OREY.');
    assert.equal(roomierNodeLine(0) + longerNodeLine(0), '');
    const lines = holderNodeLines(trips as Parameters<typeof holderNodeLines>[0], 86_400_000, now);
    assert.ok(lines.includes(roomierNodeLine(2)) && lines.includes(longerNodeLine(1)));
    assert.ok(!holderNodeLines([trip({})] as Parameters<typeof holderNodeLines>[0], 86_400_000, now).some((l) => /longer|ran past/.test(l)));
    assert.equal(nodeHeldNote({ roomier: { answers: 2, line: roomierNodeLine(2) }, longer: { answers: 1, line: longerNodeLine(1) } }), roomierNodeLine(2) + ' ' + longerNodeLine(1));
    assert.equal(nodeHeldNote({ roomier: { answers: 0, line: '' } }), '');
  });

  it('keeps both marks in the node\'s log of answers, so its earnings count them after a restart', async () => {
    const { appendTrip, longerAnswers, readTrips, roomierAnswers } = await import('../src/spend.ts');
    const dir = mkdtempSync(join(tmpdir(), 'past-limits-'));
    try {
      const path = join(dir, 'served.jsonl');
      const at = Date.now();
      appendTrip(path, { at, model: 'qwen3-roomy', provider: 'p', providerName: 'p', inputTokens: 2_608, outputTokens: 16, cost: '0', roomierThan: 1_024 } as Parameters<typeof appendTrip>[1]);
      appendTrip(path, { at, model: 'qwen3-long', provider: 'p', providerName: 'p', inputTokens: 20, outputTokens: 3_000, cost: '0', longerThan: 2_048 } as Parameters<typeof appendTrip>[1]);
      const back = readTrips(path);
      assert.equal(back[0].roomierThan, 1_024);
      assert.equal(back[1].longerThan, 2_048);
      assert.equal(roomierAnswers(back, 86_400_000), 1);
      assert.equal(longerAnswers(back, 86_400_000), 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

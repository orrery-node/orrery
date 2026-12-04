import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendTrip, lanEarnedSentence, lanSpend, lanSpendLine, readTrips, spendCsv, summarize } from '../src/spend.ts';
import { handle, spendText } from '../src/mcp.ts';

const trip = (at: number, cost: string, lan = false) => ({ at, model: 'm', provider: 'p', providerName: 'P', inputTokens: 10, outputTokens: 5, cost, ...(lan ? { lan: true } : {}) }) as never;

describe('what part of the bill came from nodes on this network', () => {
  it('counts the answers from nodes on this network in the window and what they cost, and says it under the total', () => {
    const now = Date.parse('2026-11-28T23:00:00Z');
    const trips = [trip(now - 60_000, '0.000030', true), trip(now - 120_000, '0.000020'), trip(now - 180_000, '0.000022', true), trip(now - 3 * 86_400_000, '0.001000', true)];
    const p = lanSpend(trips, 86_400_000, now);
    assert.deepEqual(p, { answers: 2, units: 52n });
    assert.equal(lanSpendLine(p, { answers: 3 }), '2 of these 3 answers came from nodes on this network, $0.000052 of the total.');
    assert.equal(lanSpendLine({ answers: 1, units: 7n }, { answers: 1 }), '1 of these 1 answer came from nodes on this network, $0.000007 of the total.');
  });

  it('says nothing when no answer came from this network', () => {
    assert.equal(lanSpendLine({ answers: 0, units: 0n }, { answers: 5 }), '');
    assert.deepEqual(lanSpend([], 86_400_000), { answers: 0, units: 0n });
  });

  it('the spend tool in orrery mcp says it under the total, after the enclave line', () => {
    const t = spendText({ since: '7d', by: 'model', rows: [{ key: 'gpt-oss-120b', answers: 3, usd: '0.000072' }], total: { key: 'total', answers: 3, usd: '0.000072' }, private: { answers: 1, line: 'P' }, lan: { answers: 2, line: '2 of these 3 answers came from nodes on this network, $0.000052 of the total.' } });
    const lines = t.split('\n');
    assert.equal(lines.at(-1), '2 of these 3 answers came from nodes on this network, $0.000052 of the total.');
    assert.equal(lines.at(-2), 'P');
    assert.ok(!spendText({ since: '7d', by: 'model', rows: [{ key: 'm', answers: 1, usd: '0.000001' }], total: { key: 'total', answers: 1, usd: '0.000001' }, lan: { answers: 0, line: '' } }).includes('this network'));
  });

  it('the trip log keeps which answers came from this network, so orrery spend can read them back', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-lan-')), 'trips.jsonl');
    const now = Date.now();
    appendTrip(path, trip(now, '0.000030', true));
    appendTrip(path, trip(now, '0.000020'));
    const back = readTrips(path);
    assert.deepEqual(back.map((t) => !!t.lan), [true, false]);
    assert.deepEqual(lanSpend(back, 86_400_000, now + 1), { answers: 1, units: 30n });
  });

  it('orrery spend --by network splits what nodes on this network answered from everyone else', () => {
    const now = Date.parse('2026-11-29T19:00:00Z');
    const trips = [trip(now - 60_000, '0.000030', true), trip(now - 120_000, '0.000020'), trip(now - 180_000, '0.000022', true), trip(now - 240_000, '0.000100')];
    const { rows, total } = summarize(trips, 'network', 86_400_000, now);
    assert.deepEqual(rows.map((r) => [r.key, r.answers, r.units]), [['elsewhere', 2, 120n], ['this network', 2, 52n]]);
    assert.equal(total.answers, 4);
    assert.equal(spendCsv(rows, 'network').split('\n')[0], 'network,answers,input_tokens,output_tokens,paid_usdc');
  });

  it('the spend tool in orrery mcp asks the router for by=network', async () => {
    const asked: string[] = [];
    const fetchFn = async (url: string) => {
      asked.push(url);
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ since: '24h', by: 'network', rows: [], total: { key: 'total', answers: 0, usd: '0.000000' } }) };
    };
    await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { by: 'network' } } }, 'http://r', fetchFn as never, '0');
    assert.match(asked[0], /[?&]by=network(&|$)/);
  });
});

describe('a node\u2019s earnings by network', () => {
  it('splits what routers on its own network were billed at its address there from the rest, and the log keeps the mark', () => {
    const dir = mkdtempSync(join(tmpdir(), 'served-'));
    const now = Date.now();
    const at = (n: number) => now - n * 1_000;
    appendTrip(join(dir, 'served.jsonl'), { at: at(30), model: 'llama-3.3-70b', provider: 'ch1', providerName: 'ch1', inputTokens: 10, outputTokens: 20, cost: '0.000010', lan: true });
    appendTrip(join(dir, 'served.jsonl'), { at: at(20), model: 'llama-3.3-70b', provider: 'ch1', providerName: 'ch1', inputTokens: 10, outputTokens: 20, cost: '0.000010', lan: true });
    appendTrip(join(dir, 'served.jsonl'), { at: at(10), model: 'llama-3.3-70b', provider: 'ch2', providerName: 'ch2', inputTokens: 10, outputTokens: 20, cost: '0.000030' });
    const trips = readTrips(join(dir, 'served.jsonl'));
    assert.deepEqual(trips.map((t) => !!t.lan), [true, true, false]);
    const { rows, total } = summarize(trips, 'network', 86_400_000, now);
    assert.deepEqual(rows.map((r) => [r.key, r.answers]).sort(), [['elsewhere', 1], ['this network', 2]]);
    assert.equal(total.answers, 3);
  });
});

describe('a node\u2019s line for what routers on its network were billed', () => {
  it('counts them against all the answers, and says nothing when none came that way', () => {
    assert.equal(lanEarnedSentence(2, '0.000012', 79), '2 of these 79 answers came from routers on this network, at this node\u2019s address there: $0.000012 billed.');
    assert.equal(lanEarnedSentence(1, '0.000006', 1), '1 of these 1 answer came from routers on this network, at this node\u2019s address there: $0.000006 billed.');
    assert.equal(lanEarnedSentence(0, '0.000000', 79), '');
  });
});

describe('the answers from nodes on your network at your $OREY holder price', () => {
  it('counts them and says so on the line under the spend total', async () => {
    const { lanHeld } = await import('../src/spend.ts');
    const now = 1_800_000_000_000;
    const trip = (lan: boolean, off: number, ago: number) => ({ at: now - ago, model: 'm', provider: 'p', providerName: 'P', inputTokens: 1, outputTokens: 1, cost: '0.000010', ...(lan ? { lan: true } : {}), ...(off ? { off } : {}) });
    const trips = [trip(true, 3_500, 1_000), trip(true, 0, 2_000), trip(false, 3_500, 3_000), trip(true, 1_000, 90_000_000)] as Parameters<typeof lanHeld>[0];
    assert.equal(lanHeld(trips, 86_400_000, now), 1);
    assert.equal(lanSpendLine({ answers: 2, units: 52n }, { answers: 41 }, 1), '2 of these 41 answers came from nodes on this network, $0.000052 of the total; 1 of them at your $OREY holder price.');
    assert.equal(lanSpendLine({ answers: 3, units: 52n }, { answers: 41 }, 3), '3 of these 41 answers came from nodes on this network, $0.000052 of the total; all 3 at your $OREY holder price.');
    assert.equal(lanSpendLine({ answers: 1, units: 7n }, { answers: 9 }, 1), '1 of these 9 answers came from nodes on this network, $0.000007 of the total; that one at your $OREY holder price.');
    assert.equal(lanSpendLine({ answers: 2, units: 52n }, { answers: 41 }, 0), '2 of these 41 answers came from nodes on this network, $0.000052 of the total.');
  });
});

describe('a node\u2019s earnings from routers on its network at its $OREY holder price', () => {
  it('says how many of those answers went at the holder price, in the line the node console runs too', () => {
    assert.equal(lanEarnedSentence(2, '0.000012', 79, 1), '2 of these 79 answers came from routers on this network, at this node\u2019s address there: $0.000012 billed; 1 of them at the $OREY holder price.');
    assert.equal(lanEarnedSentence(3, '0.000018', 79, 3), '3 of these 79 answers came from routers on this network, at this node\u2019s address there: $0.000018 billed; all 3 at the $OREY holder price.');
    assert.equal(lanEarnedSentence(1, '0.000006', 9, 1), '1 of these 9 answers came from routers on this network, at this node\u2019s address there: $0.000006 billed; that one at the $OREY holder price.');
    assert.equal(lanEarnedSentence(2, '0.000012', 79, 0), '2 of these 79 answers came from routers on this network, at this node\u2019s address there: $0.000012 billed.');
  });
});

describe('what your $OREY holder price took off the answers from nodes on your network', () => {
  it('adds up the saving the log keeps on those answers and puts it beside the holder count on the line under the spend total', async () => {
    const { lanHeldSaved } = await import('../src/spend.ts');
    const now = 1_800_000_000_000;
    const trip = (lan: boolean, saved: string | null, ago: number) => ({ at: now - ago, model: 'm', provider: 'p', providerName: 'P', inputTokens: 1, outputTokens: 1, cost: '0.000010', ...(lan ? { lan: true } : {}), ...(saved ? { off: 3_500, saved } : {}) });
    const trips = [trip(true, '0.000012', 1_000), trip(true, '0.000006', 2_000), trip(true, null, 3_000), trip(false, '0.000005', 4_000), trip(true, '0.000009', 90_000_000)] as Parameters<typeof lanHeldSaved>[0];
    assert.equal(lanHeldSaved(trips, 86_400_000, now), 18n);
    assert.equal(lanHeldSaved([], 86_400_000, now), 0n);
    assert.equal(lanSpendLine({ answers: 3, units: 52n }, { answers: 41 }, 2, 18n), '3 of these 41 answers came from nodes on this network, $0.000052 of the total; 2 of them at your $OREY holder price, $0.000018 off.');
    assert.equal(lanSpendLine({ answers: 1, units: 7n }, { answers: 9 }, 1, 4n), '1 of these 9 answers came from nodes on this network, $0.000007 of the total; that one at your $OREY holder price, $0.000004 off.');
    assert.equal(lanSpendLine({ answers: 2, units: 52n }, { answers: 41 }, 1, 0n), '2 of these 41 answers came from nodes on this network, $0.000052 of the total; 1 of them at your $OREY holder price.');
    assert.equal(lanSpendLine({ answers: 2, units: 52n }, { answers: 41 }, 0, 18n), '2 of these 41 answers came from nodes on this network, $0.000052 of the total.');
  });
});

describe('a node\u2019s earnings on what its holder price took off for routers on its own network', () => {
  it('adds the dollars to the line', async () => {
    const { lanEarnedSentence: said } = await import('../src/spend.ts');
    assert.equal(said(1, '0.000008', 1, 1, '0.000004'), '1 of these 1 answer came from routers on this network, at this node\u2019s address there: $0.000008 billed; that one at the $OREY holder price, $0.000004 off.');
    assert.equal(said(2, '0.000012', 79, 1, '0.000004'), '2 of these 79 answers came from routers on this network, at this node\u2019s address there: $0.000012 billed; 1 of them at the $OREY holder price, $0.000004 off.');
    assert.equal(said(2, '0.000012', 79, 1, '0.000000'), '2 of these 79 answers came from routers on this network, at this node\u2019s address there: $0.000012 billed; 1 of them at the $OREY holder price.');
    assert.equal(said(2, '0.000012', 79, 1, '<b>1</b>'), '2 of these 79 answers came from routers on this network, at this node\u2019s address there: $0.000012 billed; 1 of them at the $OREY holder price.');
    assert.equal(said(2, '0.000012', 79, 0, '0.000004'), '2 of these 79 answers came from routers on this network, at this node\u2019s address there: $0.000012 billed.');
  });
});

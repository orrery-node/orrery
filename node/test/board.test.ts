import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { boardRows, dollars, firstWord, inOrder, landed, LOOKED_AT, middle, modelBoard, perMillion, type BoardEntry } from '../../web/src/lib/board.ts';

// The board on /network: every node there is, and nothing that is not there.
const now = Date.UTC(2026, 11, 25, 12, 0, 0), day = 86_400_000;
const node = (address: string, daysAgo: number, more: { off?: boolean; paid?: bigint; payouts?: bigint; lastPaid?: number; models?: [string, number, number][]; enclave?: boolean } = {}): BoardEntry => ({
  address,
  manifest: more.off ? null : { name: `Node ${address}`, models: (more.models ?? [['a', 100_000, 200_000]]).map(([id, input, output]) => ({ id, context: 32_768, price: { input, output } })) },
  ...(more.off ? { problem: 'fetch failed' } : {}),
  tee: more.enclave ? { verified: true } : null,
  account: { registeredAt: BigInt((now - daysAgo * day) / 1000), settled: more.paid ?? 0n, active: true, lastSettledAt: BigInt((more.lastPaid ?? 0) / 1000), redeems: more.payouts ?? 0n, channels: 2n },
});
const src = fileURLToPath(new URL('../../web/src/', import.meta.url));

describe('the board on /network', () => {
  const entries = [
    node('A', 40, { paid: 79_700n, payouts: 96n, lastPaid: now - 7 * day, models: [['llama', 100_000, 300_000], ['gpt', 37_000, 140_000]] }),
    node('B', 30, { off: true }),
    node('C', 20, { paid: 9_000n, payouts: 3n, lastPaid: now - 3_600_000, models: [['gpt', 30_000, 90_000]] }),
    node('D', 0, { models: [['small', 1, 1]] }),
  ];
  const answered = [{ provider: 'C', ttftMs: 900 }, { provider: 'C', ttftMs: 1_700 }, { provider: 'C', ttftMs: 1_100 }, { provider: 'D', ttftMs: 19_600 }, { provider: 'gone', ttftMs: 5 }];
  const rows = boardRows(entries, answered, now, new Map([['C', 'reached through Node A']]), ['A']);

  it('takes what a node was paid, and how often, from its own account on Solana', () => {
    assert.deepEqual(rows.map((r) => [r.n, r.address, r.paidUnits, r.payouts, r.channels, r.live, r.team]), [[1, 'A', '79700', 96, 2, true, true], [2, 'B', '0', 0, 2, false, false], [3, 'C', '9000', 3, 2, true, false], [4, 'D', '0', 0, 2, true, false]]);
    assert.equal(rows[2].way, 'reached through Node A');
    assert.equal(rows[0].way, null);
  });

  it('says a first-word time only for a node this site has heard, the middle one of its newest answers', () => {
    assert.deepEqual(rows.map((r) => [r.firstWordMs, r.answers]), [[null, 0], [null, 0], [1_100, 3], [19_600, 1]]);
    const slowOnce = Array.from({ length: LOOKED_AT + 5 }, (_, i) => ({ provider: 'C', ttftMs: i < 5 ? 90_000 : 1_000 }));
    assert.equal(boardRows(entries, slowOnce, now)[2].firstWordMs, 1_000);
    assert.equal(middle([]), null);
    assert.equal(middle([1, 4]), 3);
    assert.deepEqual([firstWord(null), firstWord(640), firstWord(19_600)], ['\u2014', '640 ms', '19.6 s']);
  });

  it('keeps a node that is off on the board, under the ones that answer, and shows no price for it', () => {
    for (const s of ['paid', 'fastest', 'cheapest', 'newest'] as const) assert.equal(inOrder(rows, s).at(-1)!.address, 'B', s);
    assert.deepEqual(rows[1].models, []);
    assert.deepEqual(inOrder(rows, 'paid').map((r) => r.address), ['A', 'C', 'D', 'B']);
    assert.deepEqual(inOrder(rows, 'fastest').map((r) => r.address), ['C', 'D', 'A', 'B']);
    assert.deepEqual(inOrder(rows, 'newest').map((r) => r.address), ['D', 'C', 'A', 'B']);
    assert.deepEqual(inOrder(rows, 'cheapest', 'gpt').map((r) => r.address), ['C', 'A'], 'only those that serve it');
  });

  it('lists every model somebody serves, at how many nodes and for how little', () => {
    assert.deepEqual(modelBoard(rows), [
      { id: 'gpt', nodes: 2, low: { input: 30_000, output: 90_000, name: 'Node C', address: 'C' }, fast: { name: 'Node C', ms: 1_100 } },
      { id: 'llama', nodes: 1, low: { input: 100_000, output: 300_000, name: 'Node A', address: 'A' }, fast: null },
      { id: 'small', nodes: 1, low: { input: 1, output: 1, name: 'Node D', address: 'D' }, fast: { name: 'Node D', ms: 19_600 } },
    ]);
    assert.deepEqual(modelBoard([]), []);
  });

  it('tells what landed on chain from the accounts, newest first, and no payout that has not been', () => {
    assert.deepEqual(landed(rows).map((l) => `${l.kind} ${l.address}`), ['listed D', 'paid C', 'paid A', 'listed C', 'listed B', 'listed A']);
  });

  it('writes amounts so that a very small one can still be read', () => {
    assert.deepEqual(['0', '59', '9000', '79700', '1234567890'].map(dollars), ['$0', '$0.000059', '$0.009000', '$0.0797', '$1,234.57']);
    assert.deepEqual([37_000, 140_000, 100_000, 2_500_000].map(perMillion), ['$0.037', '$0.14', '$0.10', '$2.50']);
  });

  it('shows nothing made up: no sample network is left in the site', () => {
    const page = readFileSync(join(src, 'app/network/page.tsx'), 'utf8');
    assert.match(page, /<NetworkBoard rows=\{b\.rows\}/);
    assert.doesNotMatch(page, /sample|made up|Preview/);
    assert.ok(!existsSync(join(src, 'data/network-sample.ts')));
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    for (const f of files(src).filter((x) => /\.tsx?$/.test(x) && !x.endsWith('changelog.ts'))) assert.doesNotMatch(readFileSync(f, 'utf8'), /network-sample|sampleNetwork/, f);
  });

  it('reads nothing more from Solana than the pages before it', () => {
    const now = readFileSync(join(src, 'lib/boardnow.ts'), 'utf8');
    assert.doesNotMatch(now, /new Connection|getProgramAccounts|getAccountInfo|fetch\(/);
    assert.match(now, /from '\.\/providers'/);
  });

  it('offers a model to ask only when the site can ask it, and its page and /try open with that model chosen', () => {
    const board = readFileSync(join(src, 'components/NetworkBoard.tsx'), 'utf8'), box = readFileSync(join(src, 'components/TryBox.tsx'), 'utf8');
    assert.equal(board.split("? 'Ask it' :").length - 1, 2);
    assert.equal(board.split('askable.has(').length - 1, board.split("'Ask it'").length - 1);
    assert.match(readFileSync(join(src, 'app/models/[id]/page.tsx'), 'utf8'), /\{asks \? \([^]*<TryBox first=\{id\} \/>[^]*\) : !b\.checked/);
    assert.match(box, /useState<string \| null>\(first\)/);
    assert.match(box, /get\('model'\)/);
    assert.match(box, /\[\.\.\.MODELS, \.\.\.known\]\.includes\(want\)/);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { PLAIN_ROW, SEALED_ROW, UNRECORDED_ROW, sealedEarnedLines, sealedRows } from '../src/provider/sealed-books.ts';
import { EARNED_CMD, EARNED_CONSOLE, EARNED_NOTE, EARNED_OUT, EARNED_SAYS } from '../../web/src/lib/private-earned.ts';

// The private inference page shows what a node in an enclave earns from sealed prompts. The command, the row names and
// the sentence under them are held here to the node's own: the flag it reads, the rows sealed-books.ts makes and the
// words it says for the rehearsal's numbers.
const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');

describe('the private inference page on what sealed prompts earn', () => {
  it('runs the command the node has', () => {
    assert.match(cli, /provider earnings --config provider\.json \[--since 24h\] \[--by [a-z|]*\bsealed\b[a-z|]*\]/);
    assert.match(cli, /const bySealed = flag\('by'\) === 'sealed';/);
    assert.equal(EARNED_CMD, 'orrery provider earnings --config provider.json --by sealed --since 24h');
  });

  it('shows the rows the node makes, in its order', () => {
    const rows = EARNED_OUT.split('\n').slice(1, 4).map((l) => l.split(/\s{2,}/)[0]);
    assert.deepEqual(rows, [SEALED_ROW, PLAIN_ROW, 'total']);
    const t = (at: number, sealed: boolean, units: number) => ({ at, model: 'm', provider: 'p', inputTokens: 1, outputTokens: 1, cost: `0.${String(units).padStart(6, '0')}`, sealed });
    const now = 10_000_000;
    const kept = sealedRows([t(now - 3, true, 5), t(now - 2, false, 7), t(now - 1, false, 2)], 86_400_000, now - 5, now);
    assert.deepEqual(kept.rows.map((r) => r.key), [SEALED_ROW, PLAIN_ROW]);
    const older = sealedRows([t(now - 9, false, 3), t(now - 1, true, 4)], 86_400_000, now - 5, now);
    assert.deepEqual(older.rows.map((r) => r.key), [SEALED_ROW, UNRECORDED_ROW]);
    assert.match(EARNED_NOTE, /get a row of their own instead of counting as not sealed/);
  });

  it('says what the node says for those numbers, word for word', () => {
    const row = (key: string, answers: number, units: bigint) => ({ key, answers, inputTokens: 0, outputTokens: 0, units, cacheKept: 0 });
    const total = row('total', 26, 2125n);
    const said = sealedEarnedLines({ name: 'Vault Nine', since: '24h', inEnclave: true, rows: [row(SEALED_ROW, 7, 81n), row(PLAIN_ROW, 19, 2044n)], total, recordedFrom: 1 });
    assert.equal(said.length, 1);
    assert.equal(EARNED_SAYS, said[0]);
  });

  it('says the node console carries the same line', () => {
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /this\.cfg\.tee && this\.enclave \? sealedEarnedLine\(\{ name: this\.cfg\.name, since,/);
    assert.match(EARNED_CONSOLE, /the same line under its table of the last 24 hours/);
  });

  it('shows it on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /What sealed prompts earn/);
    for (const k of ['EARNED_CMD', 'EARNED_NOTE', 'EARNED_OUT', 'EARNED_SAYS', 'EARNED_CONSOLE']) assert.match(page, new RegExp(`\\{${k}\\}`), k);
  });
});

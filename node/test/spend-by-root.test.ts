import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { appendTrip, readTrips, rootKey, summarize, type LoggedTrip } from '../src/spend.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const OTHER = '9f3c00aa0000000000000000000000000000000000000000000000000000e1a2';
const now = Date.UTC(2026, 11, 13, 1);
const trip = (model: string, filesRoot: string | undefined, cost: string): LoggedTrip =>
  ({ at: now - 60_000, model, provider: 'Iron1111', providerName: 'Ironbridge Compute', inputTokens: 100, outputTokens: 50, cost, ...(filesRoot === undefined ? {} : { filesRoot }) }) as LoggedTrip;

describe('orrery spend --by root', () => {
  it('names each row the way you ask for those weight files again, and keeps the rest apart', () => {
    assert.equal(rootKey({ model: 'gpt-oss-120b', filesRoot: GPT }), 'gpt-oss-120b:root-1db62946');
    assert.equal(rootKey({ model: 'gpt-oss-120b', filesRoot: 'none' }), '(no files root stated)');
    assert.equal(rootKey({ model: 'gpt-oss-120b' }), '(not logged)');
    assert.equal(rootKey({ model: 'gpt-oss-120b', filesRoot: 'deadbeef' }), '(not logged)');
  });

  it('sums the answers from one files root on one row, most paid first', () => {
    const trips = [trip('gpt-oss-120b', GPT, '0.002'), trip('gpt-oss-120b', GPT, '0.003'), trip('gpt-oss-120b', OTHER, '0.001'), trip('llama-3.3-70b', 'none', '0.0005'), trip('llama-3.3-70b', undefined, '0.0001')];
    const { rows, total } = summarize(trips, 'root', 86_400_000, now);
    assert.deepEqual(rows.map((r) => [r.key, r.answers]), [['gpt-oss-120b:root-1db62946', 2], ['gpt-oss-120b:root-9f3c00aa', 1], ['(no files root stated)', 1], ['(not logged)', 1]]);
    assert.equal(total.answers, 5);
  });

  it('keeps the files root beside each answer in the log, and nothing that is not one', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-root-')), 'trips.jsonl');
    appendTrip(path, trip('gpt-oss-120b', GPT, '0.002'));
    appendTrip(path, trip('llama-3.3-70b', 'none', '0.001'));
    appendTrip(path, trip('llama-3.3-70b', 'not a root', '0.001'));
    assert.deepEqual(readTrips(path).map((t) => t.filesRoot ?? null), [GPT, 'none', null]);
    assert.ok(!readFileSync(path, 'utf8').includes('not a root'));
  });

  it('is a choice of the CLI, /orrery/spend and the spend tool of orrery mcp, and the router logs it from the price list', () => {
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.ok(cli.includes("[--by model|provider|task|agent|kind|network|weights|root|day]") && cli.includes("byFlag === 'weights' || byFlag === 'root' ? byFlag : 'model'"));
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.ok(server.includes("byParam === 'weights' || byParam === 'root' ? byParam : 'model'") && server.includes('weights: answeredWeights, filesRoot: answeredRoot,'));
    const mcp = readFileSync(new URL('../src/mcp.ts', import.meta.url), 'utf8');
    assert.equal((mcp.match(/'network', 'weights', 'root', 'day'\]/g) ?? []).length, 2);
  });
});

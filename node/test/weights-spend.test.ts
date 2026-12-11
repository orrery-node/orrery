import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { appendTrip, readTrips, spendCsv, summarize, weightsKey, weightsSpend, weightsSpendLine, type LoggedTrip } from '../src/spend.ts';
import { spendText } from '../src/mcp.ts';

const META = 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
const AWQ = 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq';
const now = Date.parse('2026-12-11T19:00:00Z');
const t = (w: LoggedTrip['weights'], cost = '0.000100', at = now - 60_000): LoggedTrip => ({ at, model: 'llama-3.3-70b', provider: 'Iron111', providerName: 'Ironbridge Compute', inputTokens: 10, outputTokens: 20, cost, ...(w === undefined ? {} : { weights: w }) });

describe('the log keeps which weights gave each answer', () => {
  it('as the node states them, the source and what a derived build came from, or none', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'orrery-weights-')), 'trips.jsonl');
    appendTrip(log, t({ source: META }));
    appendTrip(log, t({ source: AWQ, derivedFrom: META }));
    appendTrip(log, t('none'));
    appendTrip(log, t(undefined));
    appendTrip(log, t({ source: META, derivedFrom: META, root: 'x' } as unknown as LoggedTrip['weights']));
    appendTrip(log, t({ derivedFrom: META } as unknown as LoggedTrip['weights']));
    const lines = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(lines.map((l) => l.weights), [{ source: META }, { source: AWQ, derivedFrom: META }, 'none', undefined, { source: META, derivedFrom: META }, undefined]);
    assert.deepEqual(readTrips(log).map(weightsKey), [`original: ${META}`, `derived: ${AWQ}`, '(none stated)', '(not logged)', `derived: ${META}`, '(not logged)']);
  });
});

describe('orrery spend says which weights gave the answers', () => {
  const trips = [
    t({ source: META }, '0.000300'), t({ source: META }, '0.000300'), t({ source: META }, '0.000300'),
    t({ source: AWQ, derivedFrom: META }, '0.000200'),
    t('none', '0.000050'), t('none', '0.000050'),
    t({ source: META }, '9.000000', now - 3 * 86_400_000),
  ];

  it('counts them under the total, in the words the price page uses', () => {
    const w = weightsSpend(trips, 86_400_000, now);
    assert.deepEqual(w, { answers: 6, original: 3, derived: 1, none: 2 });
    assert.equal(weightsSpendLine(w), 'Which weights gave these 6 answers, as each node states them on its price list: 3 the original weights, 1 a derived build, 2 from nodes that state none (orrery spend --by weights names them).');
  });

  it('says how many it can speak for when some answers were logged before routers kept this', () => {
    const w = weightsSpend([...trips, t(undefined), t(undefined)], 86_400_000, now);
    assert.equal(weightsSpendLine(w), 'Which weights gave 6 of these 8 answers (the rest were logged before routers kept this), as each node states them on its price list: 3 the original weights, 1 a derived build, 2 from nodes that state none (orrery spend --by weights names them).');
  });

  it('reads plainly for one answer, and says nothing when no node that answered states its weights', () => {
    assert.equal(weightsSpendLine(weightsSpend([t({ source: AWQ, derivedFrom: META })], 86_400_000, now)), 'Which weights gave this answer, as each node states them on its price list: a derived build (orrery spend --by weights names them).');
    assert.equal(weightsSpendLine(weightsSpend([t('none'), t(undefined)], 86_400_000, now)), '');
    assert.equal(weightsSpendLine(weightsSpend([], 86_400_000, now)), '');
  });

  it('puts each build on its own row with what it cost, by weights', () => {
    const { rows, total } = summarize([...trips, t(undefined, '0.000010')], 'weights', 86_400_000, now);
    assert.deepEqual(rows.map((r) => [r.key, r.answers]), [[`original: ${META}`, 3], [`derived: ${AWQ}`, 1], ['(none stated)', 2], ['(not logged)', 1]]);
    assert.equal(total.answers, 7);
    assert.match(spendCsv(rows, 'weights'), /^weights,answers,input_tokens,output_tokens,paid_usdc\noriginal: huggingface\.co\/meta-llama\/Llama-3\.3-70B-Instruct,3,30,60,0\.000900\n/);
  });

  it('and orrery mcp prints the line under the spend total', () => {
    const line = weightsSpendLine(weightsSpend(trips, 86_400_000, now));
    const out = spendText({ since: '24h', by: 'model', rows: [{ key: 'llama-3.3-70b', answers: 6, inputTokens: 60, outputTokens: 120, units: 0n, cacheKept: 0, usd: '0.001100' } as never], total: { key: 'total', answers: 6, inputTokens: 60, outputTokens: 120, units: 0n, cacheKept: 0, usd: '0.001100' } as never, weights: { line } } as never);
    assert.ok(out.endsWith(`\n${line}`), out);
    const quiet = spendText({ since: '24h', by: 'model', rows: [], total: { key: 'total', answers: 1, usd: '0.000100' } as never, weights: { line: '' } } as never);
    assert.equal(quiet.includes('Which weights'), false);
  });
});

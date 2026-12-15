import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { forgetLines, forgetOlder, forgotLine, keepDaysFrom, keepDaysLine } from '../src/router/forget.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-15T12:00:00Z');
const trip = (at: number, model: string, report?: string) => JSON.stringify({ at, model, provider: 'P', providerName: 'n', inputTokens: 1, outputTokens: 1, cost: '0.000001', ...(report ? { sealed: true, enclave: { kind: 'dev', image: '00', verdict: 'ok', report } } : {}) });
const models = (path: string) => readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { model: string }).model);

test('--keep-days takes a whole number of days from 1 to 3650 and says what it does when it is anything else', () => {
  assert.equal(keepDaysFrom(undefined), undefined);
  assert.equal(keepDaysFrom(''), undefined);
  assert.equal(keepDaysFrom('7'), 7);
  assert.equal(keepDaysFrom('3650'), 3650);
  for (const bad of ['0', '-1', '1.5', '7d', 'week', '3651'])
    assert.throws(() => keepDaysFrom(bad), new RegExp(`^Error: --keep-days takes a whole number of days from 1 to 3650: .* \\(got ${bad.replace('.', '\\.')}\\)$`));
});

test('a log loses only its lines older than the cutoff, in its rolled-over file too, and keeps a line whose time it cannot read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-keepdays-'));
  const path = join(dir, 'trips.jsonl');
  writeFileSync(`${path}.1`, `${[trip(NOW - 20 * DAY, 'rolled-old'), trip(NOW - 2 * DAY, 'rolled-new')].join('\n')}\n`);
  writeFileSync(path, `${[trip(NOW - 9 * DAY, 'old'), 'not json', trip(NOW - DAY, 'new')].join('\n')}\n`);
  assert.equal(forgetLines(path, NOW - 7 * DAY), 2);
  assert.deepEqual(models(`${path}.1`), ['rolled-new']);
  assert.deepEqual(readFileSync(path, 'utf8').split('\n').filter(Boolean).length, 2);
  assert.equal(forgetLines(path, NOW - 7 * DAY), 0);
  assert.equal(forgetLines(join(dir, 'missing.jsonl'), NOW), 0);
});

test('a pass deletes old answers and unanswered requests, and the old reports no kept answer names, and keeps the rest', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'orrery-keepdays-')), 'router');
  mkdirSync(join(dir, 'reports'), { recursive: true });
  const [oldSha, newSha, looseSha, freshSha] = ['a', 'b', 'c', 'd'].map((c) => c.repeat(64));
  writeFileSync(join(dir, 'trips.jsonl'), `${[trip(NOW - 9 * DAY, 'old-1', oldSha), trip(NOW - 8 * DAY, 'old-2'), trip(NOW - DAY, 'new-1', newSha), trip(NOW - 60_000, 'new-2')].join('\n')}\n`);
  writeFileSync(join(dir, 'unanswered.jsonl'), `${[JSON.stringify({ at: NOW - 10 * DAY, model: 'old', asked: 2 }), JSON.stringify({ at: NOW - 3_600_000, model: 'new', asked: 1 })].join('\n')}\n`);
  for (const sha of [oldSha, newSha, looseSha, freshSha]) writeFileSync(join(dir, 'reports', `${sha}.json`), '{}');
  const nineDaysAgo = (NOW - 9 * DAY) / 1000;
  for (const sha of [oldSha, newSha, looseSha]) utimesSync(join(dir, 'reports', `${sha}.json`), nineDaysAgo, nineDaysAgo);
  utimesSync(join(dir, 'reports', `${freshSha}.json`), NOW / 1000, NOW / 1000);
  const f = forgetOlder(dir, 7, NOW);
  assert.deepEqual(f, { answers: 2, unanswered: 1, reports: 2 });
  assert.deepEqual(models(join(dir, 'trips.jsonl')), ['new-1', 'new-2']);
  assert.deepEqual(models(join(dir, 'unanswered.jsonl')), ['new']);
  assert.deepEqual(readdirSync(join(dir, 'reports')).sort(), [`${newSha}.json`, `${freshSha}.json`]);
  assert.deepEqual(forgetOlder(dir, 7, NOW), { answers: 0, unanswered: 0, reports: 0 });
  assert.equal(existsSync(join(dir, 'trips.jsonl.tmp')), false);
});

test('the start line and the line after a pass say how many days and what went', () => {
  assert.equal(keepDaysLine(7), 'keeping 7 days: answers, unanswered requests and hardware reports older than that are deleted from this computer, now and every hour');
  assert.equal(keepDaysLine(1), 'keeping 1 day: answers, unanswered requests and hardware reports older than that are deleted from this computer, now and every hour');
  assert.equal(forgotLine({ answers: 2, unanswered: 1, reports: 2 }, 7), 'deleted what was older than 7 days: 2 answers, 1 unanswered request, 2 hardware reports');
});

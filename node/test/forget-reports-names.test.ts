import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { forgetReports } from '../src/router/forget.ts';

const NOW = Date.parse('2026-12-21T00:00:00Z');
const DAY = 86_400_000;

test('only a hardware report’s own name, 64 lowercase hex digits and .json, is ever deleted; anything else in the folder stays', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-reports-'));
  const gone = `${'a'.repeat(64)}.json`;
  const named = 'b'.repeat(64);
  const keep = [`${named}.json`, `${'c'.repeat(64)}.json`, `${'D'.repeat(64)}.json`, `${'e'.repeat(63)}.json`, `${'f'.repeat(64)}.json.tmp`, 'notes.txt', `${'1'.repeat(64)}.JSON`];
  for (const f of [gone, ...keep]) writeFileSync(join(dir, f), '{}');
  const old = (NOW - 9 * DAY) / 1000;
  for (const f of [gone, ...keep]) if (f !== `${'c'.repeat(64)}.json`) utimesSync(join(dir, f), old, old);
  utimesSync(join(dir, `${'c'.repeat(64)}.json`), NOW / 1000, NOW / 1000);
  assert.equal(forgetReports(dir, new Set([named]), NOW - 7 * DAY), 1);
  assert.deepEqual(readdirSync(dir).sort(), [...keep].sort());
});

test('a router that never kept a report has nothing to delete', () => {
  assert.equal(forgetReports(join(mkdtempSync(join(tmpdir(), 'orrery-reports-')), 'reports'), new Set(), NOW), 0);
});

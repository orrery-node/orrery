import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { TaskBook } from '../src/router/tasks.ts';

const VAULT = '9f86d081884c7d659a2feaa0c55ad015';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';

test('pinning a job to enclave images makes it private, and the first list holds', () => {
  const b = new TaskBook();
  b.open('docs-note', 50_000n, 1);
  assert.equal(b.isPrivate('docs-note'), false);
  const t = b.pinImages('docs-note', [VAULT.toUpperCase()], 2);
  assert.deepEqual(t.images, [VAULT]);
  assert.equal(b.isPrivate('docs-note'), true);
  assert.equal(b.privateSince('docs-note'), 2);
  assert.deepEqual(b.pinImages('docs-note', [VAULT], 3).images, [VAULT]);
  assert.throws(() => b.pinImages('docs-note', [OTHER], 4), { message: `task docs-note only goes to enclaves that booted ${VAULT}; it cannot be pinned to other images, and nothing was sent` });
  assert.throws(() => b.pinImages('docs-note', [VAULT, OTHER], 5), /cannot be pinned to other images/);
  assert.deepEqual(b.imagesOf('docs-note'), [VAULT]);
  assert.equal(b.imagesOf('plain'), undefined);
});

test('a job made private first keeps the time it was marked when it is pinned later', () => {
  const b = new TaskBook();
  b.open('night', 50_000n, 1, true);
  b.pinImages('night', [OTHER, VAULT], 9);
  assert.equal(b.privateSince('night'), 1);
  assert.deepEqual(b.imagesOf('night'), [OTHER, VAULT].sort());
});

test('the images a job is pinned to are kept on disk and read back', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'orrery-task-images-')), 'tasks.json');
  const now = Date.now();
  const b = new TaskBook(1_000, path, now);
  b.open('docs-note', 50_000n, now);
  b.pinImages('docs-note', [VAULT], now);
  const disk = JSON.parse(readFileSync(path, 'utf8')) as Record<string, { images?: string[] }>;
  assert.deepEqual(disk['docs-note'].images, [VAULT]);
  const again = new TaskBook(1_000, path, now);
  assert.deepEqual(again.imagesOf('docs-note'), [VAULT]);
  assert.equal(again.isPrivate('docs-note'), true);
});

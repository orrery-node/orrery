import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { TaskBook, taskFromKey } from '../src/router/tasks.ts';

test('a key ending /private makes the job private, with or without a budget; other keys read as before', () => {
  assert.deepEqual(taskFromKey('orrery/docs-note/0.50/private'), { name: 'docs-note', budget: '0.50', private: true });
  assert.deepEqual(taskFromKey('orrery/docs-note/private'), { name: 'docs-note', budget: null, private: true });
  assert.deepEqual(taskFromKey('orrery/docs-note/0.50'), { name: 'docs-note', budget: '0.50' });
  for (const k of ['orrery/docs-note/0.50/private/1', 'orrery/docs-note/private/0.50', 'orrery/docs-note/0.50/Private', 'orrery//private']) assert.equal(taskFromKey(k), null, k);
});

test('a job made private stays private: a later request without the mark, or with a lower budget, leaves it on', () => {
  const b = new TaskBook();
  assert.equal(b.isPrivate('docs-note'), false);
  b.open('docs-note', 50_000n, 1, true);
  assert.equal(b.isPrivate('docs-note'), true);
  b.open('docs-note', 20_000n, 2, false);
  assert.equal(b.isPrivate('docs-note'), true);
  assert.equal(b.open('docs-note', null, 3).task.budget, 20_000n);
  assert.equal(b.list()[0].private, true);
});

test('a job opened without the mark becomes private when a later request carries it; a plain job never does by itself', () => {
  const b = new TaskBook();
  b.open('plain', 50_000n, 1);
  b.open('later', 50_000n, 1);
  b.open('later', null, 2, true);
  assert.equal(b.isPrivate('plain'), false);
  assert.equal(b.isPrivate('later'), true);
  assert.equal('private' in b.list().find((t) => t.name === 'plain')!, false);
});

test('the mark is kept on disk, so a restarted router still holds the job to it; a book from before the mark reads as not private', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'orrery-task-private-')), 'tasks.json');
  const now = Date.now();
  const b = new TaskBook(1_000, path, now);
  b.open('docs-note', 50_000n, now, true);
  b.open('plain', 50_000n, now);
  const disk = JSON.parse(readFileSync(path, 'utf8')) as Record<string, { private?: boolean }>;
  assert.equal(disk['docs-note'].private, true);
  assert.equal('private' in disk.plain, false);
  const again = new TaskBook(1_000, path, now);
  assert.equal(again.isPrivate('docs-note'), true);
  assert.equal(again.isPrivate('plain'), false);
  writeFileSync(path, JSON.stringify({ old: { budget: '50000', spent: '0', answers: 0, firstAt: now, lastAt: now } }));
  assert.equal(new TaskBook(1_000, path, now).isPrivate('old'), false);
});

test('a job with no budget yet is still refused, mark or not: the mark never opens a job by itself', () => {
  const b = new TaskBook();
  assert.throws(() => b.open('fresh', null, 1, true), /has no budget yet/);
  assert.equal(b.isPrivate('fresh'), false);
});

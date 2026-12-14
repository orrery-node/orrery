import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jobSealedLine } from '../src/spend.ts';
import { TaskBook, privateTaskSince } from '../src/router/tasks.ts';

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const MARK = NOW - 60_000;
const trip = (at: number, sealed: boolean, model = 'qwen3-32b', providerName = 'Vault Nine') => ({ at, sealed, model, providerName });

test('a private job whose answer not sealed came before the mark says when it was made private, and that every answer since went sealed', () => {
  const trips = [trip(MARK - 5_000, false, 'llama-3.3-70b', 'Ironbridge Compute'), trip(MARK + 1_000, true), trip(MARK + 9_000, true)];
  assert.equal(jobSealedLine(trips, 'docs-note', DAY, NOW, true, MARK),
    '2 of the 3 answers of docs-note went sealed to an enclave this router verified; not sealed: llama-3.3-70b at Ironbridge Compute (1); that one came before the job was made private at 2026-12-14 11:59:00 UTC, and every answer since went sealed');
  assert.equal(jobSealedLine([trip(MARK - 9_000, false), trip(MARK - 5_000, false), trip(MARK + 1_000, true)], 'docs-note', DAY, NOW, true, MARK),
    '1 of the 3 answers of docs-note went sealed to an enclave this router verified; not sealed: qwen3-32b at Vault Nine (2); those 2 came before the job was made private at 2026-12-14 11:59:00 UTC, and every answer since went sealed');
  assert.equal(jobSealedLine([trip(MARK - 5_000, false)], 'docs-note', DAY, NOW, true, MARK),
    'the one answer of docs-note was not sealed to an enclave: qwen3-32b at Vault Nine (1); it came before the job was made private at 2026-12-14 11:59:00 UTC');
});

test('without the time, or with an answer not sealed after the mark, the line is what it was', () => {
  const PRIVATE = '; the job is private, so an answer no verified enclave can give is refused';
  const before = [trip(MARK - 5_000, false), trip(MARK + 1_000, true)];
  assert.equal(jobSealedLine(before, 'docs-note', DAY, NOW, true), jobSealedLine(before, 'docs-note', DAY, NOW) + PRIVATE);
  const after = [trip(MARK - 5_000, false), trip(MARK + 1_000, false)];
  assert.equal(jobSealedLine(after, 'docs-note', DAY, NOW, true, MARK), jobSealedLine(after, 'docs-note', DAY, NOW) + PRIVATE);
  const all = [trip(MARK + 1_000, true)];
  assert.equal(jobSealedLine(all, 'docs-note', DAY, NOW, true, MARK), jobSealedLine(all, 'docs-note', DAY, NOW) + PRIVATE);
  assert.equal(jobSealedLine(before, 'docs-note', DAY, NOW, false, MARK), jobSealedLine(before, 'docs-note', DAY, NOW));
});

test('the task book keeps when a job was made private, on disk too, and never moves it', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'orrery-tasks-')), 'tasks.json');
  const book = new TaskBook(1_000, path, NOW - 10_000);
  book.open('docs-note', 50_000n, NOW - 10_000);
  assert.equal(book.privateSince('docs-note'), undefined);
  book.open('docs-note', null, MARK, true);
  book.open('docs-note', null, MARK + 5_000, true);
  book.open('audit-7', 50_000n, NOW - 3_000, true);
  assert.equal(book.privateSince('docs-note'), MARK);
  assert.equal(book.privateSince('audit-7'), NOW - 3_000);
  assert.equal(JSON.parse(readFileSync(path, 'utf8'))['docs-note'].privateAt, MARK);
  assert.deepEqual([...privateTaskSince(path)].sort(), [['audit-7', NOW - 3_000], ['docs-note', MARK]]);
  assert.equal(new TaskBook(1_000, path, NOW).privateSince('docs-note'), MARK);
  assert.equal(privateTaskSince(join(tmpdir(), 'no-such-book.json')).size, 0);
});

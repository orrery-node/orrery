import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { privateSinceCell, tasksReport } from '../src/spend.ts';
import { readTaskBook } from '../src/router/tasks.ts';

const AT = Date.parse('2026-12-14T12:21:26Z');

test('orrery tasks --private ends each row with since when the job is private', () => {
  const book = [
    { name: 'docs-note', budget: 50_000n, spent: 12n, answers: 3, sealed: 2, private: true, firstAt: AT - 60_000, privateAt: AT },
    { name: 'nightly', budget: 50_000n, spent: 4n, answers: 1, sealed: 1, private: true, firstAt: AT, privateAt: AT },
    { name: 'old-book', budget: 50_000n, spent: 4n, answers: 1, sealed: 1, private: true, firstAt: AT },
    { name: 'plain', budget: 50_000n, spent: 4n, answers: 1, sealed: 0, private: false, firstAt: AT },
  ];
  const out = tasksReport(book, true);
  assert.equal(out.length, 5);
  assert.ok(out[1].startsWith('docs-note '));
  assert.ok(out[1].endsWith('2 sealed  private since 2026-12-14 12:21:26 UTC'));
  assert.ok(out[2].startsWith('nightly ') && out[2].endsWith('  private from the start'));
  assert.ok(out[3].startsWith('old-book ') && out[3].endsWith('1 sealed') && !out[3].includes('private'));
  assert.equal(out[1].indexOf('private since'), out[2].indexOf('private from'));
  assert.equal(out[4], "3 of the 4 jobs in this router's book are private, listed above: every answer of them goes sealed to an enclave this router verified, or is refused.");
  const all = tasksReport(book, false);
  assert.ok(!all.some((l) => l.includes('private since') || l.includes('private from')));
});

test('the cell is empty when the book does not say, and for a job not private', () => {
  assert.equal(privateSinceCell({ private: true }), '');
  assert.equal(privateSinceCell({ private: false, firstAt: 1, privateAt: 2 }), '');
  assert.equal(privateSinceCell({ private: true, privateAt: Number.NaN }), '');
  assert.equal(privateSinceCell({ private: true, privateAt: AT }), 'private since 2026-12-14 12:21:26 UTC');
  assert.equal(privateSinceCell({ private: true, firstAt: AT + 5, privateAt: AT }), 'private from the start');
});

test('the book read from disk carries when each private job was made private', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-tasks-since-'));
  const path = join(dir, 'tasks.json');
  const now = AT + 3_600_000;
  writeFileSync(path, JSON.stringify({
    plain: { budget: '50000', spent: '4', answers: 1, sealed: 0, firstAt: AT - 120_000, lastAt: AT },
    'docs-note': { budget: '50000', spent: '12', answers: 3, sealed: 2, firstAt: AT - 60_000, lastAt: AT, private: true, privateAt: AT },
    stray: { budget: '50000', spent: '1', answers: 1, sealed: 0, firstAt: AT, lastAt: AT, privateAt: AT },
  }));
  const book = readTaskBook(path, now);
  const note = book.find((t) => t.name === 'docs-note')!;
  assert.equal(note.privateAt, AT);
  assert.equal(note.firstAt, AT - 60_000);
  assert.equal(book.find((t) => t.name === 'stray')!.privateAt, undefined);
  assert.equal(book.find((t) => t.name === 'plain')!.privateAt, undefined);
});

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pinnedCell, tasksReport } from '../src/spend.ts';
import { readTaskBook } from '../src/router/tasks.ts';

const AT = Date.parse('2026-12-15T04:20:00Z');
const VAULT = '6600fe2f8c18f3e6aba3e6af1a935c85';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';

const book = () => [
  { name: 'rehearsal-pinned-job', budget: 50_000n, spent: 10n, answers: 2, sealed: 2, private: true, firstAt: AT, privateAt: AT, images: [VAULT] },
  { name: 'docs-note', budget: 50_000n, spent: 12n, answers: 3, sealed: 2, private: true, firstAt: AT - 60_000, privateAt: AT },
  { name: 'two-builds', budget: 50_000n, spent: 0n, answers: 0, sealed: 0, private: true, firstAt: AT - 120_000, privateAt: AT - 60_000, images: [OTHER, VAULT] },
  { name: 'plain', budget: 50_000n, spent: 4n, answers: 1, sealed: 0, private: false, firstAt: AT },
];

test('orrery tasks --private ends a pinned job\'s row with the images it is held to, after since when it is private', () => {
  const out = tasksReport(book(), true);
  assert.equal(out.length, 5);
  assert.ok(out[1].startsWith('rehearsal-pinned-job ') && out[1].endsWith(`${'private from the start'.padEnd('private since 2026-12-15 04:19:00 UTC'.length)}  pinned to 6600fe2f…5c85`), out[1]);
  assert.ok(out[2].startsWith('docs-note ') && out[2].endsWith('2 sealed  private since 2026-12-15 04:20:00 UTC'), out[2]);
  assert.ok(out[3].startsWith('two-builds ') && out[3].endsWith('private since 2026-12-15 04:19:00 UTC  pinned to a3f2b1c4…7f80, 6600fe2f…5c85'), out[3]);
  assert.equal(out[1].indexOf('pinned to'), out[3].indexOf('pinned to'));
  assert.equal(out[4], "3 of the 4 jobs in this router's book are private, listed above: every answer of them goes sealed to an enclave this router verified, or is refused.");
});

test('orrery tasks ends a pinned job\'s row with its images after the private mark, and the count under them is as before', () => {
  const out = tasksReport(book(), false);
  assert.equal(out.length, 6);
  assert.ok(out[1].endsWith('  private  pinned to 6600fe2f…5c85'), out[1]);
  assert.ok(out[2].endsWith('  private') && !out[2].includes('pinned to'), out[2]);
  assert.ok(out[3].endsWith('  private  pinned to a3f2b1c4…7f80, 6600fe2f…5c85'), out[3]);
  assert.ok(!out[4].includes('private') && !out[4].includes('pinned to'), out[4]);
});

test('a book with no pinned job reads as before', () => {
  const plain = book().map(({ images: _images, ...t }) => t);
  for (const only of [true, false]) assert.ok(!tasksReport(plain, only).some((l) => l.includes('pinned to')));
  assert.equal(tasksReport(plain, true)[1].endsWith('2 sealed  private from the start'), true);
});

test('the cell is empty for a job not pinned or not private, and keeps a short image whole', () => {
  assert.equal(pinnedCell({ private: true }), '');
  assert.equal(pinnedCell({ private: true, images: [] }), '');
  assert.equal(pinnedCell({ private: false, images: [VAULT] }), '');
  assert.equal(pinnedCell({ private: true, images: ['0123456789abcdef'] }), 'pinned to 0123456789abcdef');
  assert.equal(pinnedCell({ private: true, images: [VAULT + VAULT] }), 'pinned to 6600fe2f…5c85');
});

test('the book read from disk carries the images of a private pinned job, and nothing it cannot trust', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-tasks-pinned-'));
  const path = join(dir, 'tasks.json');
  const row = (extra: object) => ({ budget: '50000', spent: '10', answers: 2, sealed: 2, firstAt: AT, lastAt: AT, ...extra });
  writeFileSync(path, JSON.stringify({
    pinned: row({ private: true, privateAt: AT, images: [VAULT] }),
    notPrivate: row({ images: [VAULT] }),
    badHex: row({ private: true, privateAt: AT, images: ['vault-nine'] }),
    empty: row({ private: true, privateAt: AT, images: [] }),
    open: row({ private: true, privateAt: AT }),
  }));
  const read = new Map(readTaskBook(path, AT + 1_000).map((t) => [t.name, t]));
  assert.deepEqual(read.get('pinned')?.images, [VAULT]);
  for (const name of ['notPrivate', 'badHex', 'empty', 'open']) assert.equal(read.get(name)?.images, undefined, name);
  assert.equal(read.size, 5);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateJobsPastList } from '../src/spend.ts';

test('names the private jobs past the list, with what each spent and how many answers went sealed', () => {
  assert.equal(
    privateJobsPastList([{ name: 'audit-7', spent: '0.000008', sealed: 1, private: true }, { name: 'notes', spent: '0.000020', private: false }, { name: 'nightly-review', spent: '0.000018', sealed: 2, private: true }], 10),
    'Private jobs past the newest 10: audit-7 ($0.000008 spent, 1 sealed), nightly-review ($0.000018 spent, 2 sealed). orrery tasks --private lists every private job.',
  );
  assert.equal(privateJobsPastList([{ name: 'draft', spent: '0.000000', private: true }], 10), 'Private jobs past the newest 10: draft ($0.000000 spent). orrery tasks --private lists every private job.');
});

test('past ten names it counts the rest, and with no private job past the list there is no line', () => {
  const many = Array.from({ length: 13 }, (_, i) => ({ name: `job-${i}`, spent: '0.000001', sealed: 1, private: true }));
  assert.match(privateJobsPastList(many, 10), /job-9 \(\$0\.000001 spent, 1 sealed\), and 3 more\. orrery tasks --private lists every private job\.$/);
  assert.equal(privateJobsPastList([{ name: 'notes', spent: '0.000020' }], 10), '');
  assert.equal(privateJobsPastList([], 10), '');
});

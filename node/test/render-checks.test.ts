import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderChecks } from '../src/tee/audit.ts';

test('the checks of an enclave report read as one column: passed, failed or skipped, the name, then what it found', () => {
  const lines = renderChecks([
    { name: 'chip certificate', ok: true, detail: 'signed by the chip maker' },
    { name: 'revocation', ok: true, skipped: true, detail: 'not checked: no revocation list' },
    { name: 'debugging', ok: false, detail: 'debugging is on, so the host can read the guest' },
  ]).split('\n');
  assert.deepEqual(lines.map((l) => l[0]), ['✓', '·', '✗'], 'a skipped check is not shown as passed even though it did not fail');
  assert.deepEqual(lines.map((l) => l.slice(23)), ['signed by the chip maker', 'not checked: no revocation list', 'debugging is on, so the host can read the guest']);
  assert.deepEqual(lines.map((l) => l.slice(2, 23).trimEnd()), ['chip certificate', 'revocation', 'debugging']);
  assert.equal(renderChecks([]), '');
});

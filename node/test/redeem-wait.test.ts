import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REDEEM_MAX_WAIT_DAYS, REDEEM_MIN_UNITS, worthRedeeming } from '../src/provider/node.ts';
import { nextPayout, nextPayoutSentence, waitedOut, WAITED_LEAST_UNITS } from '../src/provider/payouts.ts';
import { nextPayoutHint } from '../src/provider/console.ts';

const DAY = 86_400_000, now = Date.UTC(2026, 11, 29, 12, 0, 0);

test('a small amount goes out once it has waited seven days, when it is worth the fee', () => {
  assert.equal(REDEEM_MAX_WAIT_DAYS, 7);
  assert.equal(waitedOut(9_700n, now - 7 * DAY, 7, now), true);
  assert.equal(waitedOut(9_700n, now - 7 * DAY + 1, 7, now), false, 'a moment short of seven days waits');
  assert.equal(waitedOut(WAITED_LEAST_UNITS, now - 8 * DAY, 7, now), true);
  assert.equal(waitedOut(WAITED_LEAST_UNITS - 1n, now - 80 * DAY, 7, now), false, 'less than the fee is worth waits on');
  assert.equal(waitedOut(9_700n, undefined, 7, now), false, 'no start, no end');
  assert.equal(waitedOut(9_700n, now - 80 * DAY, 0, now), false, 'an operator who turned it off');
  assert.equal(worthRedeeming(9_700n, BigInt(REDEEM_MIN_UNITS), false, false, true), true);
  assert.equal(worthRedeeming(0n, BigInt(REDEEM_MIN_UNITS), false, false, true), false);
});

test('the next payout counts a channel that has waited out as due, and says how long the rest waits', () => {
  const n = nextPayout([{ pending: 9_700n, closing: false, overdue: true }, { pending: 400n, closing: false, overdue: false }], 50_000n, 300, false, 7);
  assert.deepEqual(n, { due: '9700', dueChannels: 1, below: '400', belowChannels: 1, floor: '50000', everySecs: 300, first: false, maxWaitDays: 7 });
  const waits = nextPayout([{ pending: 9_700n, closing: false }], 50_000n, 300, false, 7);
  assert.equal(nextPayoutSentence(waits), '$0.009700 is waiting in 1 channel. It pays out once it reaches $0.050000, when its router closes it, or after 7 days if it is $0.002 or more; this node checks every 5 min.');
  assert.equal(nextPayoutHint(waits, 'provider.json'), '  (pays out by itself at $0.05 or after 7 days; orrery provider redeem --config provider.json does it now)');
  assert.match(nextPayoutSentence({ ...waits, maxWaitDays: 1 }), /or after a day if/);
  assert.equal(Number(WAITED_LEAST_UNITS) / 1e6, 0.002, 'the amount the sentence names');
});

test('/docs lists redeem.maxWaitDays with the number the node uses', () => {
  const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
  assert.match(docs, new RegExp(`<code>redeem\\.maxWaitDays</code></td><td>${REDEEM_MAX_WAIT_DAYS} unless`));
});

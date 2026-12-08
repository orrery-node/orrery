import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HOLDER_CHECK_NEW_PER_MIN, NewWalletBudget } from '../src/router/holdercheck.ts';

describe('holder checks for wallets the router has not read yet', () => {
  it('are answered for up to 120 new wallets a minute', () => {
    assert.equal(HOLDER_CHECK_NEW_PER_MIN, 120);
    assert.equal(new NewWalletBudget().perMin, 120);
  });

  it('past that, wait for the next minute, told in how many seconds', () => {
    const b = new NewWalletBudget(3);
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) assert.deepEqual(b.take(t + i), { ok: true });
    assert.deepEqual(b.take(t + 10), { ok: false, retryAfterS: 60 });
    assert.deepEqual(b.take(t + 30_500), { ok: false, retryAfterS: 30 });
    assert.deepEqual(b.take(t + 59_999), { ok: false, retryAfterS: 1 });
    assert.deepEqual(b.take(t + 60_000), { ok: true });
    assert.deepEqual(b.take(t + 60_001), { ok: true });
  });
});

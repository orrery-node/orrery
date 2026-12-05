import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appHolderOf } from '../src/embed.ts';

const TIERS = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];
const SUPPLY = 1_000_000_000n;

test('an app hears what its user gets for holding $OREY: the share, the best holder price and where, and the status sentence', () => {
  const h = appHolderOf({ mint: 'm', balance: 20_000_000n, supply: SUPPLY }, [{ name: 'Halo Compute', tiers: TIERS }, { name: 'Lantern', tiers: [{ share: 10, off: 2_000 }] }, { name: 'Plain Rack' }]);
  assert.deepEqual(h, {
    holder: true,
    share: '2.00%',
    bestOff: 3_500,
    at: ['Halo Compute'],
    line: "You hold 2.00% of $OREY's supply: 35% off at Halo Compute. That is the top holder price at every node that lists one.",
  });
});

test('a user with no $OREY is told plainly, with the nearest step up; no wallet read gives null', () => {
  const none = appHolderOf({ mint: 'm', balance: 0n, supply: SUPPLY }, [{ name: 'Halo Compute', tiers: TIERS }]);
  assert.equal(none?.holder, false);
  assert.equal(none?.bestOff, 0);
  assert.deepEqual(none?.at, []);
  assert.equal(none?.line, "You hold 0.0000% of $OREY's supply: no holder price yet. 0.1000% more gets you 20% off at Halo Compute.");
  const dust = appHolderOf({ mint: 'm', balance: 50_000n, supply: SUPPLY }, []);
  assert.equal(dust?.holder, false, 'under 0.01% of the supply is not a holder lane');
  assert.equal(dust?.line, null, 'no node lists a holder price');
  assert.equal(appHolderOf(null, [{ name: 'Halo Compute', tiers: TIERS }]), null);
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const TIERS = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];
const base = { v: 1, name: 'Rate Lab', authority: 'a', nodeKey: 'k', models: [{ id: 'm', context: 8192, maxOutput: 512, price: { input: 1, output: 1 } }] };

describe('a node\'s cap on requests per wallet, on its price list', () => {
  it('the list carries it, checked: a number from 1 to 100,000, and a higher one for holders only with holder tiers', async () => {
    const { checkManifest } = await import('../src/manifest.ts');
    assert.deepEqual(checkManifest({ ...base, holder: { tiers: TIERS }, perWallet: { perMinute: 2, holders: 5 } }).perWallet, { perMinute: 2, holders: 5 });
    assert.deepEqual(checkManifest({ ...base, perWallet: { perMinute: 60 } }).perWallet, { perMinute: 60 });
    assert.throws(() => checkManifest({ ...base, perWallet: { perMinute: 0 } }), /perWallet.perMinute must be a whole number from 1 to 100000/);
    assert.throws(() => checkManifest({ ...base, holder: { tiers: TIERS }, perWallet: { perMinute: 5, holders: 5 } }), /perWallet.holders, when listed, is a whole number above perWallet.perMinute/);
    assert.throws(() => checkManifest({ ...base, perWallet: { perMinute: 2, holders: 5 } }), /perWallet.holders needs holder tiers/);
  });
  it('a router reads the number its wallet gets there: the holder number with a holder price, else the number for everyone', async () => {
    const { walletCapFor } = await import('../src/manifest.ts');
    assert.equal(walletCapFor({ perWallet: { perMinute: 2, holders: 5 } }, 3_500), 5);
    assert.equal(walletCapFor({ perWallet: { perMinute: 2, holders: 5 } }, 0), 2);
    assert.equal(walletCapFor({ perWallet: { perMinute: 2 } }, 3_500), 2);
    assert.equal(walletCapFor({}, 3_500), null);
  });
  it('the router console says it beside the node\'s name, with its answers from the node in the last minute', async () => {
    const { walletCapNodeCap } = await import('../src/router/console.ts');
    assert.equal(walletCapNodeCap({ walletCap: { perMinute: 2, holders: 5, yours: 5, lastMinute: 4 } }), ' <span class=cap>takes 5 requests a minute from your wallet, for holding $OREY (2 for others), answered 4 in the last minute</span>');
    assert.equal(walletCapNodeCap({ walletCap: { perMinute: 2, holders: 5, yours: 2, lastMinute: 2 } }), ' <span class=cap>takes 2 requests a minute from your wallet (5 with its $OREY holder price), answered 2 in the last minute</span>');
    assert.equal(walletCapNodeCap({ walletCap: { perMinute: 1_200, yours: 1_200, lastMinute: 0 } }), ' <span class=cap>takes 1,200 requests a minute from your wallet, answered 0 in the last minute</span>');
    assert.equal(walletCapNodeCap({}), '');
  });
});

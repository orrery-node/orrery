import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the nodes on the map that take more requests a minute from $OREY holders, in orrery doctor and the status tool', () => {
  it('names them, says how many from holders and from others, and whether this wallet gets the higher cap', async () => {
    const { holderWalletCapSummary } = await import('../src/holder.ts');
    const { holderWalletCapStatusText } = await import('../src/mcp.ts');
    const rate = { name: 'Rate Lab', walletCap: { perMinute: 2, holders: 5, yours: 5, lastMinute: 4 } };
    const brook = { name: null, address: 'Brook222xyz', walletCap: { perMinute: 60, holders: 1200, yours: 60, lastMinute: 0 } };
    const flat = { name: 'Flat', walletCap: { perMinute: 30, yours: 30, lastMinute: 1 } };
    assert.equal(holderWalletCapSummary([rate, flat, { name: 'None' }]), 'Rate Lab takes 5 requests a minute from holders (2 from others); your wallet gets the higher cap at it');
    assert.equal(holderWalletCapSummary([rate, brook]), 'Rate Lab takes 5 requests a minute from holders (2 from others), Brook222 takes 1,200 (60 from others); your wallet gets the higher cap at 1 of them');
    assert.equal(holderWalletCapSummary([brook]), 'Brook222 takes 1,200 requests a minute from holders (60 from others); your wallet does not get the higher cap yet');
    assert.equal(holderWalletCapSummary([flat]), '');
    assert.equal(holderWalletCapSummary(undefined), '');
    assert.equal(holderWalletCapStatusText([rate]), 'more requests a minute for $OREY holders: Rate Lab takes 5 requests a minute from holders (2 from others); your wallet gets the higher cap at it');
    assert.equal(holderWalletCapStatusText([]), '');
  });
});

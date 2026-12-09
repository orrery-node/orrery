import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('holder hours: a node keeps every model for $OREY holders at set hours of every day', () => {
  it('takes a from and a to of the day in UTC with holder prices, and refuses anything else', async () => {
    const { checkHolderHours } = await import('../src/manifest.ts');
    assert.deepEqual(checkHolderHours({ from: '14:00', to: '16:00' }, true), { from: '14:00', to: '16:00' });
    assert.equal(checkHolderHours(undefined, false), undefined);
    assert.throws(() => checkHolderHours({ from: '14:00', to: '16:00' }, false), /set "holder" tiers too/);
    for (const bad of [{ from: '24:00', to: '02:00' }, { from: '14:00', to: '14:00' }, { from: '9:00', to: '10:00' }, { from: '14:00' }, '14:00-16:00']) assert.throws(() => checkHolderHours(bad, true), /"holderHours" is a "from" and a "to"/);
  });
  it('knows when the hours it is inside end, past midnight too, and is null outside them', async () => {
    const { holderHoursEnd } = await import('../src/manifest.ts');
    const at = (h: number, m = 0) => Date.UTC(2026, 11, 9, h, m);
    assert.equal(holderHoursEnd({ from: '14:00', to: '16:00' }, at(15, 30)), '2026-12-09T16:00:00.000Z');
    assert.equal(holderHoursEnd({ from: '14:00', to: '16:00' }, at(14)), '2026-12-09T16:00:00.000Z');
    assert.equal(holderHoursEnd({ from: '14:00', to: '16:00' }, at(16)), null);
    assert.equal(holderHoursEnd({ from: '14:00', to: '16:00' }, at(9)), null);
    assert.equal(holderHoursEnd({ from: '22:00', to: '02:00' }, at(23, 30)), '2026-12-10T02:00:00.000Z');
    assert.equal(holderHoursEnd({ from: '22:00', to: '02:00' }, at(1)), '2026-12-09T02:00:00.000Z');
    assert.equal(holderHoursEnd({ from: '22:00', to: '02:00' }, at(12)), null);
    assert.equal(holderHoursEnd(undefined, at(15)), null);
  });
  it('tells a wallet without the holder price what the hours are and when it can ask again, and the node says it among what it gives holders', async () => {
    const { holderHoursRefusal } = await import('../src/manifest.ts');
    const { nodeOffersSentence } = await import('../src/provider/console.ts');
    assert.equal(holderHoursRefusal({ from: '14:00', to: '16:00' }, 10, '2026-12-09T16:00:00.000Z', 'OREY'), 'this node keeps every model for $OREY holders from 14:00 to 16:00 UTC every day, from 0.1% of the supply; every wallet can ask again at 9 Dec 16:00 UTC');
    assert.equal(nodeOffersSentence({ tiers: [{ share: 10, off: 2000 }], hours: { from: '14:00', to: '16:00' } }), '\u221220% with 0.1% of $OREY\u2019s supply; every model for them alone from 14:00 to 16:00 UTC every day');
  });
});

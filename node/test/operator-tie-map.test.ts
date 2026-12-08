import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const held = { name: 'Holder Rack', operatorHolds: { holds: true, readAt: '2026-12-08T21:52:07.000Z' } };
const plain = { name: 'Plain Rack', operatorHolds: { holds: false, readAt: '2026-12-08T21:52:07.000Z' } };
const unread: { name: string; operatorHolds?: { holds: boolean; readAt: string } } = { name: 'Quiet Rack' };

describe('nodes whose operators hold $OREY, on the router\'s list of nodes', () => {
  it('the router console marks a node whose operator it read to hold $OREY, asked first on a tie', async () => {
    const { operatorTieCap } = await import('../src/router/console.ts');
    assert.equal(operatorTieCap(held), ' <span class=cap>its operator holds $OREY, asked first on a tie</span>');
    assert.equal(operatorTieCap(plain), '');
    assert.equal(operatorTieCap(unread), '');
  });

  it('orrery providers says it beside the node, with when the router read it', async () => {
    const { operatorTieNodeText } = await import('../src/holder.ts');
    assert.equal(operatorTieNodeText(held.operatorHolds), 'its operator holds $OREY, asked first on a tie (read 21:52 UTC)  ');
    assert.equal(operatorTieNodeText(plain.operatorHolds), '');
    assert.equal(operatorTieNodeText(undefined), '');
    assert.equal(operatorTieNodeText({ holds: true, readAt: 'soon' }), '');
  });
});

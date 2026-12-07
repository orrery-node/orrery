import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { holderRoomNote, holderSlotsFree, nodeFullSaid } from '../src/router/server.ts';

describe('a router turned away by busy nodes that kept a slot free for $OREY holders', () => {
  it('reads how many holder slots stood free from the node\'s header, and nothing else', () => {
    assert.equal(holderSlotsFree('1'), 1);
    assert.equal(holderSlotsFree('3'), 3);
    for (const h of [null, '', '0', '-1', '1.5', 'two', '5000']) assert.equal(holderSlotsFree(h), 0, String(h));
  });

  it('says why the node turned it away', () => {
    assert.equal(nodeFullSaid(0), 'provider answered 503 (busy): every slot was answering');
    assert.equal(nodeFullSaid(1), 'provider answered 503 (busy): every slot open to every wallet was answering, while a slot kept for $OREY holders stood free');
    assert.equal(nodeFullSaid(2), 'provider answered 503 (busy): every slot open to every wallet was answering, while 2 slots kept for $OREY holders stood free');
  });

  it('names the nodes that had room for holders, and adds nothing when none did', () => {
    assert.equal(holderRoomNote([]), '');
    assert.equal(holderRoomNote(['Beacon Lanes']), '; Beacon Lanes kept a slot free for wallets that get its $OREY holder price');
    assert.equal(holderRoomNote(['Beacon Lanes', 'Halo', 'Ironbridge']), '; Beacon Lanes, Halo and Ironbridge kept a slot free for wallets that get their $OREY holder price');
  });
});

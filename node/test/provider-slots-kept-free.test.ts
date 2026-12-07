import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { busyMessage, Slots, slotsLine } from '../src/provider/slots.ts';

describe('a request turned away as busy while a slot kept for $OREY holders stood free', () => {
  it('counts a request without a holder price turned away while a holder lane stood free, and nothing else', async () => {
    const s = new Slots(2, 30, 1);
    const open = await s.take(0);
    assert.ok(open);
    assert.equal(s.keptFree, 1);
    assert.equal(await s.take(0), null);
    assert.equal(s.turnedAwayKeptFree, 1);
    const holder = await s.take(3_500);
    assert.ok(holder?.kept);
    assert.equal(s.keptFree, 0);
    assert.equal(await s.take(0), null);
    assert.equal(await s.take(2_000), null);
    assert.equal(s.turnedAwayKeptFree, 1);
    holder!.give();
    open!.give();
    assert.equal(s.keptFree, 0);
  });

  it('never counts on a node without holder lanes', async () => {
    const s = new Slots(1, 30);
    const held = await s.take(0);
    assert.equal(s.keptFree, 0);
    assert.equal(await s.take(0), null);
    assert.equal(s.turnedAwayKeptFree, 0);
    held!.give();
  });

  it('says the slots kept for holders stood free instead of that every slot was answering', () => {
    assert.equal(busyMessage(2, 0, 0, 30), "every one of this node's 2 slots was answering for 30 s; ask another node");
    assert.equal(busyMessage(2, 1, 0, 30), "every one of this node's 2 slots was answering for 30 s; ask another node");
    assert.equal(busyMessage(2, 1, 1, 30), "this node's one slot open to every wallet was answering for 30 s, while a slot kept for $OREY holders stood free; ask another node");
    assert.equal(busyMessage(6, 2, 2, 30), "all 4 of this node's slots open to every wallet were answering for 30 s, while 2 slots kept for $OREY holders stood free; ask another node");
  });

  it('puts the count in provider status', () => {
    assert.equal(slotsLine({ size: 2, busy: 1, waiting: 0, holdersWaiting: 0, holdersAhead: 0, holderSlots: 1, turnedAwayKeptFree: 1 }), '  slots                 1 of 2 answering (1 kept for holders), none waiting; one request without a holder price turned away as busy while a slot kept for holders stood free');
    assert.equal(slotsLine({ size: 4, busy: 3, waiting: 0, holdersWaiting: 0, holdersAhead: 0, holderSlots: 1, holdersKept: 2, turnedAwayKeptFree: 3 }), '  slots                 3 of 4 answering (1 kept for holders), none waiting; the kept slots answered holders 2 times while full for everyone else; 3 requests without a holder price turned away as busy while a slot kept for holders stood free');
  });
});

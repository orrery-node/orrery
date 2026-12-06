import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkHolderSlots, checkSlots, Slots, slotsLine } from '../src/provider/slots.ts';

describe('provider slots', () => {
  it('lets in as many answers as there are slots, then holders go first, the larger discount first, then in order', async () => {
    const s = new Slots(1, 5_000);
    const first = await s.take(0);
    assert.ok(first);
    const order: string[] = [];
    const wait = (name: string, off: number) => s.take(off).then((t) => { order.push(name); return t!; });
    const a = wait('plain-a', 0);
    const b = wait('plain-b', 0);
    const h20 = wait('holder-20', 2_000);
    const h35 = wait('holder-35', 3_500);
    assert.deepEqual(s.state, { size: 1, busy: 1, waiting: 4, holdersWaiting: 2, holdersAhead: 0, holderSlots: 0 });
    first!.give();
    const t35 = await h35;
    assert.equal(t35.passed, 2);
    t35.give();
    const t20 = await h20;
    assert.equal(t20.passed, 2);
    t20.give();
    const ta = await a;
    assert.equal(ta.passed, 0);
    ta.give();
    (await b).give();
    assert.deepEqual(order, ['holder-35', 'holder-20', 'plain-a', 'plain-b']);
    assert.deepEqual(s.state, { size: 1, busy: 0, waiting: 0, holdersWaiting: 0, holdersAhead: 2, holderSlots: 0 });
  });

  it('gives a slot back once however often it is called, and turns a request away after waiting too long', async () => {
    const s = new Slots(1, 30);
    const held = await s.take(0);
    const late = await s.take(3_500);
    assert.equal(late, null);
    assert.equal(s.state.waiting, 0);
    held!.give();
    held!.give();
    assert.equal(s.state.busy, 0);
    const again = await s.take(0);
    assert.ok(again);
    assert.equal(s.state.busy, 1);
  });

  it('counts a holder as going ahead only when it passed a request without a holder price that came first', async () => {
    const s = new Slots(1, 5_000);
    const first = await s.take(0);
    const h = s.take(2_000);
    const p = s.take(0);
    first!.give();
    const th = await h;
    assert.equal(th!.passed, 0);
    th!.give();
    (await p)!.give();
    assert.equal(s.state.holdersAhead, 0);
  });

  it('says in provider status how many slots are answering, who waits and how often holders went ahead', () => {
    assert.equal(slotsLine({ size: 4, busy: 4, waiting: 2, holdersWaiting: 1, holdersAhead: 3, holderSlots: 0 }), '  slots                 4 of 4 answering, 2 waiting (1 a holder); holders went ahead 3 times since start');
    assert.equal(slotsLine({ size: 4, busy: 1, waiting: 0, holdersWaiting: 0, holdersAhead: 1, holderSlots: 0 }), '  slots                 1 of 4 answering, none waiting; holders went ahead once since start');
    assert.equal(slotsLine({ size: 2, busy: 2, waiting: 3, holdersWaiting: 0, holdersAhead: 0, holderSlots: 0 }), '  slots                 2 of 2 answering, 3 waiting');
  });

  it('says when a holder\'s place is kept for the next step of a job, and how often holders came back to one', () => {
    assert.equal(slotsLine({ size: 1, busy: 1, waiting: 1, holdersWaiting: 0, holdersAhead: 0, holderSlots: 0, placesHeld: 1 }), "  slots                 1 of 1 answering, 1 waiting; 1 place held for a holder's next step");
    assert.equal(slotsLine({ size: 4, busy: 2, waiting: 0, holdersWaiting: 0, holdersAhead: 1, holderSlots: 0, placesHeld: 2, placesResumed: 1 }), "  slots                 2 of 4 answering, none waiting; 2 places held for a holder's next step; holders went ahead once since start; holders came back to a place kept for them once between the steps of a job");
    assert.equal(slotsLine({ size: 1, busy: 0, waiting: 0, holdersWaiting: 0, holdersAhead: 1, holderSlots: 0, placesResumed: 3 }), '  slots                 0 of 1 answering, none waiting; holders went ahead once since start; holders came back to a place kept for them 3 times between the steps of a job');
  });

  it('keeps holder lanes: requests without a holder price never take them, a holder goes straight in while they wait', async () => {
    const s = new Slots(2, 5_000, 1);
    const a = await s.take(0);
    assert.ok(a);
    const order: string[] = [];
    const b = s.take(0).then((t) => { order.push('plain-b'); return t!; });
    assert.deepEqual(s.state, { size: 2, busy: 1, waiting: 1, holdersWaiting: 0, holdersAhead: 0, holderSlots: 1 });
    const h = await s.take(3_500);
    order.push('holder');
    assert.ok(h);
    assert.equal(h!.passed, 1);
    assert.equal(h!.waitedMs, 0);
    assert.deepEqual(s.state, { size: 2, busy: 2, waiting: 1, holdersWaiting: 0, holdersAhead: 1, holderSlots: 1 });
    h!.give();
    assert.equal(s.state.waiting, 1, 'the holder lane it freed is not given to a request without a holder price');
    a!.give();
    (await b).give();
    assert.deepEqual(order, ['holder', 'plain-b']);
    assert.equal(slotsLine(s.state), '  slots                 0 of 2 answering (1 kept for holders), none waiting; holders went ahead once since start');
  });

  it('marks a holder answered in a slot kept for holders while every other slot was answering, and counts it', async () => {
    const s = new Slots(3, 5_000, 1);
    const a1 = await s.take(0);
    const h0 = await s.take(2_000);
    assert.equal(a1!.kept, false);
    assert.equal(h0!.kept, false, 'a holder that found a slot open to everyone took that one');
    const a2 = await s.take(0);
    assert.equal(a2!.kept, false);
    h0!.give();
    const b = await s.take(3_500);
    assert.equal(b!.kept, true, 'both slots open to everyone were answering, so this holder is in the kept one');
    assert.equal(b!.passed, 0);
    assert.equal(s.holdersKept, 1);
    a1!.give();
    const c = await s.take(0);
    assert.equal(c!.kept, false);
    const late = s.take(2_000);
    b!.give();
    assert.equal((await late)!.kept, true, 'a waiting holder let into the kept slot is counted the same');
    assert.equal(s.holdersKept, 2);
    assert.equal(slotsLine({ ...s.state, holdersKept: s.holdersKept }), '  slots                 3 of 3 answering (1 kept for holders), none waiting; the kept slots answered holders 2 times while full for everyone else');
    assert.equal(slotsLine({ size: 2, busy: 1, waiting: 0, holdersWaiting: 0, holdersAhead: 1, holderSlots: 1, holdersKept: 1 }), '  slots                 1 of 2 answering (1 kept for holders), none waiting; holders went ahead once since start; the kept slots answered holders once while full for everyone else');
  });

  it('reads "holderSlots" only with "slots" and holder prices, leaving everyone else at least one slot', () => {
    assert.equal(checkHolderSlots(undefined, undefined, false), 0);
    assert.equal(checkHolderSlots(1, 4, true), 1);
    assert.equal(checkHolderSlots(3, 4, true), 3);
    assert.throws(() => checkHolderSlots(1, undefined, true), /set "slots" too/);
    assert.throws(() => checkHolderSlots(1, 4, false), /set "holder" tiers too/);
    for (const bad of [0, 4, 5, 1.5, '1']) assert.throws(() => checkHolderSlots(bad, 4, true), /"holderSlots" must be a whole number from 1 to 3/);
  });

  it('reads "slots" from provider.json as a whole number from 1 to 1,024', () => {
    assert.equal(checkSlots(undefined), undefined);
    assert.equal(checkSlots(4), 4);
    for (const bad of [0, -1, 2.5, 1_025, '4', null]) assert.throws(() => checkSlots(bad), /"slots" must be a whole number from 1 to 1024/);
  });
});

describe('the node console on answers from slots kept for $OREY holders', () => {
  it('tags such an answer in its list, and nothing else', async () => {
    const { nodeKeptSlotCap } = await import('../src/provider/console.ts');
    assert.equal(nodeKeptSlotCap({ keptSlot: true }), ' <span class=go>kept slot, the rest full</span>');
    assert.equal(nodeKeptSlotCap({}), '');
    assert.equal(nodeKeptSlotCap({ keptSlot: false }), '');
  });
});

describe('a node\u2019s earnings on answers from slots kept for $OREY holders', () => {
  it('says how many went to holders from those slots', async () => {
    const { keptSlotNodeLine } = await import('../src/spend.ts');
    assert.equal(keptSlotNodeLine(3), '3 of these answers went to $OREY holders from the slots this node keeps for them, the rest full.');
    assert.equal(keptSlotNodeLine(1), 'One of these answers went to a $OREY holder from a slot this node keeps for holders, the rest full.');
    assert.equal(keptSlotNodeLine(0), '');
  });

  it('puts it in the node console\u2019s note under its earnings, before the line on models kept for holders', async () => {
    const { nodeHeldNote } = await import('../src/provider/console.ts');
    const slot = { answers: 2, line: '2 of these answers went to $OREY holders from the slots this node keeps for them, the rest full.' };
    const kept = { answers: 1, line: 'One of these answers came from a model this node keeps for $OREY holders.' };
    assert.equal(nodeHeldNote({ holders: { answers: 3, line: '3 of 5 answers went at your holder price' }, keptSlot: slot, holdersOnly: kept }), `3 of 5 answers went at your holder price. ${slot.line} ${kept.line}`);
    assert.equal(nodeHeldNote({ keptSlot: slot }), slot.line);
    assert.equal(nodeHeldNote({ keptSlot: { answers: 0, line: '' } }), '');
  });
});

describe('a holder keeping its place between the steps of a long job', () => {
  it('holds the slot for that holder after the answer, lets its next step straight back in ahead of a waiter, and lets the place go when nobody comes back', async () => {
    const s = new Slots(1, 5_000);
    const step1 = await s.take(3_500, 'agent');
    assert.ok(step1);
    step1!.keep('agent', 200);
    const order: string[] = [];
    const plain = s.take(0, 'someone').then((t) => { order.push('plain'); return t!; });
    step1!.give();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(s.state.busy, 1);
    assert.equal(s.state.placesHeld, 1);
    assert.equal(order.length, 0);
    const step2 = await s.take(3_500, 'agent');
    order.push('step 2');
    assert.equal(step2!.resumed, true);
    assert.equal(step2!.passed, 1);
    assert.ok(step2!.heldMs >= 15 && step2!.heldMs < 200, String(step2!.heldMs));
    assert.equal(s.placesResumed, 1);
    step2!.give();
    (await plain).give();
    assert.deepEqual(order, ['step 2', 'plain']);
    assert.equal(s.state.busy, 0);

    const once = await s.take(3_500, 'agent');
    once!.keep('agent', 30);
    const later = s.take(0, 'someone');
    once!.give();
    const t0 = Date.now();
    const got = await later;
    assert.ok(Date.now() - t0 >= 25, 'a place nobody comes back for is let go only when its time runs out');
    assert.equal(got!.resumed, false);
    got!.give();
    assert.deepEqual([s.state.busy, s.state.placesHeld], [0, undefined]);
  });

  it('keeps a place only for a holder, and only for the same holder', async () => {
    const s = new Slots(1, 5_000);
    const plain = await s.take(0, 'plain');
    plain!.keep('plain', 1_000);
    plain!.give();
    assert.equal(s.state.busy, 0);
    const a = await s.take(3_500, 'a');
    a!.keep('a', 50);
    a!.give();
    const b = s.take(3_500, 'b');
    const tb = await b;
    assert.equal(tb!.resumed, false);
    tb!.give();
  });
});

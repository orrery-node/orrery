import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { BOOK_PREFIX, bookingBusy, bookingCap, bookingHoldersOnly, bookingProblem, bookMessage, signBooking } from '../src/provider/booking.ts';
import { Slots, slotsSentence } from '../src/provider/slots.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('a booking is the channel session key signing the prefix, the channel, the node and the time', () => {
  const session = Keypair.generate();
  const channel = Keypair.generate().publicKey;
  const node = Keypair.generate().publicKey;
  const m = bookMessage(channel, node, 1_765_000_000);
  assert.equal(m.length, BOOK_PREFIX.length + 32 + 32 + 8);
  assert.ok(m.subarray(0, BOOK_PREFIX.length).equals(BOOK_PREFIX));
  const b = signBooking(signerOf(session), channel, node, 1_765_000_000);
  assert.equal(b.channel, channel.toBase58());
  assert.equal(bookingProblem(b, session.publicKey, node, 1_765_000_010), null);
});

test('a node refuses a booking signed by another key, for another node, too old, or already taken', () => {
  const session = Keypair.generate();
  const channel = Keypair.generate().publicKey;
  const node = Keypair.generate().publicKey;
  const at = 1_765_000_000;
  const b = signBooking(signerOf(session), channel, node, at);
  assert.equal(bookingProblem(b, Keypair.generate().publicKey, node, at), 'the booking signature does not match the channel session key');
  assert.equal(bookingProblem(b, session.publicKey, Keypair.generate().publicKey, at), 'the booking signature does not match the channel session key');
  assert.equal(bookingProblem({ ...b, at: at + 1 }, session.publicKey, node, at), 'the booking signature does not match the channel session key');
  assert.equal(bookingProblem(b, session.publicKey, node, at + 31), `the booking was signed at ${at}, more than 30 s from this node's clock (${at + 31}); sign it again`);
  assert.equal(bookingProblem(b, session.publicKey, node, at - 31), `the booking was signed at ${at}, more than 30 s from this node's clock (${at - 31}); sign it again`);
  assert.equal(bookingProblem(b, session.publicKey, node, at + 5, at), 'this booking was already taken; sign a new one');
  assert.equal(bookingProblem(signBooking(signerOf(session), channel, node, at + 1), session.publicKey, node, at + 5, at), null);
  assert.equal(bookingProblem({ ...b, signature: '0OIl' }, session.publicKey, node, at), 'the booking signature is not base58');
  assert.equal(bookingProblem({ ...b, at: 1.5 }, session.publicKey, node, at), 'a booking carries its time in whole seconds');
});

test('a booked slot is held busy until the job starts, and its first request goes straight in ahead of one waiting', async () => {
  const s = new Slots(1, 5_000);
  const got = s.book('holder-ch', 3500, 2_000, 1);
  assert.ok(typeof got === 'object' && !got.already);
  assert.equal(s.state.busy, 1);
  assert.equal(s.state.placesBooked, 1);
  assert.equal(s.state.placesHeld, undefined);
  const order: string[] = [];
  const plain = s.take(0).then((t) => { order.push('plain'); return t; });
  await sleep(20);
  assert.equal(s.state.waiting, 1);
  const holder = await s.take(3500, 'holder-ch');
  order.push('holder');
  assert.equal(holder?.booked, true);
  assert.equal(holder?.resumed, false);
  assert.equal(holder?.passed, 1);
  assert.ok((holder?.heldMs ?? 0) >= 15);
  assert.equal(s.state.placesBooked, undefined);
  assert.equal(s.state.bookingsUsed, 1);
  holder!.give();
  const p = await plain;
  assert.deepEqual(order, ['holder', 'plain']);
  p!.give();
  assert.equal(s.state.busy, 0);
  assert.equal(slotsSentence(s.state), '0 of 1 answering, none waiting; holders went ahead once since start; holders started a job in a slot they booked');
});

test('a booking nobody uses is let go when the time runs out, and counted', async () => {
  const s = new Slots(2, 5_000);
  assert.ok(typeof s.book('a', 2000, 40, 1) === 'object');
  assert.equal(slotsSentence(s.state), '1 of 2 answering, none waiting; 1 slot booked by a holder ahead of a job');
  await sleep(90);
  assert.equal(s.state.busy, 0);
  assert.equal(s.state.bookingsLapsed, 1);
  assert.equal(slotsSentence(s.state), '0 of 2 answering, none waiting; one booking let go unused');
});

test('a node holds no more bookings than its slots kept for holders (one when it keeps none), books only a free slot, and a second ask gets the same hold', () => {
  assert.equal(bookingCap(0), 1);
  assert.equal(bookingCap(2), 2);
  const s = new Slots(4, 5_000, 2);
  const a = s.book('a', 2000, 1_000, bookingCap(2));
  const again = s.book('a', 2000, 5_000, bookingCap(2));
  assert.ok(typeof a === 'object' && typeof again === 'object');
  assert.equal(again.already, true);
  assert.equal(again.until, a.until);
  assert.ok(typeof s.book('b', 2000, 1_000, bookingCap(2)) === 'object');
  assert.equal(s.book('c', 2000, 1_000, bookingCap(2)), 'capped');
  assert.equal(s.state.busy, 2);
  const one = new Slots(1, 5_000);
  void one.take(0);
  assert.equal(one.book('x', 2000, 1_000, 1), 'full');
  assert.equal(new Slots(1).book('y', 0, 1_000, 1), 'full');
  assert.equal(bookingBusy('capped', 4, 2), 'this node already holds 2 slots booked by $OREY holders; ask another node');
  assert.equal(bookingBusy('capped', 1, 1), 'this node already holds a slot booked by $OREY holders; ask another node');
  assert.equal(bookingBusy('full', 1, 1), "every one of this node's 1 slots is answering; ask another node");
  assert.equal(bookingHoldersOnly(10, 'OREY'), 'booking a slot ahead of a job on this node is for $OREY holders, from 0.1% of the supply; send the request when the job starts');
});

test('a holder whose place is kept from its last step keeps that hold when it books, and the place still counts as kept', () => {
  const s = new Slots(1, 5_000);
  return s.take(2000, 'ch').then((t) => {
    t!.keep('ch', 1_000);
    t!.give();
    assert.equal(s.state.placesHeld, 1);
    const b = s.book('ch', 2000, 5_000, 1);
    assert.ok(typeof b === 'object' && b.already);
    assert.equal(s.state.placesHeld, 1);
    assert.equal(s.state.placesBooked, undefined);
  });
});

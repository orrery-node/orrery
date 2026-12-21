import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notesMessage, readRelayHolders, readRelayHoldersOnly } from '../src/router/notes.ts';

test('a router signs its notes as a fixed prefix and each node\u2019s record in a fixed key order, whatever order they came in', () => {
  const m = Buffer.from(notesMessage(1_797_000_000_000, [{ answered: 3, sent: 4, up: 9, checks: 10, address: 'Kz1' }])).toString();
  assert.equal(m, 'orrery/notes/1{"at":1797000000000,"nodes":[{"address":"Kz1","checks":10,"up":9,"sent":4,"answered":3}]}');
});

test('what a router signs of a node is its record alone: anything else put beside it is not signed', () => {
  const plain = { address: 'Kz1', checks: 2, up: 2, sent: 1, answered: 1 };
  const padded = { ...plain, name: 'Kestrel', note: 'trust me' };
  assert.deepEqual(Buffer.from(notesMessage(5, [padded])), Buffer.from(notesMessage(5, [plain])));
  assert.notDeepEqual(Buffer.from(notesMessage(5, [{ ...plain, answered: 2 }])), Buffer.from(notesMessage(5, [plain])));
  assert.notDeepEqual(Buffer.from(notesMessage(6, [plain])), Buffer.from(notesMessage(5, [plain])));
});

test('whether a peer\u2019s relay keeps carrying $OREY holders when full, and whether it carries holders only', () => {
  const relay = (r: Record<string, unknown>) => ({ relay: { port: 9100, ...r } });
  assert.equal(readRelayHolders(relay({ holders: true })), true);
  assert.equal(readRelayHolders(relay({})), false);
  assert.equal(readRelayHolders(relay({ holders: 'true' })), false);
  assert.equal(readRelayHoldersOnly(relay({ holdersOnly: true })), true);
  assert.equal(readRelayHoldersOnly(relay({ holders: true })), false);
});

test('a peer that runs no relay, or names a port no relay can have, says nothing about holders either way', () => {
  for (const j of [null, {}, { relay: null }, { relay: { holders: true } }, { relay: { port: 0, holders: true } }, { relay: { port: 70_000, holdersOnly: true } }, { relay: { port: 91.5, holders: true } }]) {
    assert.equal(readRelayHolders(j), null);
    assert.equal(readRelayHoldersOnly(j), null);
  }
});

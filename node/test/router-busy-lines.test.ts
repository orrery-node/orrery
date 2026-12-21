import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nodeFullSaid, relaysAsideLine, walletCapWhy } from '../src/router/server.ts';

test('a node\u2019s cap on one wallet is said with its own count, and what a holder gets when it differs', () => {
  assert.equal(walletCapWhy({ perMinute: 1, holders: 0 }), 'this wallet reached the 1 request a minute the node takes from one wallet');
  assert.equal(walletCapWhy({ perMinute: 2, holders: 5 }), 'this wallet reached the 2 requests a minute the node takes from one wallet (5 from a wallet that gets its $OREY holder price)');
  assert.equal(walletCapWhy({ perMinute: 1_200, holders: 3_000 }), 'this wallet reached the 1,200 requests a minute the node takes from one wallet (3,000 from a wallet that gets its $OREY holder price)');
  assert.equal(nodeFullSaid(0, { perMinute: 2, holders: 0 }), 'provider answered 503 (busy): this wallet reached the 2 requests a minute the node takes from one wallet');
});

test('with a proxy set, the router says it never reaches nodes through a peer\u2019s relay, which would see this computer', () => {
  assert.equal(relaysAsideLine('socks5://127.0.0.1:9050'), '--proxy-via-peers stands aside while socks5://127.0.0.1:9050 is set: requests to nodes leave through it, never straight to a peer\'s relay, which would see this computer');
});

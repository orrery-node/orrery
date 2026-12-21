import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isIPv4 } from 'node:net';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { beaconMessage, beaconSigned, networkAddress, routerBeaconMessage, routerBeaconSigned, signBeacon, signRouterBeacon } from '../src/lan.ts';

const listing = Keypair.generate().publicKey.toBase58();

test('a node\u2019s beacon signs a fixed prefix and its listing, URL and time in a fixed key order', () => {
  const m = Buffer.from(beaconMessage(listing, 'http://192.168.1.14:8787', 1_797_000_000_000)).toString();
  assert.equal(m, `orrery/lan/1{"listing":"${listing}","url":"http://192.168.1.14:8787","at":1797000000000}`);
});

test('a router\u2019s beacon signs a prefix of its own, so the same values never make the same bytes', () => {
  const m = Buffer.from(routerBeaconMessage(listing, 'http://192.168.1.14:17171', 1_797_000_000_000)).toString();
  assert.equal(m, `orrery/lan-router/1{"router":"${listing}","url":"http://192.168.1.14:17171","at":1797000000000}`);
  assert.notDeepEqual(Buffer.from(beaconMessage(listing, 'u', 1)), Buffer.from(routerBeaconMessage(listing, 'u', 1)));
});

test('a node beacon\u2019s signature does not pass as a router\u2019s, nor a router\u2019s as a node\u2019s, under the same key', () => {
  const kp = Keypair.generate();
  const key = kp.publicKey.toBase58();
  const now = Date.now();
  const node = signBeacon(key, 'http://192.168.1.14:8787', now, signerOf(kp));
  const router = signRouterBeacon(key, 'http://192.168.1.14:8787', now, signerOf(kp));
  assert.equal(beaconSigned(node, kp.publicKey, now), true);
  assert.equal(routerBeaconSigned(router, now), true);
  assert.equal(routerBeaconSigned({ ...router, sig: node.sig }, now), false);
  assert.equal(beaconSigned({ ...node, sig: router.sig }, kp.publicKey, now), false);
});

test('this computer\u2019s address on its network is an IPv4 address outside loopback, or none', () => {
  const a = networkAddress();
  assert.ok(a === null || (isIPv4(a) && !a.startsWith('127.')));
});

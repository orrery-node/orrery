import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import type { Beacon } from '../src/lan.ts';
import { lanShareMessage, lanShareSigned, signLanShare } from '../src/router/lanshare.ts';

const beacon = { lan: 1, listing: 'Lst1', url: 'http://192.168.1.20:7070', at: 5, sig: 'Sig1' } as Beacon;

test('a router signs its share as a fixed prefix, the time and each beacon in one key order', () => {
  const want = `orrery/lan-share/1${JSON.stringify({ at: 9, beacons: [{ lan: 1, listing: 'Lst1', url: 'http://192.168.1.20:7070', at: 5, sig: 'Sig1' }] })}`;
  assert.equal(Buffer.from(lanShareMessage(9, [beacon])).toString(), want);
  const shuffled = { sig: 'Sig1', at: 5, url: 'http://192.168.1.20:7070', listing: 'Lst1', lan: 1 } as Beacon;
  assert.deepEqual(lanShareMessage(9, [shuffled]), lanShareMessage(9, [beacon]), 'the order the beacon came in does not change the bytes');
  assert.notDeepEqual(lanShareMessage(10, [beacon]), lanShareMessage(9, [beacon]));
  assert.notDeepEqual(lanShareMessage(9, [beacon, beacon]), lanShareMessage(9, [beacon]));
});

test('a field a beacon carries beyond its five is neither signed nor needed: the share still checks without it', () => {
  const router = Keypair.generate();
  const now = Date.parse('2026-12-21T06:00:00Z');
  const extra = { ...beacon, note: 'not signed' } as Beacon;
  assert.deepEqual(lanShareMessage(now, [extra]), lanShareMessage(now, [beacon]));
  const share = signLanShare([extra], now, router.publicKey.toBase58(), signerOf(router));
  assert.equal(lanShareSigned({ ...share, beacons: [beacon] }, router.publicKey.toBase58(), now), true);
  assert.equal(lanShareSigned(share, Keypair.generate().publicKey.toBase58(), now), false, 'by another key');
});

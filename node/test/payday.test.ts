import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { MOST_A_ROUND, PAYDAY_MS, duePayouts, payOut, type Signed } from '../../web/src/lib/payday.ts';
import { encodeVoucher, signVoucher } from '../src/chain/voucher.ts';
import { signerOf } from '../src/keys.ts';

const now = Date.parse('2026-12-24T12:00:00Z');
const session = Keypair.generate();
const node = () => Keypair.generate().publicKey.toBase58();
const signed = (over: Partial<Signed> = {}, units = 1_400n): Signed => {
  const channel = node();
  return { provider: node(), channel, cumulative: units, voucher: encodeVoucher(signVoucher(signerOf(session), new PublicKey(channel), units, new Uint8Array(32))), openedAt: now - PAYDAY_MS, ...over };
};

test('a node is due its money a day after the channel opened, and then a day after the last look', () => {
  const c = signed();
  assert.deepEqual(duePayouts([c], new Map(), [], now), [c]);
  assert.deepEqual(duePayouts([{ ...c, openedAt: now - PAYDAY_MS + 1 }], new Map(), [], now), []);
  assert.deepEqual(duePayouts([c], new Map([[c.channel, now - PAYDAY_MS + 1]]), [], now), []);
  assert.deepEqual(duePayouts([c], new Map([[c.channel, now - PAYDAY_MS]]), [], now), [c]);
});

test('any amount counts, while nothing signed and the team\u2019s own nodes do not', () => {
  const least = signed({}, 1n), nothing = signed({ cumulative: 0n, voucher: null }), ours = signed();
  assert.deepEqual(duePayouts([nothing, ours, least], new Map(), [ours.provider], now), [least]);
});

test('a long list goes out a round at a time, the longest waiting first', () => {
  const all = Array.from({ length: MOST_A_ROUND + 5 }, (_, i) => signed({ openedAt: now - PAYDAY_MS - i * 1000 }));
  const first = duePayouts(all, new Map(), [], now);
  assert.equal(first.length, MOST_A_ROUND);
  assert.equal(first[0], all.at(-1));
  const looked = new Map(first.map((c) => [c.channel, now]));
  assert.deepEqual(new Set(duePayouts(all, looked, [], now)), new Set(all.slice(0, 5)));
});

test('nothing due asks the chain nothing', async () => {
  const conn = new Proxy({}, { get: () => assert.fail('the chain was asked') }) as Connection;
  const sent = await payOut({ conn, wallet: Keypair.generate(), session: session.publicKey, mint: Keypair.generate().publicKey, list: [signed({ openedAt: now })], lookedAt: new Map(), team: [], walletOf: () => undefined, nowMs: now, log: () => undefined });
  assert.deepEqual(sent, []);
});

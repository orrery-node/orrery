import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { MOST_A_ROUND, PAYDAY_MS, duePayouts, payOut, whyNot, type Signed } from '../../web/src/lib/payday.ts';
import { ACCOUNT } from '../src/chain/program.ts';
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

test('a node that has gone off is due at once, once for each amount, and one that is still answering waits for its day', () => {
  const off = signed({ openedAt: now }), on = signed({ openedAt: now }), empty = signed({ openedAt: now, cumulative: 0n, voucher: null }), ours = signed({ openedAt: now });
  const away = { is: (p: string) => p !== on.provider, handed: new Map<string, bigint>() };
  const due = (list = [off, on, empty, ours]) => duePayouts(list, new Map([[off.channel, now]]), [ours.provider], now, away);
  assert.deepEqual(due(), [off]);
  away.handed.set(off.channel, off.cumulative);
  assert.deepEqual(due(), []);
  const more = { ...off, cumulative: off.cumulative + 1n };
  assert.deepEqual(due([more]), [more]);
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

/** One open channel as the chain holds it, with a fifth of a dollar in it and nothing taken out. */
const onChain = () => {
  const d = Buffer.alloc(300);
  Buffer.from(ACCOUNT.Channel).copy(d, 0);
  d.writeBigUInt64LE(200_000n, 8 + 32 * 4 + 8);
  return { data: d };
};
const simulated = (said: string, logs: string[]) =>
  Object.assign(new Error(`Simulation failed. \nMessage: ${said}. \nLogs: \n${JSON.stringify(logs, null, 2)}. \nCatch the \`SendTransactionError\` and call \`getLogs()\` on it for full details.`), { logs });
const chain = (sends: (() => string)[]) => {
  let n = 0;
  const next = () => sends[Math.min(n++, sends.length - 1)]();
  const conn = {
    getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map(onChain),
    // The site runs the release of orrery-node that is on npm: up to 1.22.0 that one waits over a websocket, and from
    // 1.23.0 it asks. Both are answered here.
    sendTransaction: async () => next(),
    confirmTransaction: async () => ({ value: { err: null } }),
    getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1_000 }),
    sendRawTransaction: async () => next(),
    getSignatureStatuses: async () => ({ value: [{ confirmationStatus: 'confirmed', err: null }] }),
  } as unknown as Connection;
  return { conn, tried: () => n };
};
const once = (conn: Connection, c: Signed, lookedAt: Map<string, number>, log: (l: string) => void) =>
  payOut({ conn, wallet: Keypair.generate(), session: session.publicKey, mint: Keypair.generate().publicKey, list: [c], lookedAt, team: [], walletOf: () => Keypair.generate().publicKey, nowMs: now, log });

test('a check that failed because the RPC had not seen the blockhash yet is sent again at once, and the node is paid', async () => {
  const c = signed(), looked = new Map<string, number>(), said: string[] = [];
  const { conn, tried } = chain([() => { throw simulated('Transaction simulation failed: Blockhash not found', []); }, () => 'signature']);
  const sent = await once(conn, c, looked, (l) => said.push(l));
  assert.deepEqual(sent, [{ provider: c.provider, units: 1_400n, tx: 'signature' }]);
  assert.equal(tried(), 2);
  assert.equal(looked.get(c.channel), now);
  assert.match(said.join('\n'), /^paid out 1400 units to the wallet of /);
});

test('a payout the program refuses says why, is not sent again at once, and stays due for the next round', async () => {
  const c = signed(), looked = new Map<string, number>(), said: string[] = [];
  const { conn, tried } = chain([() => { throw simulated('Transaction simulation failed: Error processing Instruction 1: custom program error: 0x1775', ['Program log: AnchorError', 'Program failed: custom program error: 0x1775']); }]);
  assert.deepEqual(await once(conn, c, looked, (l) => said.push(l)), []);
  assert.equal(tried(), 1);
  assert.deepEqual(duePayouts([c], looked, [], now), [c]);
  assert.match(said[0], /Error processing Instruction 1: custom program error: 0x1775 \| Program failed: custom program error: 0x1775; it is tried again within the hour$/);
});

test('the reason never carries the address of the RPC', () => {
  assert.equal(whyNot(new Error('fetch to https://rpc.example.com/?api-key=secret failed')), 'fetch to the RPC failed');
});

test('what went to a node that is off is remembered, so the chain is not asked about it again; a payout that failed is not', async () => {
  const c = signed({ openedAt: now }), away = { is: () => true, handed: new Map<string, bigint>() };
  const pay = (conn: Connection) => payOut({ conn, wallet: Keypair.generate(), session: session.publicKey, mint: Keypair.generate().publicKey, list: [c], lookedAt: new Map([[c.channel, now]]), team: [], walletOf: () => Keypair.generate().publicKey, nowMs: now, log: () => undefined, away });
  const refuses = chain([() => { throw simulated('Transaction simulation failed: Error processing Instruction 1: custom program error: 0x1775', []); }]);
  assert.deepEqual(await pay(refuses.conn), []);
  assert.equal(away.handed.size, 0);
  assert.deepEqual(await pay(chain([() => 'signature']).conn), [{ provider: c.provider, units: 1_400n, tx: 'signature' }]);
  assert.equal(away.handed.get(c.channel), 1_400n);
  assert.deepEqual(await pay(new Proxy({}, { get: () => assert.fail('the chain was asked') }) as Connection), []);
});

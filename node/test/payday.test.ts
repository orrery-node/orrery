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
  const conn = {
    getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map(onChain),
    sendTransaction: async () => sends[Math.min(n++, sends.length - 1)](),
    confirmTransaction: async () => ({ value: { err: null } }),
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

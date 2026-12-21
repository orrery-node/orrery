import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { ACCOUNT, decodeChannel, decodeConfig, decodeProvider } from '../src/chain/program.ts';

const u8 = (n: number) => Buffer.from([n]);
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const i64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigInt64LE(n); return b; };
const str = (s: string) => Buffer.concat([u32(Buffer.byteLength(s, 'utf8')), Buffer.from(s, 'utf8')]);
const key = () => Keypair.generate().publicKey;
const fill = (n: number, b: number) => Buffer.alloc(n, b);

test('a Provider account reads field by field, the enclave claim included', () => {
  const [authority, nodeKey] = [key(), key()];
  const data = Buffer.concat([
    ACCOUNT.Provider, authority.toBuffer(), nodeKey.toBuffer(), str('https://vault-nine.example:8443'), fill(32, 0x11), u32(7), u8(1),
    u8(2), fill(48, 0x22), fill(32, 0x33), fill(32, 0x44), i64(1_798_000_000n),
    u64(5_000_000n), u64(1_000_000n), i64(1_797_000_000n), u64(123_456n), u64(9n), u64(4n), i64(1_790_000_000n), i64(1_796_500_000n),
  ]);
  const p = decodeProvider(data);
  assert.ok(p.authority.equals(authority) && p.nodeKey.equals(nodeKey));
  assert.equal(p.endpoint, 'https://vault-nine.example:8443');
  assert.equal(p.manifestHash.toString('hex'), '11'.repeat(32));
  assert.equal(p.manifestSeq, 7);
  assert.equal(p.active, true);
  assert.equal(p.teeKind, 2);
  assert.equal(p.teeMeasurement.toString('hex'), '22'.repeat(48));
  assert.equal(p.teeReportHash.toString('hex'), '33'.repeat(32));
  assert.equal(p.teeKey.toString('hex'), '44'.repeat(32));
  assert.equal(p.teeExpiresAt, 1_798_000_000n);
  assert.deepEqual([p.bonded, p.unbonding, p.unbondAt, p.settled, p.redeems, p.channels, p.registeredAt, p.lastSettledAt],
    [5_000_000n, 1_000_000n, 1_797_000_000n, 123_456n, 9n, 4n, 1_790_000_000n, 1_796_500_000n]);
});

test('a Provider account with no enclave claim reads kind none, zero bytes and an inactive flag', () => {
  const data = Buffer.concat([
    ACCOUNT.Provider, key().toBuffer(), key().toBuffer(), str('http://n\u00e9ud.example'), fill(32, 0), u32(0), u8(0),
    u8(0), fill(48, 0), fill(32, 0), fill(32, 0), i64(0n), u64(0n), u64(0n), i64(0n), u64(0n), u64(0n), u64(0n), i64(0n), i64(0n),
  ]);
  const p = decodeProvider(data);
  assert.equal(p.endpoint, 'http://n\u00e9ud.example');
  assert.equal(p.active, false);
  assert.equal(p.teeKind, 0);
  assert.ok(p.teeKey.every((b) => b === 0));
  assert.equal(p.teeExpiresAt, 0n);
});

test('a Channel account reads its payer, node, session key, mint, deposit, what was redeemed and when it closes', () => {
  const [payer, provider, session, mint] = [key(), key(), key(), key()];
  const data = Buffer.concat([ACCOUNT.Channel, payer.toBuffer(), provider.toBuffer(), session.toBuffer(), mint.toBuffer(), u64(3n), u64(2_000_000n), u64(1_250n), fill(32, 0x5a), i64(1_796_000_000n), i64(-1n)]);
  const c = decodeChannel(data);
  assert.ok(c.payer.equals(payer) && c.provider.equals(provider) && c.sessionKey.equals(session) && c.mint.equals(mint));
  assert.deepEqual([c.id, c.deposit, c.redeemed, c.openedAt, c.closingAt], [3n, 2_000_000n, 1_250n, 1_796_000_000n, -1n]);
  assert.equal(c.usageHash.toString('hex'), '5a'.repeat(32));
});

test('the Config account reads its admin, mints and network-wide totals', () => {
  const [admin, pending, settle, bond] = [key(), key(), key(), PublicKey.default];
  const data = Buffer.concat([ACCOUNT.Config, admin.toBuffer(), pending.toBuffer(), settle.toBuffer(), bond.toBuffer(), i64(86_400n), i64(604_800n), u64(100_000n), u64(12n), u64(340n), u64(9_876_543n)]);
  const c = decodeConfig(data);
  assert.ok(c.admin.equals(admin) && c.pendingAdmin.equals(pending) && c.settleMint.equals(settle) && c.bondMint.equals(PublicKey.default));
  assert.deepEqual([c.closeGraceSecs, c.unbondSecs, c.minDeposit, c.providers, c.channels, c.settled], [86_400n, 604_800n, 100_000n, 12n, 340n, 9_876_543n]);
});

test('each decoder refuses an account of another kind and one too short to name its kind', () => {
  const channelBytes = Buffer.concat([ACCOUNT.Channel, fill(200, 0)]);
  assert.throws(() => decodeProvider(channelBytes), /not a Provider account/);
  assert.throws(() => decodeConfig(channelBytes), /not a Config account/);
  assert.throws(() => decodeChannel(Buffer.concat([ACCOUNT.Provider, fill(200, 0)])), /not a Channel account/);
  assert.throws(() => decodeChannel(ACCOUNT.Channel.subarray(0, 7)), /not a Channel account/);
  assert.throws(() => decodeProvider(Buffer.alloc(0)), /not a Provider account/);
});

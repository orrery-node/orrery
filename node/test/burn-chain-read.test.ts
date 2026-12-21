import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { boughtIn, burnedIn, loadBook, saveBook, type ParsedTx } from '../src/burn.ts';

const MINT = 'OreyMint1111', USDC = 'UsdcMint1111', ME = 'Wallet111', OTHER = 'Wallet222';
const tx = (instructions: unknown[], meta: Record<string, unknown> = {}, inner: unknown[] = []): ParsedTx =>
  ({ meta: { err: null, innerInstructions: inner.length ? [{ instructions: inner }] : null, ...meta }, transaction: { message: { instructions } } }) as ParsedTx;
const burn = (type: string, mint: string, authority: string, amount: string) => ({ parsed: { type, info: type === 'burnChecked' ? { mint, authority, tokenAmount: { amount } } : { mint, authority, amount } } });
const bal = (owner: string, mint: string, amount: string) => ({ owner, mint, uiTokenAmount: { amount } });

test('a burn counts the network token the wallet itself burned, in the instruction or inside another, in either form', () => {
  assert.equal(burnedIn(tx([burn('burnChecked', MINT, ME, '700')]), MINT, ME), 700n);
  assert.equal(burnedIn(tx([burn('burn', MINT, ME, '20')], {}, [burn('burnChecked', MINT, ME, '5')]), MINT, ME), 25n);
});

test('a burn of another token, by another wallet, in a failed transaction, or no transaction at all counts nothing', () => {
  assert.equal(burnedIn(tx([burn('burnChecked', USDC, ME, '700')]), MINT, ME), 0n);
  assert.equal(burnedIn(tx([burn('burnChecked', MINT, OTHER, '700')]), MINT, ME), 0n);
  assert.equal(burnedIn(tx([burn('burnChecked', MINT, ME, '700')], { err: { InstructionError: [0, 'Custom'] } }), MINT, ME), 0n);
  assert.equal(burnedIn(tx([{ parsed: { type: 'transfer', info: { mint: MINT, authority: ME, amount: '700' } } }]), MINT, ME), 0n);
  assert.equal(burnedIn(null as unknown as ParsedTx, MINT, ME), 0n);
});

test('a buy is what left the wallet in USDC and what arrived of the network token, read from the balances before and after', () => {
  const buy = tx([], { preTokenBalances: [bal(ME, USDC, '5000000'), bal(ME, MINT, '100'), bal(OTHER, USDC, '9')], postTokenBalances: [bal(ME, USDC, '3000000'), bal(ME, MINT, '4100'), bal(OTHER, USDC, '2000009')] });
  assert.deepEqual(boughtIn(buy, USDC, MINT, ME), { usdc: 2_000_000n, tokens: 4_000n });
});

test('a buy that brought nothing in, or failed, counts nothing either way, and a wallet\u2019s token account opened by the buy counts from zero', () => {
  const sold = tx([], { preTokenBalances: [bal(ME, USDC, '1'), bal(ME, MINT, '900')], postTokenBalances: [bal(ME, USDC, '50'), bal(ME, MINT, '100')] });
  assert.deepEqual(boughtIn(sold, USDC, MINT, ME), { usdc: 0n, tokens: 0n });
  const failed = tx([], { err: 'x', preTokenBalances: [bal(ME, USDC, '5')], postTokenBalances: [bal(ME, USDC, '0')] });
  assert.deepEqual(boughtIn(failed, USDC, MINT, ME), { usdc: 0n, tokens: 0n });
  const opened = tx([], { preTokenBalances: [bal(ME, USDC, '10')], postTokenBalances: [bal(ME, USDC, '4'), bal(ME, MINT, '33')] });
  assert.deepEqual(boughtIn(opened, USDC, MINT, ME), { usdc: 6n, tokens: 33n });
});

const dir = mkdtempSync(join(tmpdir(), 'orrery-burn-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('the burn book keeps what was spent and burned as whole numbers past what JSON numbers hold, and its receipts', () => {
  const at = join(dir, 'burn.json');
  assert.deepEqual(loadBook(at), { spent: 0n, burned: 0n, receipts: [] });
  const receipts = [{ at: 1_797_000_000_000, usdc: '2000000', burned: '4000', swapTx: 'sig-a', burnTx: 'sig-b' }];
  saveBook(at, { spent: 9_007_199_254_740_993n, burned: 18_000_000_000_000_000_001n, receipts });
  assert.deepEqual(loadBook(at), { spent: 9_007_199_254_740_993n, burned: 18_000_000_000_000_000_001n, receipts });
});

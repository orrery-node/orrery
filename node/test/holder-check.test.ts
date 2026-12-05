import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { holderCheckAnswer, holderCheckMessage, readHolderCheck, HOLDER_CHECK_MIN_BP } from '../src/router/holdercheck.ts';

const wallet = Keypair.generate();
const sign = signerOf(wallet);
const proof = (app: string, at: number, by = sign) => ({ wallet: wallet.publicKey.toBase58(), app, at, signature: Buffer.from(by(holderCheckMessage(app, at))).toString('base64url') });

test('a holder check reads the wallet’s signature over the app’s name and a recent time', () => {
  const now = Date.now();
  assert.equal(new TextDecoder().decode(holderCheckMessage('notes-app', 1_765_000_000_000)), 'orrery-holder-check|notes-app|1765000000000');
  const ok = readHolderCheck(proof('notes-app', now - 60_000), now);
  assert.ok('check' in ok, 'signed a minute ago: taken');
  assert.equal(ok.check.minShareBp, HOLDER_CHECK_MIN_BP, '0.01% of the supply unless the app asks for more');
  const other = readHolderCheck({ ...proof('chat-app', now), app: 'notes-app' }, now);
  assert.ok('status' in other && other.status === 401 && other.code === 'bad_proof', 'a proof made for another app does not open this one');
  const old = readHolderCheck(proof('notes-app', now - 180_000), now);
  assert.ok('status' in old && old.status === 401 && /more than two minutes/.test(old.message), 'three minutes old: sign a new one');
  const stranger = signerOf(Keypair.generate());
  const forged = readHolderCheck(proof('notes-app', now, stranger), now);
  assert.ok('status' in forged && forged.status === 401, 'signed by another key');
  for (const [b, why] of [[{ ...proof('notes-app', now), wallet: 'not-a-wallet' }, /wallet/], [{ ...proof('notes-app', now), app: 'notes app' }, /app is/], [{ ...proof('notes-app', now), at: 'now' }, /at is/], [{ ...proof('notes-app', now), signature: 'abc' }, /signature is/], [{ ...proof('notes-app', now), minShareBp: 0 }, /minShareBp/]] as const) {
    const r = readHolderCheck(b as Record<string, unknown>, now);
    assert.ok('status' in r && r.status === 400 && why.test(r.message), JSON.stringify(b).slice(0, 60));
  }
});

test('the answer: whether the wallet holds the share asked for, from chain', () => {
  const now = Date.now();
  const r = readHolderCheck({ ...proof('notes-app', now) }, now);
  assert.ok('check' in r);
  const supply = 1_000_000_000n;
  assert.deepEqual(holderCheckAnswer(r.check, { mint: 'm', balance: 20_000_000n, supply }), { wallet: wallet.publicKey.toBase58(), app: 'notes-app', holder: true, share: '2.00%', needs: '0.01%' });
  assert.equal(holderCheckAnswer(r.check, { mint: 'm', balance: 99_999n, supply }).holder, false, 'just under 0.01%');
  assert.equal(holderCheckAnswer(r.check, { mint: 'm', balance: 100_000n, supply }).holder, true, 'exactly 0.01%');
  assert.equal(holderCheckAnswer(r.check, null).holder, false, 'no network token set');
  assert.equal(holderCheckAnswer({ ...r.check, minShareBp: 300 }, { mint: 'm', balance: 20_000_000n, supply }).holder, false, 'the app asks for 3%');
  assert.equal(holderCheckAnswer({ ...r.check, minShareBp: 300 }, { mint: 'm', balance: 20_000_000n, supply }).needs, '3%');
});

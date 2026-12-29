// The files a program writes down money in (src/book.ts), and the moment a transaction counts as lost (src/chain/send.ts).
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Keypair, SystemProgram, Transaction, type Connection } from '@solana/web3.js';
import { Sheet, Tally } from '../src/book.ts';
import { sendNoted, SURELY } from '../src/chain/send.ts';

const room = () => mkdtempSync(join(tmpdir(), 'orrery-book-'));

describe('a file that says what was sent', () => {
  it('is written only by whoever read what it says now', () => {
    const at = join(room(), 'book.json'), one = new Sheet(at), two = new Sheet(at);
    assert.deepEqual([one.read(), two.read()], [null, null]);
    one.write('first');
    assert.throws(() => two.write('second'), /^Error: another copy of this program wrote in .*book\.json, so this one sends nothing for now$/);
    assert.equal(readFileSync(at, 'utf8'), 'first');
    assert.equal(two.read(), 'first');
    two.write('second');
    assert.throws(() => one.write('third'), /another copy/);
    assert.equal(one.read(), 'second');
    assert.equal(statSync(at).mode & 0o777, 0o600);
  });

  it('can be started anew when its owner removed it, by whoever saw that', () => {
    const at = join(room(), 'book.json'), one = new Sheet(at);
    one.write('first');
    rmSync(at);
    assert.throws(() => one.write('second'), /another copy/);
    assert.equal(one.read(), null);
    one.write('second');
    assert.equal(readFileSync(at, 'utf8'), 'second');
  });
});

describe('a sum that only grows', () => {
  it('adds up over restarts and over two copies, and keeps the moment it began', () => {
    const at = join(room(), 'paid.json'), one = new Tally(at, 'paid', 1_000);
    assert.deepEqual([one.sum, existsSync(at)], [0n, false]);
    one.add(5n);
    const two = new Tally(at, 'paid', 9_000);
    two.add(7n);
    one.add(1n);
    assert.deepEqual([one.sum, two.sum, two.since], [13n, 12n, 1_000]);
    two.read();
    assert.equal(two.sum, 13n);
    assert.deepEqual(JSON.parse(readFileSync(at, 'utf8')), { paid: '13', since: 1_000 });
  });

  it('counts what could not be written down, and writes it with the next amount', () => {
    const dir = room(), t = new Tally(join(dir, 'paid.json'), 'paid', 0);
    rmSync(dir, { recursive: true });
    writeFileSync(dir, 'in the way');
    assert.throws(() => t.add(5n));
    assert.equal(t.sum, 5n);
    rmSync(dir);
    mkdirSync(dir);
    t.add(2n);
    assert.deepEqual([t.sum, new Tally(join(dir, 'paid.json'), 'paid', 0).sum], [7n, 7n]);
  });
});

describe('a transaction that is written down before it is sent', () => {
  it('counts as lost a minute after the last block it can land in, and never leaves when it could not be written down', async () => {
    const me = Keypair.generate(), did: string[] = [], conn = {
      getLatestBlockhash: async () => ({ blockhash: '4uQeVj5tqViQh7yWWGStvkEG1Zmhx6uasJtWCJziofM', lastValidBlockHeight: 1_000 }),
      sendRawTransaction: async () => { did.push('sent'); return 'x'; },
      getSignatureStatuses: async () => ({ value: [{ confirmationStatus: 'confirmed', err: null }] }),
    } as unknown as Connection, tx = () => new Transaction().add(SystemProgram.transfer({ fromPubkey: me.publicKey, toPubkey: me.publicKey, lamports: 1 }));
    assert.equal(SURELY, 150);
    let named = '';
    const tx1 = await sendNoted(conn, tx(), me, (signature, until) => { named = signature; did.push(`noted until ${until}`); });
    assert.deepEqual([tx1, did], [named, ['noted until 1150', 'sent']]);
    await assert.rejects(sendNoted(conn, tx(), me, () => { throw new Error('the disk is full'); }), /the disk is full/);
    assert.equal(did.length, 2, 'the second one was never sent');
  });
});

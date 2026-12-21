import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { loadOrCreateKeypair, writePrivate } from '../src/keys.ts';

const dir = mkdtempSync(join(tmpdir(), 'orrery-keys-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const mode = (p: string) => statSync(p).mode & 0o777;

test('a private file is written readable by its owner alone, in a folder only its owner can open, made as needed', () => {
  const at = join(dir, 'a', 'b', 'node.key');
  writePrivate(at, 'secret');
  assert.equal(readFileSync(at, 'utf8'), 'secret');
  assert.equal(mode(at), 0o600);
  assert.equal(mode(join(dir, 'a', 'b')), 0o700);
});

test('a node key is made once, kept private, and the same key comes back on every later start', () => {
  const at = join(dir, 'keys', 'node.json');
  const made = loadOrCreateKeypair(at);
  assert.equal(mode(at), 0o600);
  const list = JSON.parse(readFileSync(at, 'utf8')) as number[];
  assert.equal(list.length, 64);
  assert.deepEqual(Uint8Array.from(list), made.secretKey);
  assert.ok(loadOrCreateKeypair(at).publicKey.equals(made.publicKey));
});

test('a key file that is there but broken is refused, and never replaced with a new key', () => {
  const at = join(dir, 'broken.json');
  writeFileSync(at, '[1,2,3]');
  assert.throws(() => loadOrCreateKeypair(at), /is not a Solana keypair file/);
  assert.equal(readFileSync(at, 'utf8'), '[1,2,3]');
});

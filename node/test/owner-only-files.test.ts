import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import { keepPrivate, loadOrCreateKeypair, narrowedLine, writePrivate } from '../src/keys.ts';

const modeOf = (p: string) => statSync(p).mode & 0o777;
const dir = () => mkdtempSync(join(tmpdir(), 'orrery-owner-'));
const posix = process.platform !== 'win32';

test('a rewrite of a file others could read leaves one only its owner can read, whole, with nothing beside it', { skip: !posix }, () => {
  const d = dir();
  const path = join(d, 'ledger.json');
  writeFileSync(path, '{"old":true}');
  chmodSync(path, 0o644);
  writePrivate(path, '{"owed":"1250000"}');
  assert.equal(modeOf(path), 0o600);
  assert.equal(readFileSync(path, 'utf8'), '{"owed":"1250000"}');
  assert.deepEqual(readdirSync(d), ['ledger.json'], 'no half-written copy left beside it');
});

test('a write that cannot take the old file’s place leaves the old file as it was and nothing beside it', { skip: !posix }, () => {
  const d = dir();
  const path = join(d, 'channels.json');
  mkdirSync(path);
  writeFileSync(join(path, 'inside'), 'kept');
  assert.throws(() => writePrivate(path, '{"channels":[]}'));
  assert.equal(readFileSync(join(path, 'inside'), 'utf8'), 'kept');
  assert.deepEqual(readdirSync(d), ['channels.json']);
});

test('a key file other accounts can read or write is narrowed to its owner and said once; one already private is left alone', { skip: !posix }, () => {
  const d = dir();
  const loose = join(d, 'wire.key');
  writeFileSync(loose, 'ab'.repeat(32));
  for (const m of [0o644, 0o640, 0o606, 0o660]) {
    chmodSync(loose, m);
    assert.equal(keepPrivate(loose), narrowedLine(loose, m));
    assert.equal(modeOf(loose), 0o600, `from ${m.toString(8)}`);
  }
  assert.equal(keepPrivate(loose), null, 'already its owner’s only');
  chmodSync(loose, 0o400);
  assert.equal(keepPrivate(loose), null, 'owner-only, read-only: left as it is');
  assert.equal(modeOf(loose), 0o400);
  assert.equal(keepPrivate(join(d, 'missing.key')), null);
  assert.equal(narrowedLine('/srv/node/wire.key', 0o644), '/srv/node/wire.key could be read by other accounts on this computer (mode 644); it is now readable by its owner only');
});

test('a key loaded that others could read is the same key, narrowed, and said once: the next load says nothing', { skip: !posix }, () => {
  const d = dir();
  const path = join(d, 'session.json');
  const kp = Keypair.generate();
  writeFileSync(path, JSON.stringify(Array.from(kp.secretKey)));
  chmodSync(path, 0o644);
  const said: string[] = [];
  assert.ok(loadOrCreateKeypair(path, (l) => said.push(l)).publicKey.equals(kp.publicKey));
  assert.deepEqual(said, [narrowedLine(path, 0o644)]);
  assert.equal(modeOf(path), 0o600);
  assert.ok(loadOrCreateKeypair(path, (l) => said.push(l)).publicKey.equals(kp.publicKey));
  assert.equal(said.length, 1);
});

test('a node narrows its wire, enclave and node keys as it loads them and says so when it starts', () => {
  const src = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
  assert.match(src, /const wirePath = `\$\{this\.dir\}\/wire\.key`;\n\s+this\.narrow\(wirePath\);/);
  assert.match(src, /const keyPath = `\$\{this\.dir\}\/enclave\.key`;\n\s+this\.narrow\(keyPath\);/);
  assert.match(src, /loadOrCreateKeypair\(expand\(cfg\.nodeKey \?\? `\$\{this\.dir\}\/node\.json`\), \(l\) => this\.keysNarrowed\.push\(l\)\)/);
  assert.match(src, /await listenOn\(this\.server[^\n]*\n\s+for \(const l of this\.keysNarrowed\) this\.log\(l\);/);
});

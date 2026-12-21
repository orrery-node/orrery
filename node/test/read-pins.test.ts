import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import { readPins } from '../src/router/registry.ts';

test('a router’s pin file gives the node keys it keeps to, and a missing or unreadable one gives none rather than stopping it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-pins-'));
  const at = (name: string, body: string) => (writeFileSync(join(dir, name), body), join(dir, name));
  const [K1, K2] = [Keypair.generate().publicKey.toBase58(), Keypair.generate().publicKey.toBase58()];
  assert.deepEqual([...readPins(at('pins.json', JSON.stringify({ inside: [K1, K2, K1] })))].sort(), [K1, K2].sort());
  assert.equal(readPins().size, 0, 'no pin file named');
  assert.equal(readPins(join(dir, 'missing.json')).size, 0);
  assert.equal(readPins(at('half.json', `{"inside":["${K1}"`)).size, 0, 'a file cut off mid-write');
  assert.equal(readPins(at('empty.json', '{}')).size, 0);
  assert.equal(readPins(at('null.json', 'null')).size, 0);
});

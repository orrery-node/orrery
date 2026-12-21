import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import { keyFileLine, readSealKey } from '../src/provider/key-file.ts';
import { newEnclaveKey } from '../src/seal.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';

const cfg = (dir: string, over: Partial<ProviderConfig> = {}): ProviderConfig => ({
  name: 'Cut Key', listen: 0, publicUrl: 'https://node.example.com', rpcUrl: 'http://127.0.0.1:1', settleMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  authority: Keypair.generate().publicKey.toBase58(), dataDir: dir, upstream: { baseUrl: 'http://127.0.0.1:1/v1' }, models: [], ...over,
} as ProviderConfig);
const dirWith = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-key-file-'));
  for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
  return dir;
};

describe('a node’s enclave and wire key files', () => {
  it('read a whole key, with or without a newline or capitals', () => {
    const k = newEnclaveKey();
    const hex = k.secret.toString('hex');
    for (const body of [hex, `${hex}\n`, hex.toUpperCase()]) {
      const dir = dirWith({ 'enclave.key': body });
      assert.ok(readSealKey(join(dir, 'enclave.key'), 'enclave').publicKey.equals(k.publicKey));
    }
  });

  it('stop on a file that does not hold one whole, with the file, what the key opens and the way on, and leave the file as it was', () => {
    const hex = newEnclaveKey().secret.toString('hex');
    for (const [body, chars] of [[hex.slice(0, 31), 31], ['', 0], ['zz'.repeat(32), 64], [`${hex}ab`, 66], [`{"key":"${hex}"}`, 74]] as const) {
      const dir = dirWith({ 'enclave.key': body, 'wire.key': body });
      for (const which of ['enclave', 'wire'] as const) {
        const path = join(dir, `${which}.key`);
        assert.throws(() => readSealKey(path, which), (e: Error) => e.message === keyFileLine(path, which, chars));
        assert.equal(readFileSync(path, 'utf8'), body);
      }
    }
  });

  it('say for enclave.key that a new key needs a new claim, and for wire.key that the node makes one when it is moved aside', () => {
    assert.equal(keyFileLine('/d/enclave.key', 'enclave', 31), '/d/enclave.key does not hold a whole key (64 hex characters; it has 31): it is the key prompts sealed to this node’s enclave are opened with, and the one your claim on chain names. Put back the copy you keep of it, or move this file aside and run orrery provider attest again: a new key needs a new claim. The node makes no new key over it.');
    assert.equal(keyFileLine('/d/wire.key', 'wire', 0), '/d/wire.key does not hold a whole key (64 hex characters; it has 0): it is the key requests sealed to this node outside an enclave are opened with, signed by the node key. Put back the copy you keep of it, or move this file aside and start the node again: it makes a new one, and routers read it signed on their next look. The node makes no new key over it.');
  });
});

describe('a node started on a cut key file', () => {
  it('in an enclave, stops with the enclave.key sentence and makes no new key', () => {
    const cut = newEnclaveKey().secret.toString('hex').slice(0, 40);
    const dir = dirWith({ 'enclave.key': cut });
    assert.throws(() => new ProviderNode(cfg(dir, { tee: { mode: 'dev', kind: 3 } } as Partial<ProviderConfig>)), (e: Error) => e.message === keyFileLine(join(dir, 'enclave.key'), 'enclave', 40));
    assert.equal(readFileSync(join(dir, 'enclave.key'), 'utf8'), cut);
    assert.deepEqual(readdirSync(dir).filter((f) => f.includes('enclave')), ['enclave.key']);
  });

  it('outside one, stops with the wire.key sentence', () => {
    const dir = dirWith({ 'wire.key': '' });
    assert.throws(() => new ProviderNode(cfg(dir)), (e: Error) => e.message === keyFileLine(join(dir, 'wire.key'), 'wire', 0));
    assert.equal(readFileSync(join(dir, 'wire.key'), 'utf8'), '');
  });

  it('with whole keys, starts on those same keys, and makes them when there are none', () => {
    const wire = newEnclaveKey(), enclave = newEnclaveKey();
    const dir = dirWith({ 'wire.key': `${wire.secret.toString('hex')}\n`, 'enclave.key': enclave.secret.toString('hex') });
    const node = new ProviderNode(cfg(dir, { tee: { mode: 'dev', kind: 3 } } as Partial<ProviderConfig>)) as unknown as { wire: { publicKey: Buffer }; enclave: { publicKey: Buffer } };
    assert.ok(node.wire.publicKey.equals(wire.publicKey));
    assert.ok(node.enclave.publicKey.equals(enclave.publicKey));
    const fresh = mkdtempSync(join(tmpdir(), 'orrery-key-file-'));
    new ProviderNode(cfg(fresh, { tee: { mode: 'dev', kind: 3 } } as Partial<ProviderConfig>));
    assert.ok(existsSync(join(fresh, 'wire.key')) && existsSync(join(fresh, 'enclave.key')));
  });
});

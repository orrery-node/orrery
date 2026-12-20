import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ENCLAVE_KEY_HEADER, holdsOneOf, keyPinRefusedLine, parseKeyPin } from '../src/router/key-pin.ts';

// A request holds itself to an enclave key with x-orrery-enclave-key: the key a sealed answer carries, sent back, keeps the
// next prompt sealed to the one enclave that opened the last, and nothing goes anywhere else.
describe('x-orrery-enclave-key', () => {
  const key = Buffer.from('7f'.repeat(32), 'hex');

  it('reads a comma list of enclave keys in hex, and none when the header is absent', () => {
    assert.equal(parseKeyPin(undefined), null);
    assert.deepEqual(parseKeyPin('7F'.repeat(32)), ['7f'.repeat(32)]);
    assert.deepEqual(parseKeyPin(` ${'ab'.repeat(8)} , ${'cd'.repeat(32)}`), ['ab'.repeat(8), 'cd'.repeat(32)]);
  });

  it('refuses anything that is not an enclave key in hex, before anything is sent', () => {
    for (const bad of ['', 'e07faf8f', 'zz'.repeat(16), '0'.repeat(64), 'ab'.repeat(33), ',']) {
      assert.throws(() => parseKeyPin(bad), (e: Error) => e.message === `${ENCLAVE_KEY_HEADER} is a comma list of enclave keys in hex, 16 to 64 characters each (a sealed answer carries its enclave's in full under the same header), and nothing was sent`, bad);
    }
  });

  it('matches the enclave whose claim names the key, in full or by its first characters, and no other', () => {
    assert.equal(holdsOneOf(key, ['7f'.repeat(32)]), true);
    assert.equal(holdsOneOf(key, ['7f'.repeat(8)]), true);
    assert.equal(holdsOneOf(key, ['ab'.repeat(32), '7f'.repeat(10)]), true);
    assert.equal(holdsOneOf(key, ['7e'.repeat(32)]), false);
  });

  it('says what it was held to when no verified enclave serving the model holds it', () => {
    assert.equal(keyPinRefusedLine('qwen3-32b', ['ab'.repeat(32)]), `no provider with a verified enclave that holds key ${'ab'.repeat(32)} serves qwen3-32b, so nothing was sent`);
    assert.equal(keyPinRefusedLine('qwen3-32b', ['ab'.repeat(8), 'cd'.repeat(8)]), `no provider with a verified enclave that holds one of the keys ${'ab'.repeat(8)}, ${'cd'.repeat(8)} serves qwen3-32b, so nothing was sent`);
  });

  it('is read by the router, sends the request sealed, keeps only enclaves holding the key, and rides on every sealed answer', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /keyPin = parseKeyPin\(req\.headers\['x-orrery-enclave-key'\]\);/);
    assert.match(server, /imagePin === null && keyPin === null && \(agentRoute \?\? asked\.route\) !== 'privacy'/);
    assert.match(server, /imagePin !== null \|\| keyPin !== null \? 'privacy'/);
    assert.match(server, /offers = offers\.filter\(\(o\) => holdsOneOf\(o\.entry\.account\.teeKey, keyPin!\)\);\s*if \(!offers\.some\(\(o\) => o\.entry\.tee\?\.verified\)\) throw this\.refusedPrivate\(model, new Unserved\(keyPinRefusedLine\(model, keyPin\), 503, 'no_provider', \{ \[ENCLAVE_KEY_HEADER\]: keyPin\.join\(','\) \}\)\);/);
    assert.match(server, /key: Buffer\.from\(cand\.entry\.account\.teeKey\)\.toString\('hex'\)/);
    assert.match(server, /'x-orrery-enclave-key': enclave\.key/);
  });
});

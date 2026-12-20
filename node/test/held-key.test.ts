import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { heldKeySentence } from '../src/provider/enclave-key.ts';
import { keyPinShown } from '../src/router/enclaves.ts';
import { parseKeyPin } from '../src/router/key-pin.ts';

const KEY = '33aba6f4133c2a90' + '8a'.repeat(24);
const OLD = '1f00c0de5a1e7e11' + '07'.repeat(24);
const claim = (chainKey: string | null | undefined, until: number | null = Date.UTC(2026, 11, 27, 14)) =>
  ({ until, stale: chainKey && chainKey !== KEY ? 'key' : null, renew: true, readAt: Date.UTC(2026, 11, 20, 15), ...(chainKey === undefined ? {} : { chainKey }) }) as const;

describe('provider status says the key a node in an enclave holds', () => {
  it('gives its first 16 characters, the ones orrery enclaves shows routers and x-orrery-enclave-key takes, when its claim names it', () => {
    const line = heldKeySentence(KEY, claim(KEY));
    assert.equal(line, '33aba6f4133c2a90, the one its claim on chain names: what orrery enclaves shows routers for this node, and what x-orrery-enclave-key holds a request to');
    const shown = line!.slice(0, 16);
    assert.equal(shown, keyPinShown(KEY));
    assert.deepEqual(parseKeyPin(shown), [shown]);
  });

  it('names the key its claim still names when that is another, which routers show and a request held to it is refused here', () => {
    assert.equal(heldKeySentence(KEY, claim(OLD)), '33aba6f4133c2a90, but its claim on chain names 1f00c0de5a1e7e11: routers show that one, and a request held to it is refused here until a claim for this key is posted');
  });

  it('says no claim names it yet, before the first read, and without what the claim names, never more than it knows', () => {
    assert.match(heldKeySentence(KEY, claim(null, null))!, /^33aba6f4133c2a90, the key this node opens sealed prompts with; no claim on chain names it yet/);
    assert.match(heldKeySentence(KEY, null)!, /once it has started$/);
    assert.equal(heldKeySentence(KEY, claim(undefined)), '33aba6f4133c2a90, the key this node opens sealed prompts with');
  });

  it('has no line for a node without an enclave key, or with one that is not 32 bytes in hex', () => {
    for (const k of [undefined, null, '', KEY.slice(0, 62), 'zz'.repeat(32)]) assert.equal(heldKeySentence(k, claim(KEY)), null, String(k));
  });

  it('reads the claim from the hourly read the node already makes, and adds no read of its own', () => {
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.ok(node.includes("chainKey: listing && listing.teeKind !== 0 ? Buffer.from(listing.teeKey).toString('hex') : null"));
    assert.ok(node.includes("heldKey: this.enclave.publicKey.toString('hex')"));
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { heldKeySentence } from '../src/provider/enclave-key.ts';

// The node console says what orrery provider status says on its holds key line: the first 16 characters of the key the
// node opens sealed prompts with, and whether its claim on chain names that key, with the same code inlined into the page.
const KEY = 'a02a0fb103949a1c1f555d2f0e39b610a624e5e66fc3e578b3fc42fb6ae1545e';
const OTHER = '5f0c1d2e3a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5';
const NOW = Date.UTC(2026, 11, 20, 18, 30);
const claims = [
  undefined,
  null,
  { until: null, renew: true },
  { until: NOW + 6 * 86_400_000, renew: true },
  { until: NOW + 6 * 86_400_000, renew: true, chainKey: KEY },
  { until: NOW + 6 * 86_400_000, renew: true, chainKey: OTHER },
];

describe('the node console on the key the node holds', () => {
  it('runs on its own, as the page inlines it, and says what provider status says for every claim state', () => {
    const inlined = (k: unknown, c: unknown) => runInNewContext(`(${heldKeySentence.toString()})(k, c)`, { k, c });
    for (const c of claims) assert.equal(inlined(KEY, c), heldKeySentence(KEY, c as never));
    assert.equal(inlined(KEY, claims[4]), `${KEY.slice(0, 16)}, the one its claim on chain names: what orrery enclaves shows routers for this node, and what x-orrery-enclave-key holds a request to`);
    assert.match(String(inlined(KEY, claims[5])), new RegExp(`^${KEY.slice(0, 16)}, but its claim on chain names ${OTHER.slice(0, 16)}`));
  });

  it('says nothing on a node that holds no enclave key', () => {
    const inlined = (k: unknown, c: unknown) => runInNewContext(`(${heldKeySentence.toString()})(k, c)`, { k, c });
    for (const k of [undefined, null, '', KEY.slice(0, 16), KEY.toUpperCase()]) assert.equal(inlined(k, claims[4]), null);
  });

  it('is on the page under the enclave claim line, from the status the page reads', () => {
    const src = readFileSync(new URL('../src/provider/console.ts', import.meta.url), 'utf8');
    assert.ok(src.includes('<p class="lede" id="claim" hidden></p><p class="lede" id="heldkey" hidden></p><p class="lede" id="sealedpath" hidden></p>'));
    assert.ok(src.includes('const claimStateSentence=${claimStateSentence.toString()};\nconst heldKeySentence=${heldKeySentence.toString()};'));
    assert.ok(src.includes("const hk=heldKeySentence(s.heldKey,s.claim),hke=document.getElementById('heldkey');hke.textContent=hk?'Holds key: '+hk+'.':'';hke.hidden=!hk;"));
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /heldKey: this\.enclave\.publicKey\.toString\('hex'\)/);
  });
});

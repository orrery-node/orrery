import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { allowListLines, parseEnclaveImages } from '../src/router/allow-list.ts';

const A = 'ab'.repeat(48);
const B = 'cd'.repeat(48);

describe('orrery router --enclave-images', () => {
  it('reads an 0x prefix, capitals and spaces as the same image, and lists each once', () => {
    assert.deepEqual(parseEnclaveImages(` 0x${A.toUpperCase()} , ${A},${B},`), [A, B]);
    assert.deepEqual(parseEnclaveImages(''), []);
  });

  it('stops on an entry that is not an image, and says what one looks like', () => {
    assert.throws(() => parseEnclaveImages(`${A},6363b804`), /"6363b804" is not an enclave image\. Each is 96 hex characters/);
    assert.throws(() => parseEnclaveImages('0'.repeat(96)), /is not an enclave image/);
    assert.throws(() => parseEnclaveImages(`${A}zz`), /is not an enclave image/);
  });

  it('names the nodes that claim the images on the list, and the images no node claims', () => {
    const lines = allowListLines([A, B], [{ name: 'Vault Nine', image: A }, { name: 'Larkspur', image: A }, { name: 'Plain Rack', image: null }]);
    assert.equal(lines[0], 'enclave images: 1 of 2 on your list claimed on chain, by 2 nodes (Larkspur, Vault Nine); :private requests are sealed only to those');
    assert.equal(lines[1], '  cdcdcdcd\u2026cdcd: no node on chain claims it. A typo, or an image no node boots any more');
    assert.equal(lines.length, 2);
  });

  it('says every :private request is refused when no node claims an image on the list, and nothing without a list', () => {
    const lines = allowListLines([B], [{ name: 'Vault Nine', image: A }]);
    assert.equal(lines[0], 'enclave images: no node on chain claims an image on your list, so every :private request is refused until one does');
    assert.equal(allowListLines([], [{ name: 'Vault Nine', image: A }]).length, 0);
  });
});

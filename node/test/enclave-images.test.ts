import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enclaveImages, imagesCommand, privateClaims } from '../../web/src/lib/private-claims.ts';

// The private inference page groups the enclave claims on mainnet by the image each node says it booted.
const READ = Date.parse('2026-12-17T19:00:00Z') / 1000;
const A = Buffer.alloc(48, 0xa1), B = Buffer.alloc(48, 0xb2), C = Buffer.alloc(48, 0xc3);
const entry = (name: string, teeKind: number, image: Buffer, until: number) => ({
  address: `${name.replace(/\s/g, '')}Address111111111111111`,
  account: { teeKind, teeMeasurement: image, active: true, teeExpiresAt: BigInt(until) },
  manifest: { name, models: [{ id: 'qwen3-32b' }] },
});
const entries = [
  entry('Larkspur', 1, A, READ + 86_400),
  entry('Vault Nine', 1, A, READ + 3_600),
  entry('Quartz Bay', 1, A, READ - 60),
  entry('Edge Vault', 2, B, READ + 86_400),
  entry('Old Vault', 1, C, READ - 600),
  entry('Ironbridge Compute', 0, Buffer.alloc(48), 0),
];

describe('the enclave images on the private inference page', () => {
  it('each image with its hardware, the nodes that boot it and how many claims still hold, most live first', () => {
    const images = enclaveImages(privateClaims(entries, READ).claims);
    assert.deepEqual(images, [
      { image: A.toString('hex'), kind: 'Intel TDX', nodes: ['Larkspur', 'Quartz Bay', 'Vault Nine'], live: 2 },
      { image: B.toString('hex'), kind: 'AMD SEV-SNP', nodes: ['Edge Vault'], live: 1 },
      { image: C.toString('hex'), kind: 'Intel TDX', nodes: ['Old Vault'], live: 0 },
    ]);
  });

  it('one command holds a router to the images with a live claim, and none when no claim holds', () => {
    const images = enclaveImages(privateClaims(entries, READ).claims);
    assert.equal(imagesCommand(images), `orrery router --enclave-images ${A.toString('hex')},${B.toString('hex')}`);
    assert.equal(imagesCommand(enclaveImages(privateClaims(entries, READ + 2 * 86_400).claims)), null);
    assert.deepEqual(enclaveImages([]), []);
  });
});

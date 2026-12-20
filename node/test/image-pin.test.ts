import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ENCLAVE_IMAGE_HEADER, bootedOneOf, imagePinRefusedLine, parseImagePin } from '../src/router/image-pin.ts';

// x-orrery-enclave-image on a request holds it to enclaves that booted one of the named images: the same header a
// sealed answer carries, so a client can send back what the last answer said and stay on the same build.
const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
const image = 'e07faf8f'.padEnd(32, '0').slice(0, 28) + '96a3';

describe('x-orrery-enclave-image on a request', () => {
  it('takes a comma list of image measurements in hex and refuses anything else before sending', () => {
    assert.equal(parseImagePin(undefined), null);
    assert.deepEqual(parseImagePin(` ${image.toUpperCase()} , ${'ab'.repeat(24)}`), [image, 'ab'.repeat(24)]);
    for (const bad of ['', 'abc', 'zz'.repeat(16), '0'.repeat(32), 'ab'.repeat(49)]) assert.throws(() => parseImagePin(bad), /and nothing was sent$/, bad);
  });

  it('matches an enclave by the start of the image it booted, as a sealed answer gives it', () => {
    const booted = Buffer.from(image + 'ff'.repeat(16), 'hex');
    assert.equal(bootedOneOf(booted, [image]), true);
    assert.equal(bootedOneOf(booted, ['ab'.repeat(16)]), false);
    assert.equal(bootedOneOf(new Uint8Array(48), [image]), false);
    assert.match(server, /'x-orrery-enclave-image': enclave\.image/);
    assert.match(server, /image: Buffer\.from\(cand\.entry\.account\.teeMeasurement\)\.toString\('hex'\)\.slice\(0, 32\)/);
  });

  it('sends the request sealed, keeps only enclaves that booted a named image, and refuses with the header echoed', () => {
    assert.match(server, /imagePin = parseImagePin\(req\.headers\['x-orrery-enclave-image'\]\);/);
    assert.match(server, /maxCheckAge !== null \|\| imagePin !== null \|\| keyPin !== null \? 'privacy' : agentRoute \?\? asked\.route;/);
    assert.match(server, /maxCheckAge === null && imagePin === null && keyPin === null && \(agentRoute \?\? asked\.route\) !== 'privacy';/);
    assert.match(server, /offers = offers\.filter\(\(o\) => bootedOneOf\(o\.entry\.account\.teeMeasurement, imagePin!\)\);\s*if \(!offers\.some\(\(o\) => o\.entry\.tee\?\.verified\)\) throw this\.refusedPrivate\(model, new Unserved\(imagePinRefusedLine\(model, imagePin\), 503, 'no_provider', \{ \[ENCLAVE_IMAGE_HEADER\]: imagePin\.join\(','\) \}\)\);/);
    assert.equal(ENCLAVE_IMAGE_HEADER, 'x-orrery-enclave-image');
    assert.equal(imagePinRefusedLine('qwen3-32b', [image]), `no provider with a verified enclave that booted image ${image} serves qwen3-32b, so nothing was sent`);
    assert.match(imagePinRefusedLine('qwen3-32b', [image, 'ab'.repeat(16)]), /^no provider with a verified enclave that booted one of the images .*, so nothing was sent$/);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { imageChangeLine } from '../src/provider/image-change.ts';

// A node in an enclave hears what a claim that changes its image on chain does at routers holding it to the old one.
const old = Buffer.alloc(48, 0xc0);
const neu = Buffer.from('6363b8043668a3ad953278e10389574d326c6749fb78aa810ecd9336923db86f22fc00b8dcd404bc10d5e119d7215cbb', 'hex');
const address = 'Larkspur1111111111111111111111111111111111';

describe('a claim that changes the enclave image on chain', () => {
  it('names both images and what routers started with --trust-first-image do until their owners accept', () => {
    assert.equal(imageChangeLine({ was: { kind: 1, measurement: old }, now: neu, address }),
      `this claim changes the enclave image on chain from c0c0c0c0…c0c0 to 6363b804…5cbb: routers started with --trust-first-image that hold this node to c0c0c0c0…c0c0 send it no sealed request until their owners run orrery enclaves --accept ${address}`);
  });

  it('says nothing for the image already on chain, a first claim, or a listing that claimed no enclave', () => {
    assert.equal(imageChangeLine({ was: { kind: 1, measurement: Buffer.from(neu) }, now: neu, address }), null);
    assert.equal(imageChangeLine({ was: null, now: neu, address }), null);
    assert.equal(imageChangeLine({ was: { kind: 0, measurement: Buffer.alloc(48) }, now: neu, address }), null);
  });
});

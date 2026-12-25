// The site and a desk each have their own code for blind passes: the site's is built on the libraries it already ships
// (web/src/lib/blindpass.ts), a desk's is one file with nothing to install (src/desk/pass.js). They have to stay one
// protocol, so each signs what the other blinded here, and each takes the passes the other's signature became.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import * as desk from '../src/desk/pass.js';
import * as site from '../../web/src/lib/blindpass.ts';

const SECRET = randomBytes(32), DAY = '2026-12-25';
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

describe('a pass on the site and on a desk', () => {
  it('makes the same key of the same secret and the same day', async () => {
    const here = site.dayKey(SECRET, DAY), there = await desk.dayKey(SECRET, DAY);
    assert.equal(hex(here.publicKey), hex(there.publicKey));
    assert.equal(here.secret, there.secret);
    assert.notEqual(hex(site.dayKey(SECRET, '2026-12-26').publicKey), hex(there.publicKey));
  });

  it('blinds the same number to the same point', async () => {
    const input = randomBytes(32), by = 123_456_789n;
    assert.equal(hex(site.blind(input, by).element), hex((await desk.blind(input, by)).element));
  });

  it('is signed by the site and used at a desk', async () => {
    const key = site.dayKey(SECRET, DAY), mine = await Promise.all([1, 2, 3].map(() => desk.blind()));
    const passes = await desk.unblind(key.publicKey, mine, site.sign(key, mine.map((m) => m.element)));
    const deskKey = await desk.dayKey(SECRET, DAY);
    for (const p of passes) {
      assert.equal(site.good(key, p), true);
      assert.equal(await desk.good(deskKey, p), true);
    }
  });

  it('is signed by a desk and used on the site', async () => {
    const key = await desk.dayKey(SECRET, DAY), mine = [1, 2, 3].map(() => site.blind());
    const passes = site.unblind(key.publicKey, mine, await desk.sign(key, mine.map((m) => m.element)));
    for (const p of passes) {
      assert.equal(await desk.good(key, p), true);
      assert.equal(site.good(site.dayKey(SECRET, DAY), p), true);
    }
  });

  it('is refused by both when another key signed it', async () => {
    const key = site.dayKey(SECRET, DAY), other = site.dayKey(randomBytes(32), DAY), mine = [await desk.blind()];
    const signed = site.sign(other, mine.map((m) => m.element));
    assert.equal(site.signedByKey(key.publicKey, mine.map((m) => m.element), signed), false);
    assert.equal(await desk.signedByKey(key.publicKey, mine.map((m) => m.element), signed), false);
  });
});

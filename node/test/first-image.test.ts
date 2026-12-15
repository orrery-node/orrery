import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { acceptedLine, acceptImage, holdFirstImage, imageChangedReason, loadFirstImages, noneHeldLine, TRUST_FIRST_LINE } from '../src/router/first-image.ts';

const A = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const B = 'GfNqBZ1qEBy6qy6S2W6p9SHoNj6v5Wv4c5VS7d7u3Rk1';
const IMG1 = 'a1'.repeat(48);
const IMG2 = 'b2'.repeat(48);
const fresh = () => join(mkdtempSync(join(tmpdir(), 'orrery-first-')), 'router', 'first-images.json');

test('the first image a node shows is held, and a later one does not replace it', () => {
  const path = fresh();
  holdFirstImage(path, A, IMG1, 1_000);
  holdFirstImage(path, A, IMG2, 2_000);
  holdFirstImage(path, B, IMG2, 3_000);
  const m = loadFirstImages(path);
  assert.deepEqual(m.get(A), { image: IMG1, at: 1_000 });
  assert.deepEqual(m.get(B), { image: IMG2, at: 3_000 });
});

test('accepting forgets that node’s image alone and says what was held; a node held to nothing is said so', () => {
  const path = fresh();
  holdFirstImage(path, A, IMG1, 1_000);
  holdFirstImage(path, B, IMG2, 2_000);
  const held = acceptImage(path, A);
  assert.deepEqual(held, { image: IMG1, at: 1_000 });
  assert.equal(loadFirstImages(path).has(A), false);
  assert.deepEqual(loadFirstImages(path).get(B), { image: IMG2, at: 2_000 });
  assert.equal(acceptImage(path, A), null);
  holdFirstImage(path, A, IMG2, 4_000);
  assert.deepEqual(loadFirstImages(path).get(A), { image: IMG2, at: 4_000 });
  assert.equal(acceptedLine(A, held!), `${A}: forgot the image this router first saw there (a1a1a1a1…a1a1); at its next refresh the router holds the image the node shows then`);
  assert.equal(noneHeldLine(B), `this router holds no image for ${B}, so there is nothing to accept`);
});

test('a missing, unreadable or hand-broken file holds nothing rather than stopping the router', () => {
  const path = fresh();
  assert.equal(loadFirstImages(path).size, 0);
  holdFirstImage(path, A, IMG1, 1_000);
  writeFileSync(path, '{not json');
  assert.equal(loadFirstImages(path).size, 0);
  writeFileSync(path, JSON.stringify({ [A]: { image: 'not hex', at: 1 }, [B]: { image: IMG2, at: -1 }, x: { image: IMG1, at: 5 } }));
  assert.deepEqual([...loadFirstImages(path).keys()], ['x']);
  assert.match(readFileSync(path, 'utf8'), /"x"/);
});

test('the refusal names both images and the command that trusts the new one; the start line says what the flag does', () => {
  assert.equal(imageChangedReason(IMG1, IMG2, A), `image changed since this router first saw it (a1a1a1a1…a1a1, now b2b2b2b2…b2b2); orrery enclaves --accept ${A} trusts the new one`);
  assert.match(TRUST_FIRST_LINE, /held to the image it first showed this router/);
  assert.match(TRUST_FIRST_LINE, /orrery enclaves --accept <address>/);
});

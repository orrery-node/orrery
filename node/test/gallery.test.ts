import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fingerprint, goingBy, HUNG, isMark, squares, Wall } from '../../web/src/lib/gallery.ts';
import type { LiveEvent } from '../../web/src/lib/live.ts';

// The gallery on /draw: what a site hangs on its wall that can't see the pictures.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const sealed = (bytes: number) => randomBytes(bytes).toString('base64'), sha = (s: string) => createHash('sha256').update(s).digest('hex');

describe('the gallery on /draw', () => {
  it('hangs the fingerprint of the sealed picture, which the browser that opened it finds as well', async () => {
    const pic = sealed(90_000), heard: LiveEvent[] = [], by = goingBy((e) => heard.push(e));
    const came: LiveEvent[] = [{ t: 'reading' } as LiveEvent, { t: 'box', d: sealed(60) }, { t: 'box', d: pic }, { t: 'box', d: sealed(30) }];
    for (const e of came) by.say(e);
    assert.deepEqual(heard, came, 'everything goes on as it came, in its order');
    assert.equal(await by.mark(), sha(pic));
    assert.equal(await fingerprint(pic), sha(pic));
    assert.match(src('lib/draw.ts'), /if \(!it\.got && \(it\.got = pictureIn\(await seal\.open\(e\.d\)\)\)\) it\.line = e\.d;/, 'the browser takes it of the line the picture was in');
    assert.match(src('lib/draw.ts'), /mark: await fingerprint\(it\.line\)/);
  });

  it('hangs nothing for a picture that did not come', async () => {
    assert.equal(await goingBy(() => undefined).mark(), null);
    const by = goingBy(() => undefined);
    by.say({ t: 'box', d: sealed(200) });
    assert.equal(await by.mark(), null, 'a short sealed line is an answer in words');
    assert.match(src('app/api/try/route.ts'), /if \(by && how === 'answered'\) \{ const mark = await by\.mark\(\); if \(mark\) wall\.hang\(mark\); \}/);
  });

  it('keeps the last of them and nothing else, the newest first', () => {
    const wall = new Wall(), marks = Array.from({ length: HUNG + 4 }, (_, i) => sha(String(i)));
    for (const m of marks) wall.hang(m);
    assert.deepEqual(wall.hung, marks.slice(4).reverse());
    wall.hang(marks[10]);
    assert.equal(wall.hung.length, HUNG);
    assert.equal(wall.hung[0], marks[10]);
    assert.match(src('app/api/try/route.ts'), /searchParams\.has\('hung'\)\) return json\(200, \{ hung: wall\.hung \}\)/, 'no time, no address and no name goes with one');
  });

  it('draws a square for every bit that is set, and draws nothing that is not a fingerprint', () => {
    const bits = (mark: string) => { // read back from the path
      const on = Array.from({ length: 16 }, () => Array(16).fill(0));
      for (const [, x, y, w] of squares(mark).matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) for (let i = 0; i < +w; i++) on[+y][+x + i] += 1;
      return on.flat().join('');
    };
    for (const m of [sha('a'), sha('b'), 'f'.repeat(64), '0'.repeat(64), `8001${'0'.repeat(60)}`]) assert.equal(bits(m), [...m].map((c) => parseInt(c, 16).toString(2).padStart(4, '0')).join(''), m);
    assert.deepEqual([sha('a'), sha('a').toUpperCase(), 'f'.repeat(63), `${'f'.repeat(64)}"/>`, 7, null].map(isMark), [true, false, false, false, false, false]);
    assert.match(src('components/Gallery.tsx'), /\(s\.hung \?\? \[\]\)\.filter\(isMark\)/);
  });
});

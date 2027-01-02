import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { BEADS, beadsFor, eachBead, FALL, FILE, FPS, pile } from '../../web/src/lib/globe.ts';

const web = (f: string) => new URL(`../../web/${f}`, import.meta.url);

describe('the globe on /key', () => {
  it('holds a bead for every answer of the smallest key and for a fiftieth of the bigger ones', () => {
    assert.deepEqual([50, 250, 1_000].map(eachBead), [1, 5, 20]);
    for (const n of [50, 250, 1_000]) assert.deepEqual([beadsFor(n, n), beadsFor(0, n)], [BEADS, 0], `${n}`);
    assert.deepEqual([37, 1].map((left) => beadsFor(left, 50)), [37, 1]);
  });

  it('keeps a bead while any of its answers is left, so that a key with answers never looks empty', () => {
    assert.deepEqual([1_000, 981, 980, 812, 20, 1].map((left) => beadsFor(left, 1_000)), [50, 50, 49, 41, 1, 1]);
    for (let left = 1; left <= 250; left++) assert.ok(beadsFor(left, 250) >= 1 && beadsFor(left, 250) >= beadsFor(left - 1, 250));
  });

  it('is never fuller than full and never less than empty, whatever the browser has written down', () => {
    assert.deepEqual([beadsFor(70, 50), beadsFor(-3, 50), beadsFor(7, 15), beadsFor(15, 15)], [50, 0, 7, 15]);
  });

  it('looks in the middle of a frame, and lets the beads fall after the last pile', () => {
    for (let n = 0; n <= BEADS; n++) assert.equal(Math.floor(pile(n) * FPS), n);
    assert.ok(FALL * FPS > BEADS + 1 && FALL * FPS < BEADS + 2);
  });

  it('sends everybody the same one file, so that no request says how much of a key is left', () => {
    assert.deepEqual(readdirSync(web('public/globe')).sort(), ['beads.mp4', 'open.webp']);
    const here = readFileSync(web('src/components/Globe.tsx'), 'utf8');
    assert.deepEqual(here.match(/fetch\([^)]*\)/g), ['fetch(FILE)']);
    assert.ok(!/\bsrc=|FILE\}|\?\$\{/.test(here), 'and the film is not given an address the browser would read in pieces');
    assert.match(here, /r\.blob\(\)/);
    assert.match(readFileSync(web('src/components/Globe.tsx'), 'utf8'), /poster="\/globe\/open\.webp"/);
    assert.equal(FILE, '/globe/beads.mp4');
    const film = readFileSync(web(`public${FILE}`));
    assert.ok(film.includes('moov') && film.length < 600_000, `${film.length} bytes`);
  });

  it('hears of a key that was bought or put away in this tab and in another one', () => {
    const shop = readFileSync(web('src/components/KeyShop.tsx'), 'utf8'), here = readFileSync(web('src/components/Globe.tsx'), 'utf8');
    assert.equal(shop.match(/emit\('orrery:key', null\)/g)?.length, 2);
    assert.match(here, /on\('orrery:key', look\)/);
    for (const f of [shop, here]) assert.match(f, /e\.key === KEPT \|\| e\.key === LISTS \|\| e\.key === null/);
  });
});

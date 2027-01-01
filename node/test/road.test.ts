// The road on the site: what it says runs today is there to be opened, nothing on it is promised for a day, and a release
// moves its own things up.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { RELEASES } from '../../web/src/data/changelog.ts';
import { climb, legs } from '../../web/src/lib/road.ts';

const app = new URL('../../web/src/app/', import.meta.url), all = legs().flatMap((l) => l.stops.map((s) => ({ ...s, leg: l.id })));

const NEWER = ['1.23.0', '1.24.0', '1.25.0'];

describe('the road ahead', () => {
  it('leads from everything that runs today to the page it runs on, and from nothing to a page that is not there', () => {
    for (const s of all.filter((x) => x.leg === 'today')) assert.ok(s.at, `${s.name} is said to run and can be seen nowhere`);
    for (const { name, at } of all) {
      if (!at) continue;
      const [path, part] = at.href.split('#'), page = new URL(`.${path}/page.tsx`, app);
      assert.ok(existsSync(page), `${name}: ${at.href}`);
      if (part) assert.ok([page, new URL('../components/HolderAsk.tsx', app)].some((f) => readFileSync(f, 'utf8').includes(`id="${part}"`)), `${at.href} has no such place`);
    }
  });

  it('names no day and promises nobody money', () => {
    for (const s of all) assert.doesNotMatch(`${s.name} ${s.is}`, /\b(20\d\d|Q[1-4]|soon|week|month|January|February|March|yield|profit|APY|return on)\b/i, s.name);
    assert.equal(new Set(all.map((s) => s.name)).size, all.length);
  });

  it('moves what came with a release up to what runs today, and drops the leg when nothing is left on it', () => {
    const versions = RELEASES.map((r) => r.version).filter((v) => !NEWER.includes(v)), before = legs(versions), next = legs([...versions, '1.23.0']), after = legs([...versions, ...NEWER]);
    const waits = before.find((l) => l.id === 'release')!.stops, first = waits.filter((s) => s.since === '1.23.0');
    assert.ok(first.length >= 3 && waits.every((s) => NEWER.includes(s.since!)));
    assert.deepEqual(next.find((l) => l.id === 'release')!.stops.map((s) => s.name), waits.filter((s) => s.since !== '1.23.0').map((s) => s.name));
    assert.deepEqual(next[0]!.stops.slice(0, first.length).map((s) => s.name), first.map((s) => s.name));
    assert.deepEqual(after.map((l) => l.id), ['today', 'after', 'locks']);
    assert.deepEqual(after[0].stops.slice(0, waits.length).map((s) => s.name), waits.map((s) => s.name));
    assert.equal(after[0].stops.length, before[0].stops.length + waits.length);
  });

  it('climbs through every release, the first one first', () => {
    const marks = climb();
    assert.equal(marks.length, RELEASES.length);
    assert.deepEqual([marks[0].version, marks[0].day, marks[0].n], ['0.1.0', 0, 1]);
    assert.equal(marks.at(-1)!.version, RELEASES[0].version);
    marks.reduce((a, b) => (assert.ok(b.day >= a.day && b.n === a.n + 1, b.version), b));
  });
});

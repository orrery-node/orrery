import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { breakIn } from '../devtools/breakin.ts';
import { UsedAnswers } from '../../web/src/lib/appdoor.ts';
import { letGo } from '../../web/src/lib/forget.ts';
import { Pictures, Spoken } from '../../web/src/lib/free.ts';
import { Sets } from '../../web/src/lib/sets.ts';
import { BROKE_IN, SHELVES } from '../../web/src/lib/vault.ts';

const web = new URL('../../web/src/', import.meta.url), read = (p: string) => readFileSync(new URL(p, web), 'utf8');
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;

describe('what this site has of a question', () => {
  it('is a box it cannot open, and nothing once it was answered', { timeout: 120_000 }, async () => {
    const r = await breakIn(8);
    assert.equal(r.answered, 8);
    assert.deepEqual([r.sealed.questions, r.sealed.answers], [0, 0]);
    assert.equal(r.sealed.boxes, 8, 'the search went through the memory the questions were in');
    assert.deepEqual([r.after.questions, r.after.answers, r.after.boxes], [0, 0, 0]);
    assert.equal(r.open.questions, 8, 'the same search finds every question that nobody sealed');
  });

  it('was searched for with the numbers that /vault prints', () => {
    const { asked, sealed, after, open, answered } = BROKE_IN;
    assert.ok(asked >= 50 && answered === asked && sealed.boxes === asked && open.questions === asked);
    assert.deepEqual([sealed.questions, sealed.answers, after.questions, after.answers, after.boxes], [0, 0, 0, 0, 0]);
    assert.ok(sealed.visitors > 0, 'the addresses are there, and the page says so');
  });
});

describe('internet addresses this site counts by', () => {
  it('are let go of when their minutes are over', () => {
    const times = new Map([['a', [0, 9 * MINUTE]], ['b', [0]], ['c', []]]);
    letGo(times, 10 * MINUTE, 10 * MINUTE);
    assert.deepEqual([...times], [['a', [9 * MINUTE]]]);
    letGo(times, 10 * MINUTE, 19 * MINUTE);
    assert.equal(times.size, 0);
  });

  it('go with the day, the hour or the five minutes they were counted for', () => {
    const held = (o: object, name: string) => ((o as Record<string, Map<string, unknown>>)[name]!).size;
    const sets = new Sets(), set = 'abcdef01-2345';
    sets.take('192.0.2.7', set, 'm', 0);
    sets.sweep(4 * MINUTE);
    assert.equal(held(sets, 'open'), 1);
    sets.sweep(6 * MINUTE);
    assert.equal(held(sets, 'open'), 0);
    const used = new UsedAnswers();
    used.add('192.0.2.7', 0);
    used.sweep(59 * MINUTE);
    assert.equal(held(used, 'seen'), 1);
    used.sweep(61 * MINUTE);
    assert.equal(held(used, 'seen'), 0);
    let now = DAY / 2;
    const pictures = new Pictures(() => now), spoken = new Spoken(() => now);
    pictures.take('192.0.2.7');
    spoken.purse({ spent: () => 0n, cap: 1n, over: '', paid: () => undefined }, '192.0.2.7').paid(1n);
    pictures.sweep();
    spoken.sweep();
    assert.deepEqual([held(pictures, 'each'), held(spoken, 'each')], [1, 1]);
    now += DAY;
    pictures.sweep();
    spoken.sweep();
    assert.deepEqual([held(pictures, 'each'), held(spoken, 'each')], [0, 0]);
  });

  it('are swept wherever they are kept', () => {
    const files = [...readdirSync(new URL('lib/', web)).map((f) => `lib/${f}`), ...(readdirSync(new URL('app/api/', web), { recursive: true }) as string[]).map((f) => `app/api/${f}`)].filter((f) => f.endsWith('.ts'));
    const keeps = files.filter((f) => /= new Map<string, number\[\]>\(\)/.test(read(f)) && /visitor|address|\bip\b|who/.test(read(f)));
    assert.ok(keeps.length >= 4, keeps.join(' '));
    // Boxes for another device sweep themselves, from a clock of their own in the route, and the other three have such
    // a map inside one call, with no visitor in it.
    for (const f of keeps) if (!['lib/boxes.ts', 'lib/newcomers.ts', 'lib/papers.ts', 'lib/versions.ts'].includes(f)) assert.match(read(f), /letGo\(/, `${f} keeps times by address and never lets go of them`);
    assert.match(read('app/api/try/route.ts'), /for \(const times of \[hits, said, misses\]\) letGo/);
    assert.match(read('app/api/box/route.ts'), /setInterval\(\(\) => b\.sweep\(Date\.now\(\)\)/);
  });
});

describe('/vault', () => {
  it('names what is there and for how long', () => {
    const all = SHELVES.map((s) => `${s.what} ${s.how} ${s.till}`).join('\n');
    for (const said of [/locked box/i, /ten minutes/i, /00:00 UTC/, /14 days/, /Render/, /internet address/i]) assert.match(all, said);
    assert.doesNotMatch(all, /anonym|untraceable|never know|impossible/i);
  });
});

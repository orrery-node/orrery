import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';
import { armOf, makeRoom, nameOn, nearest, planetsSay, SEATS, stageOf, tagsAt, type Spot } from '../../web/src/lib/darkroom.ts';

// The planet machine on /dark: what it is told, so that what it shows is what happens to the question.
const web = (p: string) => new URL(`../../web/${p}`, import.meta.url), src = (p: string) => readFileSync(web(`src/${p}`), 'utf8');
const five = ['A', 'B', 'C', 'D', 'E'].map((n) => ({ address: n.toLowerCase(), name: `Node ${n}` })), TURN = Math.PI * 2, mod = (a: number) => ((a % TURN) + TURN) % TURN;

describe('the planet machine on /dark', () => {
  it('gives every computer that answers a planet of its own', () => {
    assert.deepEqual(five.map((s) => armOf(five, s.address)), [...SEATS]);
    assert.equal(new Set(SEATS).size, 5);
    for (const s of five) assert.equal(nameOn(five, armOf(five, s.address), null), s.name);
    assert.equal(nameOn(five.slice(0, 2), SEATS[2], null), '', 'a planet nobody has is called nothing');
  });

  it('puts the name of the computer that has the question on its planet, also when that one came later', () => {
    const late = { address: 'z', name: 'Newcomer' }, arm = armOf(five, late.address);
    assert.equal(arm, SEATS[0]);
    assert.equal(nameOn(five, arm, late), 'Newcomer');
    assert.equal(nameOn(five, SEATS[1], late), 'Node B', 'the others keep theirs');
  });

  it('says how many of the planets are computers, and never more than there are', () => {
    assert.match(planetsSay(5), /^Every planet here is a computer that answers questions right now/);
    assert.match(planetsSay(9), /^Every planet/);
    assert.match(planetsSay(4), /^Four of these planets are computers/);
    assert.match(planetsSay(2), /^Two of these planets are/);
    assert.match(planetsSay(1), /^One of these planets is a computer .* it can’t see who asks\.$/);
    assert.doesNotMatch(planetsSay(0), /right now|Every/);
    assert.match(src('components/DarkRoom.tsx'), /<p>\{planetsSay\(seats\.length\)\}<\/p>/);
  });

  it('shows the answer with its first word, whether the bead has arrived or not', () => {
    const at = (o: Partial<Parameters<typeof stageOf>[0]>) => stageOf({ lit: false, asked: false, answering: false, there: false, words: false, ...o });
    assert.equal(at({ lit: true }), 'day');
    assert.equal(at({}), 'night');
    assert.equal(at({ asked: true }), 'asking');
    assert.equal(at({ asked: true, there: true }), 'inside');
    assert.equal(at({ asked: true, answering: true }), 'inside');
    assert.equal(at({ asked: true, words: true }), 'answered');
    assert.equal(at({ asked: true, there: true, words: true }), 'answered');
    assert.equal(at({ lit: true, asked: true, words: true }), 'day', 'the light can be put on at any time');
  });

  it('turns an arm the short way round', () => {
    for (const now of [-9, -3, 0, 0.1, 3, 6.2, 40]) for (const want of [0.12, 3.75, 5.61]) {
      const to = nearest(now, want);
      assert.ok(Math.abs(to - now) <= Math.PI + 1e-9, `${now} to ${want}`);
      assert.ok(Math.abs(mod(to) - mod(want)) < 1e-9);
    }
  });

  it('brings the arm with the question to the front, and no planet through another on the way', () => {
    for (let arm = 0; arm < 5; arm++) {
      const now = [0.52, 4.15, 2.2, 5.34, 0.92].map((a) => a + arm * 0.37), to = makeRoom(now, arm);
      assert.ok(Math.abs(mod(to[arm]!) - 0.12) < 1e-9);
      const rest = to.map(mod).filter((_, i) => i !== arm).sort((a, b) => a - b);
      assert.deepEqual(rest.map((a) => Number(a.toFixed(2))), [3.75, 4.37, 4.99, 5.61], 'each of the others has a place behind');
      to.forEach((a, i) => assert.ok(Math.abs(a - now[i]!) <= Math.PI + 1e-9));
    }
  });

  it('never prints a name over another name or outside the picture, and the nearest planet always has its own', () => {
    const names = ['RowHarbor', 'ModalSphere', 'Orrery Seed', 'Node HRTm', 'Unassuming AI'];
    const meet = (a: { x: number; y: number }, b: { x: number; y: number }, la: number, lb: number) => Math.abs(a.x - b.x) < ((la + lb) * 7.25) / 2 && Math.abs(a.y - b.y) < 16;
    let hidden = 0;
    for (const width of [360, 390, 820, 1440, 2200]) for (let step = 0; step < 60; step++) {
      const spots: Spot[] = names.map((_, i) => { const a = i * 1.3 + step * 0.105, far = 0.16 + i * 0.07; return { x: width * (0.5 + Math.cos(a) * far), y: 300 + Math.sin(a) * 40, r: 14 + i * 6 + Math.sin(a) * 3, shown: true }; });
      const at = tagsAt(spots, names, width), big = spots.reduce((m, s, i) => (s.r > spots[m]!.r ? i : m), 0);
      assert.ok(at[big]!.on, 'the nearest has its name');
      at.forEach((t, i) => { if (!t.on) { hidden++; return; } const half = (names[i]!.length * 7.25) / 2; assert.ok(t.x - half >= 11.9 && t.x + half <= width - 11.9, `${names[i]} at ${width}`); });
      for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) if (at[i]!.on && at[j]!.on) assert.ok(!meet(at[i]!, at[j]!, names[i]!.length, names[j]!.length), `${names[i]} and ${names[j]} at ${width}`);
    }
    assert.ok(hidden > 0, 'the case is there');
    assert.ok(tagsAt([{ x: 5, y: 5, r: 2, shown: true }], [''], 300).every((t) => !t.on), 'no name, no tag');
    assert.ok(tagsAt([{ x: 5, y: 5, r: 2, shown: false }], ['A'], 300).every((t) => !t.on));
  });

  it('asks the way every other box here asks, and sends nothing by itself', () => {
    const room = src('components/DarkRoom.tsx') + src('components/planet-machine.ts') + src('lib/darkroom.ts');
    assert.match(room, /useAsk\(\)/);
    assert.doesNotMatch(room, /\bfetch\(|sendBeacon|XMLHttpRequest|WebSocket|localStorage/);
    assert.match(room, /paid\.outside \? ', a computer we don\\u2019t run,' : ', a node we run,'/);
  });

  it('keeps the machine light enough to load, and has a photograph of it for a browser without 3D', () => {
    const all = readdirSync(web('public/machine')), bytes = all.reduce((n, f) => n + statSync(web(`public/machine/${f}`)).size, 0);
    assert.ok(bytes < 800_000, `${bytes} bytes`);
    for (const f of ['day', 'day-tall', 'night', 'night-tall']) assert.ok(all.includes(`${f}.webp`), f);
    for (const k of ['copper', 'moon', 'bands', 'jade', 'lapis', 'dial']) assert.ok(all.includes(`${k}.webp`) && all.includes(`${k}-s.webp`), k);
    assert.ok(statSync(web('public/og-dark.jpg')).size > 20_000);
    assert.match(src('components/DarkRoom.tsx'), /import\('\.\/planet-machine'\)/, 'nobody else on this site loads it');
  });

  it('is shown on the first page with two photographs, fetched when the reader gets near, and leads to /dark', () => {
    const band = src('components/LightsOut.tsx'), home = src('app/page.tsx');
    assert.match(home, /<LightsOut \/>/);
    assert.match(band, /href="\/dark"/);
    assert.match(band, /loading="lazy"/);
    assert.doesNotMatch(band, /planet-machine|three|fetch\(|sendBeacon|localStorage/, 'a picture, and nothing that runs or reports');
    assert.match(band, /touched\.current \|\| !e\.isIntersecting/, 'the light stays the way the reader put it');
    assert.match(band, /aria-pressed=\{!dark\}/);
  });
});

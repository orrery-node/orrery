import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { carried, codeOf, compared, faultOf, fromLink, inkAt, ridgesOf, turnAt, type Trait } from '../../web/src/lib/print.ts';

const WEB = new URL('../../web/', import.meta.url), read = (p: string) => readFileSync(new URL(p, WEB), 'utf8');
const IDS = ['ua', 'gpu', 'draw', 'tone', 'fonts', 'screen', 'room', 'colour', 'cores', 'memory', 'touch', 'zone', 'lang', 'form', 'taste', 'quiet'];
const some = (seed: string, other: Record<string, string> = {}): Trait[] => IDS.map((id, i) => ({ id, name: `Name of ${id}`, value: other[id] ?? `${seed} ${i} Europe/Lisbon` }));

describe('a fingerprint drawn from what a browser tells every page', () => {
  it('comes out the same for the same browser, and has another name for another one', () => {
    assert.equal(codeOf(some('a')), codeOf(some('a')));
    assert.match(codeOf(some('a')), /^[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$/);
    assert.equal(new Set(Array.from({ length: 300 }, (_, i) => codeOf(some(`b${i}`)))).size, 300);
    const [one, two] = [ridgesOf(some('a')), ridgesOf(some('a'))];
    for (const [x, y] of [[0.5, 0.5], [0.31, 0.62], [0.7, 0.24]]) assert.equal(inkAt(one, x, y), inkAt(two, x, y));
  });
  it('has one place for every trait where a ridge stops or splits, and a trait that changes moves that one alone', () => {
    const r = ridgesOf(some('a'));
    assert.equal(r.faults.length, 16);
    // going once around a fault, and around nothing else, the ridges gain or lose exactly one
    for (const f of r.faults) {
      const size = 0.002, steps = 720; let sum = 0;
      for (let i = 0; i < steps; i++) { const at = (k: number) => turnAt(r, f.x + Math.cos((k / steps) * Math.PI * 2) * size, f.y + Math.sin((k / steps) * Math.PI * 2) * size); let d = at(i + 1) - at(i); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; sum += d; }
      const near = r.faults.filter((o) => Math.hypot(o.x - f.x, o.y - f.y) < size * 2); if (near.length > 1) continue;
      assert.equal(Math.round(sum / (2 * Math.PI)), f.turn);
      assert.ok(Math.hypot(f.x - 0.5, f.y - 0.5) < 0.45, 'inside the print');
    }
    const moved = ridgesOf(some('a', { zone: 'Asia/Tokyo' }));
    r.faults.forEach((f, i) => (IDS[i] === 'zone' ? assert.notDeepEqual(moved.faults[i], f) : assert.deepEqual(moved.faults[i], f)));
    assert.deepEqual([moved.cx, moved.cy, moved.tall, moved.lean, moved.lines], [r.cx, r.cy, r.tall, r.lean, r.lines]);
    assert.notDeepEqual(faultOf({ id: 'a', name: '', value: '1' }), faultOf({ id: 'b', name: '', value: '1' }));
  });
  it('leaves the paper white around it and never asks for more ink than there is', () => {
    const r = ridgesOf(some('c'));
    for (let i = 0; i <= 40; i++) for (const [x, y] of [[i / 40, 0], [i / 40, 1], [0, i / 40], [1, i / 40]]) assert.equal(inkAt(r, x, y), 0);
    let dark = 0, all = 0;
    for (let x = 0.25; x < 0.75; x += 0.005) for (let y = 0.25; y < 0.75; y += 0.005) { const v = inkAt(r, x, y); assert.ok(v >= 0 && v <= 1.15, String(v)); all++; if (v > 0.5) dark++; }
    assert.ok(dark / all > 0.25 && dark / all < 0.65, `${dark / all} of it is ink`);
  });
});

describe('the same print looked for in another window', () => {
  it('goes along in a link that names nothing in it', () => {
    const link = carried(some('a', { zone: 'Europe/Lisbon' }));
    assert.doesNotMatch(link, /Lisbon|Europe|Name/);
    assert.match(link, /^p=[a-z]+\.[0-9a-f]{8}(_[a-z]+\.[0-9a-f]{8}){15}$/);
  });
  it('is found again, and what moved is named', () => {
    const was = `#${carried(some('a'))}`;
    assert.deepEqual([fromLink(was, some('a'))!.same.length, fromLink(was, some('a'))!.other.length], [16, 0]);
    const now = fromLink(was, some('a', { zone: 'x', draw: 'y' }))!;
    assert.deepEqual(now.other.map((t) => t.id), ['draw', 'zone']);
    assert.deepEqual([compared(fromLink(was, some('a'))!).lead, compared(now).lead], ['16 of 16 the same.', '14 of 16 the same.']);
    assert.match(compared(now).why, /Name of draw and Name of zone/);
    assert.match(compared(fromLink(was, some('z', { gpu: 'same' }))!).is, /hides you/);
  });
  it('takes nothing else for a print', () => {
    for (const bad of ['', '#', '#p=', '#p=ua.12345678', '#p=<script>alert(1)</script>', `#p=${'a'.repeat(700)}`, '#top']) assert.equal(fromLink(bad, some('a')), null, bad);
  });
});

describe('what the page does with it', () => {
  const box = read('src/components/Fingerprint.tsx'), traits = read('src/lib/traits.ts'), page = read('src/app/fingerprint/page.tsx');
  it('reads sixteen things and sends none of them', () => {
    assert.deepEqual([...traits.matchAll(/^ {4}\['([a-z]+)', '/gm)].map((m) => m[1]), IDS);
    for (const [name, s] of [['box', box], ['traits', traits], ['print', read('src/lib/print.ts')]]) assert.doesNotMatch(s, /fetch\(|sendBeacon|XMLHttpRequest|WebSocket|localStorage|sessionStorage|document\.cookie/, name);
    // what is asked there is asked with the question alone
    assert.match(box, /await ask\(q\);/);
  });
  it('is the one page that puts a print together, as it says', () => {
    const files = (d: string): string[] => readdirSync(new URL(d, WEB), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}${e.name}/`) : /\.tsx?$/.test(e.name) ? [`${d}${e.name}`] : []));
    const takes = files('src/').filter((f) => /lib\/traits|\.\/traits/.test(read(f)));
    assert.deepEqual(takes, ['src/components/Fingerprint.tsx']);
    for (const f of files('src/')) if (f !== 'src/lib/traits.ts') assert.doesNotMatch(read(f), /WEBGL_debug_renderer_info|createDynamicsCompressor|deviceMemory|getBattery/, f);
    assert.match(page, /No other page here puts a print together/);
  });
  it('says what a visit leaves with us, and claims no number it can\u2019t have', () => {
    assert.match(page, /keeps it for 14 days/);
    assert.match(page, /we don&apos;t keep one/);
    assert.doesNotMatch(page + box, /unique|one in [\d,]+|only we|nobody else does/i);
  });
});

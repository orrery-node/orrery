// The site's words and its question box come before the picture behind them: the scene is fetched on its own, only by the pages that
// draw it, and only after the page has been painted.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { afterPaint, whenNear } from '../../web/src/lib/later.ts';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '../../web/src');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));

describe('what a page fetches before it can be read', () => {
  const all = files(WEB).map((f) => ({ f: f.slice(WEB.length + 1), s: readFileSync(f, 'utf8') }));
  it('is not the drawing library: two scenes use it', () => {
    assert.deepEqual(all.filter((x) => /from 'three|import\('three/.test(x.s)).map((x) => x.f), ['components/orrery-scene.ts', 'components/planet-machine.ts']);
  });
  it('is not the scene: it is fetched apart, after the first paint', () => {
    const named = all.filter((x) => /['"/]orrery-scene['"]/.test(x.s));
    assert.deepEqual(named.map((x) => x.f), ['components/Orrery.tsx']);
    assert.doesNotMatch(named[0].s, /from '[^']*orrery-scene'/);
    assert.match(named[0].s, /hero \? afterPaint\(begin\) : whenNear\(el, \(\) => afterPaint\(begin\)\)/);
  });
  it('is not the machine on /dark either: a photograph of it stands there until then', () => {
    const named = all.filter((x) => /['"/]planet-machine['"]/.test(x.s));
    assert.deepEqual(named.map((x) => x.f), ['components/DarkRoom.tsx']);
    assert.doesNotMatch(named[0].s, /import \{[^}]*\} from '[^']*planet-machine'/);
    assert.match(named[0].s, /afterPaint\(\(\) => void import\('\.\/planet-machine'\)/);
  });
});

describe('a link to another page', () => {
  it('opens it at its top: the smooth scroll inside a page is not used between pages', () => {
    assert.match(readFileSync(join(WEB, 'app/globals.css'), 'utf8'), /scroll-behavior: smooth/);
    assert.match(readFileSync(join(WEB, 'app/layout.tsx'), 'utf8'), /<html lang="en" data-scroll-behavior="smooth"/);
  });
});

describe('work that waits', () => {
  const g = globalThis as Record<string, unknown>;
  const names = ['window', 'requestAnimationFrame', 'IntersectionObserver'], was = names.map((n) => Object.getOwnPropertyDescriptor(g, n));
  afterEach(() => names.forEach((n, i) => (was[i] ? Object.defineProperty(g, n, was[i]!) : delete g[n])));
  const browser = () => {
    const frames: (() => void)[] = [], idle = new Map<number, () => void>(), longest: number[] = [];
    g.requestAnimationFrame = (fn: () => void) => frames.push(fn);
    g.window = {
      requestIdleCallback: (fn: () => void, o: { timeout: number }) => (longest.push(o.timeout), idle.set(idle.size + 1, fn), idle.size),
      cancelIdleCallback: (id: number) => idle.delete(id),
    };
    return { frame: () => frames.splice(0).forEach((f) => f()), idle, longest };
  };

  it('begins after the frame that paints the page, when the browser has a moment, and within a second and a half', () => {
    const b = browser();
    let begun = 0;
    afterPaint(() => begun++);
    assert.deepEqual([begun, b.idle.size], [0, 0]);
    b.frame();
    assert.equal(b.idle.size, 0, 'the first frame is the page being painted');
    b.frame();
    assert.deepEqual([begun, b.idle.size, b.longest], [0, 1, [1500]]);
    b.idle.get(1)!();
    assert.equal(begun, 1);
  });
  it('does not begin once it was called off, however far it had come', () => {
    for (const frames of [0, 1, 2]) {
      const b = browser();
      const off = afterPaint(() => assert.fail('it was called off'));
      for (let i = 0; i < frames; i++) b.frame();
      off();
      b.frame();
      b.frame();
      assert.equal(b.idle.size, 0, `${frames} frames in`);
    }
  });
  it('begins in a browser that cannot say when it is idle', async () => {
    const b = browser();
    g.window = {};
    const begun = new Promise<void>((done) => afterPaint(done));
    b.frame();
    b.frame();
    await begun;
  });
  it('for something further down the page, begins once, when it is about to be seen', () => {
    let see: (on: boolean) => void = () => {}, watching = 0, begun = 0, ended = 0, margin = '';
    g.IntersectionObserver = class {
      constructor(fn: (e: { isIntersecting: boolean }[]) => void, o: { rootMargin: string }) {
        margin = o.rootMargin;
        see = (isIntersecting) => fn([{ isIntersecting }]);
      }
      observe() { watching++; }
      disconnect() { watching = 0; }
    };
    const off = whenNear({} as Element, () => (begun++, () => ended++));
    see(false);
    assert.deepEqual([begun, watching, margin], [0, 1, '100% 0px']);
    see(true);
    assert.deepEqual([begun, watching], [1, 0]);
    off();
    assert.equal(ended, 1);
  });
});

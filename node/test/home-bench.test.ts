import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

const at = (path: string) => new URL(`../../${path}`, import.meta.url), read = (path: string) => readFileSync(at(path), 'utf8');
const src = read('web/src/components/Bench.tsx'), css = read('web/src/components/bench.css'), home = read('web/src/app/page.tsx');
const pieces = [...src.matchAll(/\{ of: '([\w-]+)', asks: '([^']+)', says: '([^']+)', shows: '([^']+)', size: \[(\d+), (\d+)\] \}/g)].map(([, of, asks, says, shows, w, h]) => ({ of, asks, says, shows, w: Number(w), h: Number(h) }));

/** Width and height out of a lossy WebP file. */
const webp = (path: string) => { const b = readFileSync(at(path)); assert.equal(b.toString('latin1', 8, 16), 'WEBPVP8 ', path); return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; };

describe('the bench on the home page', () => {
  it('has six pieces that take a file and three that take a question, and each opens its page', () => {
    assert.deepEqual(pieces.map((p) => p.of), ['history', 'resume', 'signed', 'chat', 'secrets', 'heard', 'leak', 'vpn', 'at-work']);
    assert.match(src, /<Row of=\{PIECES\} \/>[\s\S]*No file\?[\s\S]*<Row of=\{CARDS\} \/>/);
    for (const p of pieces) {
      const page = `web/src/app/${p.of}/page.tsx`;
      assert.ok(existsSync(at(page)), page);
      assert.match(p.asks, /^[A-Z].*\?$/, 'asks what somebody would ask');
      assert.ok(p.says.length < 90 && p.shows.length > 20, p.of);
    }
    assert.match(src, /<Link href=\{`\/\$\{p\.of\}`\}>/);
    assert.equal(home.match(/<Bench \/>/g)?.length, 1);
    assert.ok(home.indexOf('<LightsOut />') < home.indexOf('<Bench />') && home.indexOf('<Bench />') < home.indexOf('id="keep"'), 'after the dark room, before the code');
  });
  it('costs a visitor little: small pictures of the size it says, fetched when they come near, and no script', () => {
    let all = 0;
    for (const p of pieces) { const f = `web/public/bench/${p.of}.webp`; assert.deepEqual(webp(f), [p.w, p.h], f); all += statSync(at(f)).size; }
    assert.ok(all < 260_000, `${all} bytes`);
    assert.match(src, /loading="lazy"/);
    assert.doesNotMatch(src, /'use client'|onMouse|onPointer/);
    assert.match(css, /prefers-reduced-motion/);
  });
  it('promises what the six pages do: the file stays until somebody asks, and then goes sealed', () => {
    assert.match(src, /the file stays with you\. Ask the private AI about it, and what it needs to read leaves sealed\./);
    assert.doesNotMatch(src, /\b(anonymous|nobody can read|the only|never)\b/i);
  });
});

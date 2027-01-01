// The picture somebody shares from /draw: what they see, and past the middle what this site was handed. The words stay off it, and so
// does everything that would help open the letters.
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cardOf, inkOf, paintCard, type Card } from '../../web/src/lib/drawcard.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const box = Buffer.from(Array.from({ length: 4_124 }, (_, i) => (i * 73 + (i >> 5)) % 256)).toString('base64');
const SHAPES = { wide: [1376, 768], square: [1024, 1024], tall: [768, 1376], photo: [1216, 832], portrait: [832, 1216] } as const;
const card = (of: readonly [number, number]) => cardOf({ width: of[0], height: of[1], box, model: 'krea-2-turbo' }, 12);

const words = (c: Card, n: number) => c.says[n]!.parts.map((p) => p.text).join('');

describe('a picture that turns into its letters', () => {
  for (const [name, of] of Object.entries(SHAPES)) it(`keeps the picture's shape and writes over its right half: ${name}`, () => {
    const c = card(of), last = c.cols - 1, mid = c.cols / 2;
    assert.ok(Math.abs(c.picture.w / c.picture.h - of[0] / of[1]) < 0.01 && c.width === c.picture.w && c.width >= 900 && c.width <= 1_600);
    assert.ok(c.says.every((s) => s.y > c.picture.h && s.y < c.height && s.x < c.width) && c.says[1]!.x > c.width / 2);
    // In the order they left, each place once, none of them far into the picture and no hole on the other side.
    assert.ok(c.cells.length > 2_000 && box.startsWith(c.cells.map((x) => x.letter).join('')));
    assert.equal(new Set(c.cells.map((x) => x.j * c.cols + x.i)).size, c.cells.length);
    assert.ok(c.cells.every((x) => x.i > mid * 0.92 && x.i <= last && x.j < c.rows && x.far >= 0 && x.far <= 1));
    const from = Math.ceil(mid * 1.08);
    assert.equal(c.cells.filter((x) => x.i >= from).length, (c.cols - from) * c.rows);
    assert.ok(new Set(Array.from({ length: c.rows }, (_, j) => c.cells.find((x) => x.j === j)!.i)).size > 3, 'the edge is ragged');
  });

  it('runs out with the box and makes no letter up', () => {
    const c = cardOf({ width: 1024, height: 1024, box: box.slice(0, 200), model: 'm' }, 12);
    assert.equal(c.cells.map((x) => x.letter).join(''), box.slice(0, 200));
  });

  it('leaves nothing of the picture in the letters at the far side', () => {
    assert.equal(inkOf([255, 0, 0], 1), inkOf([0, 0, 255], 1));
    assert.notEqual(inkOf([255, 0, 0], 0.1), inkOf([0, 0, 255], 0.1));
  });

  it('puts the picture, every letter and who saw what on the canvas', () => {
    const drawn: string[] = [], at: number[][] = [], on = { fillRect() {}, drawImage: (_: unknown, ...r: number[]) => at.push(r), fillText: (t: string) => drawn.push(t), measureText: (t: string) => ({ width: t.length * 9 }) };
    const c = card(SHAPES.wide), small = { drawImage() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(90) }) };
    paintCard(on as unknown as CanvasRenderingContext2D, small as unknown as CanvasRenderingContext2D, c, {} as CanvasImageSource, 'sans', 'mono');
    assert.deepEqual(at, [[0, 0, c.picture.w, c.picture.h]]);
    assert.equal(drawn.slice(0, c.cells.length).join(''), c.cells.map((x) => x.letter).join(''));
    assert.equal(drawn.slice(c.cells.length).join(''), 'What I see  drawn by krea-2-turboWhat orrerynode.com/draw saw');
    assert.deepEqual([words(card(SHAPES.tall), 0), words(card(SHAPES.tall), 1)], ['What I see', 'What orrerynode.com saw']);
  });

  it('is never given the words, nor the key the box was sealed with', () => {
    const button = src('components/SharePicture.tsx');
    assert.doesNotMatch(button, /of\.words|epk|kem/);
    assert.match(button, /Your words aren&rsquo;t on it, and only the computer that drew it would know it again\./);
    assert.doesNotMatch(src('lib/drawcard.ts'), /epk|words:/);
    // The post beside it says what the two halves are and leaves out what was asked for.
    assert.match(button, /Right is what the site that carried it was handed\./);
  });
});

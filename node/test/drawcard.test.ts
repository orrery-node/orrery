// The picture somebody shares from /draw: what they see beside what this site was handed. The words stay off it, and so
// does everything that would help open the letters.
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cardOf, LINE, paintCard } from '../../web/src/lib/drawcard.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const box = Buffer.from(Array.from({ length: 4_124 }, (_, i) => (i * 73 + (i >> 5)) % 256)).toString('base64');
const SHAPES = { wide: [1376, 768], square: [1024, 1024], tall: [768, 1376], photo: [1216, 832], portrait: [832, 1216] } as const;
const card = (of: readonly [number, number]) => cardOf({ width: of[0], height: of[1], box, model: 'krea-2-turbo' }, 9);

describe('a picture and its letters, side by side', () => {
  for (const [name, of] of Object.entries(SHAPES)) it(`keeps the picture's shape and fills the rest: ${name}`, () => {
    const c = card(of), { picture: p, wall } = c;
    assert.equal(c.width, 1_600);
    assert.ok(Math.abs(p.w / p.h - of[0] / of[1]) < 0.01);
    assert.ok(wall.x > p.x + p.w && wall.x + wall.w === c.width - p.x && wall.y === p.y && wall.h === p.h && wall.w >= 270);
    assert.ok(c.height > p.y + p.h && c.height <= 920);
    assert.ok(c.says.every((s) => s.y > p.y + p.h && s.y < c.height));
    // The letters reach across the wall and nearly to its foot, in the order they left.
    assert.ok(c.rows.every((r) => r.length * 9 <= wall.w + 1 && r.length === c.rows[0]!.length) && wall.w - c.rows[0]!.length * 9 < 9);
    assert.ok(c.rows.length * LINE <= wall.h && wall.h - c.rows.length * LINE < LINE);
    assert.equal(box.startsWith(c.rows.join('')), true);
  });

  it('draws no half line when the box is short', () => {
    const c = cardOf({ width: 1024, height: 1024, box: box.slice(0, 200), model: 'm' }, 9);
    assert.ok(c.rows.length === 2 && c.rows.join('').length <= 200);
  });

  it('puts the picture, every line and who saw what on the canvas', () => {
    const drawn: string[] = [], at: number[][] = [], on = { fillRect() {}, drawImage: (_: unknown, ...r: number[]) => at.push(r), fillText: (t: string) => drawn.push(t), measureText: (t: string) => ({ width: t.length * 9 }) };
    const c = card(SHAPES.wide);
    paintCard(on as unknown as CanvasRenderingContext2D, c, {} as CanvasImageSource, 'sans', 'mono');
    assert.deepEqual(at, [[c.picture.x, c.picture.y, c.picture.w, c.picture.h]]);
    assert.deepEqual(drawn.slice(0, c.rows.length), c.rows);
    assert.equal(drawn.slice(c.rows.length).join(''), 'What I see  drawn by krea-2-turboWhat orrerynode.com saw');
    assert.equal(card(SHAPES.tall).says.map((s) => s.parts.map((p) => p.text).join('')).join('|'), 'What I see|What orrerynode.com/draw saw');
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

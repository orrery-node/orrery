// The picture a holder posts from /holders: what the step they reached gets, and nowhere how much they typed.
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { holdCard, holdPost, paintHold, reached } from '../../web/src/lib/holdcard.ts';
import { needed, type Step } from '../../web/src/lib/holding.ts';
import { TIERS } from '../../web/src/lib/holderday.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const SUPPLY = 902_435_382, steps: Step[] = TIERS.map(({ bp, asks }) => ({ bp, asks }));
const nodes = [{ name: 'Seed', address: 'A', tiers: [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }] }, { name: 'Early', address: 'B', tiers: [{ share: 1, off: 1_000 }] }];
const at = (amount: number, s = steps, n = nodes) => holdCard(s, n, amount, SUPPLY, 'OREY');
const words = (c: NonNullable<ReturnType<typeof at>>) => c.lines.map((l) => l.parts.map((p) => p.text).join(''));

describe('a holding as a picture to post', () => {
  it('lights the squares of the step that was reached, whatever the amount above it', () => {
    for (const [bp, asks] of [[1, 20], [10, 50], [100, 100]] as const) {
      const c = at(needed(SUPPLY, bp))!;
      assert.equal(c.squares.filter((s) => s.lit).length, bp);
      assert.equal(words(c)[1], String(asks));
    }
    const low = needed(SUPPLY, 10), high = needed(SUPPLY, 100) - 1;
    assert.deepEqual(at(low), at(high));
    assert.deepEqual(at(low), at(3_141_592));
    assert.equal(holdPost(steps, nodes, low, SUPPLY, 'OREY'), holdPost(steps, nodes, high, SUPPLY, 'OREY'));
    assert.equal(reached(steps, nodes, 3_141_592, SUPPLY), 10);
  });

  it('is there only once a holding gets something', () => {
    assert.equal(at(0), null);
    assert.equal(at(needed(SUPPLY, 1) - 1), null);
    assert.equal(at(SUPPLY, [], []), null);
  });

  it('says the discount where no free questions are given, and no discount where no node gives one', () => {
    assert.deepEqual(words(at(SUPPLY, [])!).slice(0, 3), ['My $OREY gets me', '35%', 'less for a private AI answer']);
    assert.ok(!words(at(SUPPLY, steps, [])!).some((l) => /%/.test(l)));
    assert.doesNotMatch(holdPost(steps, [], SUPPLY, SUPPLY, 'OREY'), /%/);
  });

  it('keeps the words clear of the squares and everything on the card', () => {
    const c = at(SUPPLY)!, left = Math.min(...c.squares.map((s) => s.x));
    for (const l of c.lines) {
      // Half an em a letter is more than these letters take.
      assert.ok(l.x + l.parts.map((p) => p.text).join('').length * l.size * 0.5 < left, words(c).join(' | '));
      assert.ok(l.y > 0 && l.y < c.height);
    }
    assert.ok(c.squares.every((s) => s.x + c.side < c.width && s.y > 0 && s.y + c.side < c.height));
    assert.equal(new Set(c.squares.map((s) => `${s.x} ${s.y}`)).size, 100);
  });

  it('puts every square and every word on the canvas', () => {
    const drawn: string[] = [];
    let squares = 0;
    const on = new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => o[k] ?? (k === 'fillText' ? (t: string) => drawn.push(t) : k === 'roundRect' ? () => squares++ : k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => undefined),
      set: (o, k: string, v) => { o[k] = v; return true; },
    });
    paintHold(on as unknown as CanvasRenderingContext2D, at(needed(SUPPLY, 10))!, 'sans');
    assert.equal(squares, 100);
    assert.equal(drawn.join(''), '2050100My $OREY gets me50private AI questions a dayand up to 20% less on the restorrerynode.com/holders');
  });

  it('fits a post, and asks the next holder', () => {
    const post = holdPost(steps, nodes, SUPPLY, SUPPLY, 'OREY');
    assert.ok(post.length < 280, String(post.length));
    assert.match(post, /^My \$OREY gets me 100 private AI questions a day, and up to 35% less on the rest\.\n\n/);
    assert.match(post, /What does yours get you\?\n\norrerynode\.com\/holders/);
    assert.match(src('components/ShareHolding.tsx'), /the step you reached and not the number you typed/);
    for (const f of ['components/ShareHolding.tsx', 'components/useShared.ts', 'lib/holdcard.ts']) assert.doesNotMatch(src(f), /fetch\(|sendBeacon|localStorage/);
  });
});

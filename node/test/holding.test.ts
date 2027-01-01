// What the holders' page says an amount of $OREY gets is what the nodes and this site really give for it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { amountIn, asksFor, gets, holds, needed, nextUp, offFor, shareSaid, tierNodes, type Step } from '../../web/src/lib/holding.ts';
import { HOLD_READ, holdRows } from '../../web/src/lib/holdnext.ts';
import { TIERS } from '../../web/src/lib/holderday.ts';
import { tierOff } from '../src/holder.ts';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '../../web/src');
const read = (f: string) => readFileSync(join(WEB, f), 'utf8');
const SUPPLY = 902_435_382, steps: Step[] = TIERS.map(({ bp, asks }) => ({ bp, asks }));
const usual = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];
const nodes = tierNodes([
  { address: 'A', manifest: { name: 'Seed', holder: { tiers: usual } } },
  { address: 'B', manifest: { name: 'Early', holder: { tiers: [{ share: 1, off: 1_000 }, { share: 10, off: 2_000 }, { share: 100, off: 3_500 }] } } },
  { address: 'C', manifest: { name: 'List price' } },
  { address: 'D', manifest: null },
]);

describe('what an amount of $OREY gets', () => {
  it('is what a node takes off for it, to the token', () => {
    for (const tiers of [usual, [{ share: 1, off: 1_000 }, { share: 33, off: 2_222 }, { share: 10_000, off: 9_000 }]]) {
      for (const t of tiers) {
        const least = needed(SUPPLY, t.share);
        for (const a of [0, 1, least - 1, least, least + 1, SUPPLY]) assert.equal(offFor(tiers, a, SUPPLY), tierOff(tiers, BigInt(a), BigInt(SUPPLY)), `${a} of ${SUPPLY}`);
      }
    }
  });
  it('is the questions a day this site gives for it', () => {
    assert.deepEqual([0, needed(SUPPLY, 1) - 1, needed(SUPPLY, 1), needed(SUPPLY, 10), needed(SUPPLY, 100), SUPPLY].map((a) => asksFor(steps, a, SUPPLY)), [0, 0, 20, 50, 100, 100]);
    assert.equal(holds(0, SUPPLY, 1), false);
    assert.equal(holds(5, 0, 1), false);
  });
  it('names the nodes that take something off, the most first, and none that takes nothing', () => {
    assert.deepEqual(nodes.map((n) => n.name), ['Early', 'Seed']);
    assert.deepEqual(gets(steps, nodes, needed(SUPPLY, 1), SUPPLY), { asks: 20, off: 1_000, at: [{ name: 'Early', address: 'B', off: 1_000 }] });
    assert.deepEqual(gets(steps, nodes, needed(SUPPLY, 100), SUPPLY).at.map((x) => x.off), [3_500, 3_500]);
    assert.deepEqual(gets([], [], SUPPLY, SUPPLY), { asks: 0, off: 0, at: [] });
  });
  it('says how many more it takes to get more, and stops when there is no more to get', () => {
    assert.deepEqual(nextUp(steps, nodes, 0, SUPPLY), { bp: 1, more: 90_244, asks: 20, off: 1_000 });
    assert.deepEqual(nextUp(steps, nodes, 90_244, SUPPLY), { bp: 10, more: 902_436 - 90_244, asks: 50, off: 2_000 });
    assert.equal(nextUp(steps, nodes, needed(SUPPLY, 100), SUPPLY), null);
    assert.equal(nextUp([], [], 0, SUPPLY), null);
    for (const a of [0, 17, 90_243, 500_000, 9_024_353]) {
      const up = nextUp(steps, nodes, a, SUPPLY)!, then = gets(steps, nodes, a + up.more, SUPPLY), short = gets(steps, nodes, a + up.more - 1, SUPPLY);
      assert.deepEqual([then.asks, then.off], [up.asks, up.off]);
      assert.deepEqual(short, gets(steps, nodes, a, SUPPLY), 'one fewer changes nothing');
    }
  });
});

describe('an amount as it is typed and read', () => {
  it('takes commas, spaces, k and m, and nothing else', () => {
    assert.deepEqual(['902,436', '902 436', '1.5m', '250K', '.5m', '12.9', '0'].map(amountIn), [902_436, 902_436, 1_500_000, 250_000, 500_000, 12, 0]);
    for (const s of ['', 'all', '-5', '1e9', '5x', '1.2.3', '$5']) assert.equal(amountIn(s), null, s);
  });
  it('never shows a step as reached before it is', () => {
    assert.deepEqual([0, 1, needed(SUPPLY, 10) - 1, needed(SUPPLY, 10), needed(SUPPLY, 100), 2 * SUPPLY / 100].map((a) => shareSaid(a, SUPPLY)), ['0%', 'under 0.001%', '0.099%', '0.1%', '1%', '2%']);
  });
});

describe('the other tokens beside it', () => {
  it('says ours as the site gives it, and nothing that is switched off', () => {
    const all = holdRows(true, true), none = holdRows(false, false);
    assert.match(all[1].ours, /^20, 50 or 100 private questions a day, and up to 35% off the rest$/);
    assert.equal(none[1].ours, 'Up to 35% off every answer');
    assert.equal(none.length, all.length - 1);
    assert.ok(!none.some((r) => /desk|USDC/.test(r.ours)));
  });
  it('leads from every cell about somebody else to a page of theirs, and says when it was read', () => {
    for (const r of holdRows(true, true)) {
      assert.match(r.theirs[0].from, /^https:\/\/(docs\.)?venice\.ai\//);
      assert.match(r.theirs[1].from, /^https:\/\/antseed\.com\//);
      for (const t of r.theirs) assert.ok(t.says.length > 10 && t.says.length < 60, t.says);
    }
    assert.match(read('app/holders/page.tsx'), /Read on each project&apos;s own pages on \{HOLD_READ\}/);
    assert.ok(Date.parse(`${HOLD_READ} UTC`) > Date.parse('2026-12-31T00:00:00Z'));
  });
});

describe('the holders’ page', () => {
  const page = read('app/holders/page.tsx'), box = read('components/Holding.tsx');
  it('works the amount out where it is typed: nothing is fetched, kept or looked up', () => {
    assert.match(box, /The number stays in this page, and no wallet is looked up\./);
    assert.doesNotMatch(box, /fetch\(|localStorage|sessionStorage|sendBeacon|XMLHttpRequest|action=|router\.|location/);
    assert.doesNotMatch(read('lib/holding.ts'), /^import/m);
  });
  it('reads the chain no more often than the pages beside it', () => {
    assert.match(page, /revalidate = 3600/);
    assert.match(page, /burnState\(\), holderNodes\(\)/);
    assert.match(read('lib/holdernodes.ts'), /from '\.\/providers'/);
    assert.doesNotMatch(read('lib/holdernodes.ts'), /new Connection|Registry/);
  });
  it('promises no price, yield or day', () => {
    for (const s of [page, box]) assert.doesNotMatch(s.replace(/\/\*[^]*?\*\//g, ''), /\b(APY|APR|yield|earnings|profit|guarantee|soon|passive|returns?) (of|on|for)|\bAPY\b|\bAPR\b/i);
    assert.match(box, /set aside for holders/);
  });
  it('leaves out what this site is not giving right now', () => {
    assert.match(page, /steps=\{daily \? TIERS/);
    assert.match(page, /half = !!process\.env\.PAID_DESK;/);
  });
});

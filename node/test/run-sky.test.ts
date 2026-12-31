import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { GenesisRow } from '../../web/src/lib/genesis-rows.ts';
import { byRoom, CARD_MOST, cardLines, paidWhen, sky, SKY_MOST } from '../../web/src/lib/sky.ts';

const row = (n: number, more: Partial<GenesisRow> = {}): GenesisRow =>
  ({ n, address: `address-${n}`, name: `node ${n}`, registeredAt: 0, models: ['llama-3.3-70b'], live: true, team: false, newcomer: false, demoUnits: '0', settledUnits: '0', ...more }) as GenesisRow;

describe('the network drawn at the top of /run', () => {
  it('draws every node by name, and the place after the last one as open', () => {
    const s = sky([row(1, { team: true }), row(2, { live: false, models: [] }), row(3, { demoUnits: '348' })]);
    assert.deepEqual(s.map((x) => x.name), ['node 1', 'node 2', 'node 3', 'Yours']);
    assert.equal(s[0].tag, 'team');
    assert.equal(s[1].sub, 'off right now');
    assert.equal(s[1].live, false);
    assert.equal(s[2].sub, 'llama-3.3-70b \u00b7 paid by the demo');
    assert.equal(s[2].href, '/address/address-3');
    assert.deepEqual([s[3].open, s[3].live, s[3].sub], [true, false, 'place no. 4 is open']);
  });

  it('says a node was paid by the demo only when it was, and never of the team\u2019s own', () => {
    const s = sky([row(1, { team: true, demoUnits: '91200' }), row(2, { demoUnits: '0' }), row(3, { demoUnits: null })]);
    assert.ok(s.slice(0, 3).every((x) => !x.sub.includes('paid by the demo')));
  });

  it('keeps the first nodes and the newest when there are more than it has seats for', () => {
    const s = sky(Array.from({ length: 20 }, (_, i) => row(i + 1)));
    assert.equal(s.length, SKY_MOST + 1);
    assert.deepEqual(s.slice(0, 3).map((x) => x.name), ['node 1', 'node 2', 'node 3']);
    assert.equal(s[SKY_MOST - 1].name, 'node 20');
    assert.equal(s[SKY_MOST].sub, 'place no. 21 is open');
  });

  it('writes the names of the nodes that answer before those of the ones that do not, where there is no room for all', () => {
    const s = sky([row(1, { live: false }), row(2), row(3), row(4, { live: false }), row(5)], new Set(['address-3']));
    assert.deepEqual(byRoom(s).map((x) => x.name), ['Yours', 'node 2', 'node 5', 'node 1', 'node 3', 'node 4']);
    assert.deepEqual([s[2].live, s[2].sub], [false, 'its model is not answering'], 'one whose model turns everybody away is no light either');
    assert.deepEqual(cardLines([row(1), row(2)], new Set(['address-1'])).map((l) => l.name), ['node 2', 'Yours']);
    assert.match(readFileSync(new URL('../../web/src/components/Orrery.tsx', import.meta.url), 'utf8'), /\{byRoom\(seated\.current\)\.map\(\(p\) => \(/);
  });

  it('is one click from the home page', () => {
    const home = readFileSync(new URL('../../web/src/app/page.tsx', import.meta.url), 'utf8');
    const hero = home.slice(home.indexOf('className="hero'), home.indexOf('className="facts'));
    assert.match(hero, /href="\/run"[^>]*>(<i[^>]*\/>)?\{offer \? <span>Run a node<span [^>]*> by .+<\/span>, get up to .+<\/span> : 'Run a node, /, 'whatever the week offers, it says Run a node');
  });
});

describe('the card a link to /run shows', () => {
  const paid = Date.UTC(2026, 11, 22, 7, 52, 37);

  it('puts the nodes other people run first, the newest on top, then the team\u2019s, then the open place', () => {
    const c = cardLines([
      row(1, { team: true, registeredAt: 1, lastPaidAt: paid }),
      row(2, { live: false, registeredAt: 2 }),
      row(3, { registeredAt: 3, lastPaidAt: paid }),
      row(4, { registeredAt: 4, demoUnits: '12' }),
    ]);
    assert.deepEqual(c.map((l) => [l.name, l.sub]), [
      ['node 4', 'paid by the demo'],
      ['node 3', 'last paid Dec 22'],
      ['node 1', 'run by the team'],
      ['Yours', 'place no. 5 is open'],
    ]);
    assert.equal(c.at(-1)?.open, true);
  });

  it('never claims a payment a node has not had, and says which model is up instead', () => {
    assert.equal(cardLines([row(1, { demoUnits: '0' })])[0].sub, 'llama-3.3-70b');
    assert.equal(cardLines([row(1, { demoUnits: null })])[0].sub, 'llama-3.3-70b');
  });

  it('keeps the open place whatever the list holds, and when there is no list yet', () => {
    const many = cardLines(Array.from({ length: 20 }, (_, i) => row(i + 1, { registeredAt: i })));
    assert.equal(many.length, CARD_MOST + 1);
    assert.equal(many[0].name, 'node 20');
    assert.equal(many.at(-1)?.sub, 'place no. 21 is open');
    assert.deepEqual(cardLines([]).map((l) => l.sub), ['the next place is open']);
  });

  it('is drawn when asked for and not while the site is built, for both kinds of link', () => {
    for (const f of ['opengraph-image.tsx', 'twitter-image.tsx']) {
      const src = readFileSync(new URL(`../../web/src/app/run/${f}`, import.meta.url), 'utf8');
      assert.match(src, /^export const dynamic = 'force-dynamic';$/m, f);
    }
  });

  it('writes the time of a payout in UTC to the minute', () => {
    assert.equal(paidWhen(paid), 'Dec 22, 07:52 UTC');
    assert.equal(paidWhen(Date.UTC(2026, 11, 23, 0, 5)), 'Dec 23, 00:05 UTC');
  });
});

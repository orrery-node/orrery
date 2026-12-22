import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { GenesisRow } from '../../web/src/lib/genesis-rows.ts';
import { sky, SKY_MOST } from '../../web/src/lib/sky.ts';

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

  it('is one click from the home page', () => {
    const home = readFileSync(new URL('../../web/src/app/page.tsx', import.meta.url), 'utf8');
    const hero = home.slice(home.indexOf('className="hero'), home.indexOf('className="facts'));
    assert.match(hero, /href="\/run"[^>]*>[^<]*(<i[^>]*\/>)?\s*Run a node/);
  });
});

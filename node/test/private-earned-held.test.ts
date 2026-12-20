import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { SEALED_ROW, sealedEarnedLines } from '../src/provider/sealed-books.ts';
import { EARNED_HELD_NOTE, EARNED_HELD_SAYS } from '../../web/src/lib/private-earned.ts';

// The private inference page shows, under what sealed prompts earn, what a node with a $OREY holder price says next.
// The two lines are held here to the node's own words for the rehearsal's numbers: Cinder Vault, one sealed answer
// billed $0.000004 at 35% off, $0.000002 under its list.
describe('the private inference page on the holder price inside the seal', () => {
  it("says what the node says for Cinder Vault's numbers, word for word", () => {
    const row = (key: string, answers: number, units: bigint) => ({ key, answers, inputTokens: 10, outputTokens: 16, units, cacheKept: 0 });
    const said = sealedEarnedLines({
      name: 'Cinder Vault', since: '24h', inEnclave: true, rows: [row(SEALED_ROW, 1, 4n)], total: row('total', 1, 4n), recordedFrom: 1,
      held: { answers: 1, units: 2n, offs: [3_500] },
    });
    assert.equal(said.length, 2);
    assert.equal(EARNED_HELD_SAYS, said.join('\n'));
  });

  it('names the node, the wallet and the price it came from', () => {
    assert.match(EARNED_HELD_NOTE, /Cinder Vault after one :private request from a wallet holding 1% of the supply/);
    assert.match(EARNED_HELD_NOTE, /lists a \$OREY holder price/);
    const e2e = readFileSync(new URL('../devtools/e2e.ts', import.meta.url), 'utf8');
    assert.match(e2e, /name: 'Cinder Vault'[\s\S]{0,600}holder: \{ tiers: HOLDER_TIERS \}/);
    assert.match(e2e, /HOLDER_TIERS = \[\{ share: 10, off: 2_?000 \}, \{ share: 100, off: 3_?500 \}\]/);
  });

  it('shows them on the page under the console line', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    const at = (k: string) => page.indexOf(`{${k}}`);
    assert.ok(at('EARNED_CONSOLE') > 0 && at('EARNED_CONSOLE') < at('EARNED_HELD_NOTE') && at('EARNED_HELD_NOTE') < at('EARNED_HELD_SAYS'));
  });
});

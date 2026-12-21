import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { consolePage, travelNote } from '../src/router/console.ts';
import { traveled, traveledLine, type LoggedTrip } from '../src/spend.ts';

const now = Date.UTC(2026, 11, 21, 21, 0, 0);
const t = (x: Partial<LoggedTrip>): LoggedTrip => ({ at: now - 60_000, model: 'deepseek-v3', provider: 'P', providerName: 'Ironbridge Compute', inputTokens: 12, outputTokens: 8, cost: '0.000010', ...x });
const spendOf = (trips: LoggedTrip[]) => {
  const way = traveled(trips, 86_400_000, now);
  return { total: { answers: trips.length }, traveled: { ...way, line: traveledLine(way) } };
};

describe('the router console under the last 24 hours, by model', () => {
  it('says how those answers traveled: the line orrery spend prints, as /orrery/spend gives it', () => {
    const sp = spendOf([
      t({ seal: 'enclave', sealed: true, inside: true, path: 'direct' }),
      t({ seal: 'wire', wire: true, inside: true, path: 'relay' }),
      t({ seal: 'wire', wire: true, path: 'direct', withheld: ['user'] }),
    ]);
    assert.equal(travelNote(sp), 'How these 3 answers traveled: 3 sealed (1 to an enclave, 2 to the node\u2019s own key), 2 with the payment inside the seal \u00b7 1 through your proxy or a peer\u2019s relay, 2 straight from this computer \u00b7 client IDs dropped from 1 \u00b7 the log holds token counts and prices, never a prompt or an answer.');
  });

  it('says nothing when no answer in the window has its way logged, or the router gave no such line', () => {
    assert.equal(travelNote(spendOf([t({}), t({})])), '');
    assert.equal(travelNote(spendOf([])), '');
    assert.equal(travelNote({}), '');
    assert.equal(travelNote({ traveled: null }), '');
    assert.equal(travelNote(null), '');
  });

  it('the page has the line under the table and the code that writes it, and the inlined copy runs on its own', () => {
    const html = consolePage();
    const table = html.indexOf('<tbody id="spend">');
    assert.ok(table > 0 && html.indexOf('id="spendway"') > table, 'under the table of the last 24 hours');
    assert.ok(html.includes("const way=travelNote(sp),we=document.getElementById('spendway');we.textContent=way;we.hidden=!way;"), 'the tick writes it from /orrery/spend');
    const at = html.indexOf('const travelNote=') + 'const travelNote='.length;
    assert.ok(at > 'const travelNote='.length, 'inlined');
    const src = html.slice(at, html.indexOf(';\nconst ', at));
    const sp = spendOf([t({ seal: 'wire', wire: true, inside: true, path: 'direct' })]);
    assert.equal(runInNewContext(`(${src})(sp)`, { sp }), travelNote(sp));
    assert.equal(runInNewContext(`(${src})(sp)`, { sp: {} }), '');
  });
});

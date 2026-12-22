import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OUTSIDE_QUIET_MS, OutsideGap, outsideNotice, outsideSentence, reachLine, reachSentence } from '../src/provider/reach.ts';
import { noticeSentence } from '../src/provider/payouts.ts';

const URL_ = 'https://gpu.example.org';
const MIN = 60_000;

describe('a node that routers stop checking', () => {
  it('says nothing before the first check from outside, however long that takes', () => {
    const g = new OutsideGap();
    assert.equal(g.tick(0), null);
    assert.equal(g.tick(90 * MIN), null);
  });

  it('gives the change once when checks stop for ten minutes, and once when they are back', () => {
    const g = new OutsideGap();
    assert.equal(g.seen(0), null);
    assert.equal(g.seen(30_000), null);
    assert.equal(g.tick(30_000 + OUTSIDE_QUIET_MS - 1), null);
    assert.deepEqual(g.tick(30_000 + OUTSIDE_QUIET_MS), { state: 'quiet', at: 630_000, gapMs: 600_000 });
    assert.equal(g.tick(40 * MIN), null);
    assert.deepEqual(g.seen(43 * MIN + 30_000), { state: 'back', at: 43 * MIN + 30_000, gapMs: 43 * MIN });
    assert.equal(g.seen(44 * MIN), null);
    assert.equal(g.tick(54 * MIN)?.state, 'quiet');
  });

  it('is not set off by a router that restarts', () => {
    const g = new OutsideGap();
    g.seen(0);
    for (let m = 1; m < 6; m++) assert.equal(g.tick(m * MIN), null);
    assert.equal(g.seen(6 * MIN), null);
  });

  it('names the address, both reasons it can be, and the way on', () => {
    assert.equal(outsideSentence({ state: 'quiet', at: 0, gapMs: 10 * MIN }, URL_),
      'nothing outside this computer has checked this node for 10 min. Routers that know it check every 30 s, so either https://gpu.example.org no longer reaches it, and no requests come until it does, or no router is running: orrery provider check says which. If the address changed, set publicUrl and run orrery provider register again');
    assert.equal(outsideSentence({ state: 'back', at: 0, gapMs: 43 * MIN }, URL_), 'checked from outside again after 43 min without: routers reach this node');
    assert.match(outsideSentence({ state: 'back', at: 0, gapMs: 9 * 60 * MIN }, URL_), /after 9 h without/);
    assert.match(outsideSentence({ state: 'back', at: 0, gapMs: 3 * 24 * 60 * MIN }, URL_), /after 3 days without/);
  });

  it('puts the node\u2019s name and the change in the webhook, where Slack and Discord read it', () => {
    const c = { state: 'quiet' as const, at: Date.parse('2026-12-22T06:00:00Z'), gapMs: 10 * MIN };
    const n = outsideNotice('Halo', 'said', c);
    assert.deepEqual(n, { text: 'Halo: said', content: 'Halo: said', outside: { node: 'Halo', state: 'quiet', at: '2026-12-22T06:00:00.000Z', minutes: 10 } });
    assert.equal(noticeSentence('hooks.slack.com', { at: 0, what: 'outside', status: 200 }, 5 * MIN), 'to hooks.slack.com; the last, a notice about its address 5 min ago, got through (HTTP 200)');
  });

  it('does not say routers can reach the node in the status or the console once they have stopped', () => {
    const now = 10_000_000;
    const r = { lastHour: 20, lastAt: now - 43 * MIN, upMs: 7_200_000 };
    assert.equal(reachLine(r, 'provider.json', now), '  checked from outside  not for 43 min (20 times in the last hour). A router that knows this node asks every 30 s, so either its address no longer reaches it or none is running: orrery provider check --config provider.json');
    assert.equal(reachSentence(r, now), 'Not checked from outside this computer for 43 min. A router that knows this node asks every 30 s, so either its address no longer reaches it or none is running: orrery provider check says which.');
    const src = reachSentence.toString();
    assert.ok(!src.includes('OUTSIDE_QUIET_MS') && src.includes(String(OUTSIDE_QUIET_MS)) || /6e5/.test(src), 'the console\u2019s copy carries the same ten minutes');
  });

  it('says it on /run and in the docs as the node does', () => {
    const run = readFileSync(new URL('../../web/src/app/run/page.tsx', import.meta.url), 'utf8');
    assert.match(run, /stays the same/);
    assert.match(run, /Slack or Discord/);
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    assert.match(docs, /<code>outside<\/code>/);
  });
});

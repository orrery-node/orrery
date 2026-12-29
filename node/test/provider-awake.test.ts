import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AWAKE_FOR_MS, keepAwake, SLEEP_LOOK_MS, SleepGap, SLEPT_MS, sleptLine, sleptNotice, sleptSentence, sleptSpan } from '../src/provider/awake.ts';
import { OUTSIDE_QUIET_MS, OutsideGap, ReadGap, READS_QUIET_AFTER_MS } from '../src/provider/reach.ts';
import { noticeSentence } from '../src/provider/payouts.ts';

const MIN = 60_000;
const at = (iso: string) => Date.parse(iso);

describe('a Mac stays awake while its node runs', () => {
  const started: { command: string; args: string[]; unref: number; heard: string[] }[] = [];
  const start = (command: string, args: string[]) => {
    const s = { command, args, unref: 0, heard: [] as string[] };
    started.push(s);
    return { on: (event: 'error') => s.heard.push(event), unref: () => void (s.unref += 1) };
  };

  it('holds off sleep with macOS\u2019s own command, for this process only, and says how to turn it off', () => {
    started.length = 0;
    const line = keepAwake(undefined, { platform: 'darwin', pid: 4321, start });
    assert.deepEqual(started, [{ command: '/usr/bin/caffeinate', args: ['-i', '-w', '4321'], unref: 1, heard: ['error'] }]);
    assert.equal(line, 'keeping this Mac awake while the node runs ("keepAwake": false in provider.json turns that off). Closing a laptop\u2019s lid still puts it to sleep');
  });

  it('starts nothing when provider.json turns it off, or on another system', () => {
    started.length = 0;
    assert.equal(keepAwake(false, { platform: 'darwin', pid: 1, start }), null);
    assert.equal(keepAwake(undefined, { platform: 'linux', pid: 1, start }), null);
    assert.equal(keepAwake(true, { platform: 'win32', pid: 1, start }), null);
    assert.equal(started.length, 0);
  });

  it('claims nothing when the command could not be started', () => {
    assert.equal(keepAwake(true, { platform: 'darwin', pid: 1, start: () => { throw new Error('ENOENT'); } }), null);
  });

  it('is done once the node is listening, not by a second start that finds the port taken', () => {
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    const listen = cli.indexOf('await node.listen();'), awake = cli.indexOf('keepAwake(cfg.keepAwake)');
    assert.ok(listen > 0 && awake > listen, 'after the node has its port');
    assert.equal(cli.split('keepAwake(cfg.keepAwake)').length, 2);
  });
});

describe('a node whose computer was asleep', () => {
  const looks = (g: SleepGap, from: number, to: number) => {
    const out = [];
    for (let t = from; t <= to; t += SLEEP_LOOK_MS) out.push(g.look(t));
    return out;
  };

  it('says nothing while its clock moves as it should, or misses a look or two', () => {
    const g = new SleepGap();
    assert.ok(looks(g, 0, 60 * MIN).every((l) => l.missed === 0 && l.slept === null));
    assert.deepEqual(g.look(60 * MIN + SLEPT_MS - 1), { missed: 0, slept: null });
    assert.ok(looks(g, 62 * MIN, 70 * MIN).every((l) => l.slept === null));
  });

  it('gives a sleep once, when the computer has stayed awake for two minutes', () => {
    const g = new SleepGap();
    looks(g, 0, MIN);
    assert.deepEqual(g.look(43 * MIN), { missed: 42 * MIN, slept: null });
    assert.equal(g.look(43 * MIN + 45_000).slept, null);
    assert.deepEqual(g.look(43 * MIN + AWAKE_FOR_MS).slept, { from: MIN, to: 43 * MIN, ms: 42 * MIN });
    assert.ok(looks(g, 45 * MIN, 90 * MIN).every((l) => l.slept === null));
  });

  it('makes one line of a night in which the computer woke for a moment again and again', () => {
    const g = new SleepGap(), said = [];
    let t = at('2026-12-22T23:00:00Z');
    g.look(t);
    for (let i = 0; i < 28; i++) {
      t += 15 * MIN;
      said.push(g.look(t).slept);
      t += 45_000;
      said.push(g.look(t).slept);
    }
    const morning = t;
    for (let i = 0; i < 20; i++) said.push(g.look((t += SLEEP_LOOK_MS)).slept);
    const [s, ...more] = said.filter((x) => x !== null);
    assert.equal(more.length, 0);
    assert.equal(s!.from, at('2026-12-22T23:00:00Z'));
    assert.equal(s!.to, morning - 45_000);
    assert.equal(s!.ms, 28 * 15 * MIN);
  });

  it('is not misled by a clock set back', () => {
    const g = new SleepGap();
    g.look(100 * MIN);
    assert.deepEqual(g.look(40 * MIN), { missed: 0, slept: null });
    assert.deepEqual(g.look(40 * MIN + SLEEP_LOOK_MS), { missed: 0, slept: null });
  });

  it('does not take the time asleep for routers staying away, and still says when they do', () => {
    const o = new OutsideGap();
    o.seen(0);
    o.slept(8 * 60 * MIN);
    assert.equal(o.tick(8 * 60 * MIN + MIN), null);
    assert.equal(o.tick(8 * 60 * MIN + OUTSIDE_QUIET_MS)?.state, 'quiet');
    const quietAlready = new OutsideGap();
    quietAlready.seen(0);
    quietAlready.tick(OUTSIDE_QUIET_MS);
    quietAlready.slept(60 * MIN);
    assert.deepEqual(quietAlready.seen(90 * MIN), { state: 'back', at: 90 * MIN, gapMs: 90 * MIN });
    const r = new ReadGap();
    r.seen(0);
    r.slept(60 * MIN);
    assert.equal(r.tick(60 * MIN + READS_QUIET_AFTER_MS), null);
    assert.match(r.tick(60 * MIN + READS_QUIET_AFTER_MS + 1)!, /^no router has read this node's hardware report for /);
  });

  const one = { from: at('2026-12-22T23:04:00Z'), to: at('2026-12-23T06:11:00Z'), ms: 427 * MIN };

  it('says how long and when, with what of it was sleep when it woke in between, and the dates for a day or more', () => {
    assert.equal(sleptSpan(one), '7 h 7 min, from 23:04 to 06:11 UTC');
    assert.equal(sleptSpan({ ...one, ms: 360 * MIN }), '6 h, between 23:04 and 06:11 UTC');
    assert.equal(sleptSpan({ from: 0, to: 12 * MIN, ms: 12 * MIN }), '12 min, from 00:00 to 00:12 UTC');
    assert.equal(sleptSpan({ from: at('2026-12-22T09:00:00Z'), to: at('2026-12-25T10:00:00Z'), ms: 73 * 60 * MIN }), '3 days, from 2026-12-22 09:00 to 2026-12-25 10:00 UTC');
  });

  it('tells a Mac\u2019s operator about the lid and anyone else about the power settings', () => {
    assert.equal(sleptSentence(one, 'darwin'), 'this computer was asleep or paused for 7 h 7 min, from 23:04 to 06:11 UTC, and routers could not reach this node then. It is back, and they ask again as soon as their next check passes. A Mac sleeps when its lid is closed, or when the node runs with "keepAwake": false: leave it open and plugged in to be asked around the clock');
    assert.match(sleptSentence(one, 'linux'), /Turn off sleep in its power settings to be asked around the clock$/);
  });

  it('puts the times in the webhook as data, and names that notice in provider status', () => {
    assert.deepEqual(sleptNotice('Halo', 'said', one), { text: 'Halo: said', content: 'Halo: said', asleep: { node: 'Halo', from: '2026-12-22T23:04:00.000Z', to: '2026-12-23T06:11:00.000Z', minutes: 427 } });
    assert.equal(noticeSentence('hooks.slack.com', { at: 0, what: 'asleep', status: 200 }, 5 * MIN), 'to hooks.slack.com; the last, a notice that its computer had been asleep 5 min ago, got through (HTTP 200)');
    assert.equal(sleptLine(one), '  last asleep           7 h 7 min, from 23:04 to 06:11 UTC: routers could not reach this node then');
  });

  it('is on /run and in the docs under the names the node uses', () => {
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    assert.match(docs, /<code>keepAwake<\/code><\/td><td>on unless <code>false<\/code>/);
    assert.match(docs, /\(as <code>asleep<\/code>\)/);
    assert.match(readFileSync(new URL('../../web/src/app/run/page.tsx', import.meta.url), 'utf8'), /A Mac stays awake for as long as its node runs/);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clockOffsetMs, passClockLine, peersOffsetMs } from '../src/router/clock.ts';

describe('how far this router\'s clock is from its peers\'', () => {
  it('reads it from the Date header, against the middle of the wait', () => {
    const at = Date.parse('Wed, 02 Dec 2026 11:00:00 GMT');
    assert.equal(clockOffsetMs('Wed, 02 Dec 2026 11:00:00 GMT', at - 100, at + 100), 500);
    assert.equal(clockOffsetMs('Wed, 02 Dec 2026 11:03:00 GMT', at - 100, at + 100), 180_500);
    assert.equal(clockOffsetMs(null, at, at), null);
    assert.equal(clockOffsetMs('not a date', at, at), null);
  });
  it('takes the middle of the peers, so one wrong peer does not speak for all', () => {
    assert.equal(peersOffsetMs([]), null);
    assert.equal(peersOffsetMs([400, -3_600_000, 600]), 400);
    assert.equal(peersOffsetMs([100, 300]), 200);
  });
});

describe('the line about a clock too far off for a $OREY pass', () => {
  it('names a clock past the two minutes, and one near them', () => {
    assert.equal(passClockLine(180_500, 2, true), "This computer's clock is 3 min behind 2 peer routers, past the two minutes a $OREY pass is good for: their relays and room maps turn this wallet away as a non-holder. Set the clock right (automatic time) to show the pass again.");
    assert.equal(passClockLine(-75_000, 1, true), "This computer's clock is 75 s ahead of the peer router, near the two minutes a $OREY pass is good for: set the clock right (automatic time) before their relays and room maps turn this wallet away.");
  });
  it('says nothing for a close clock, no peers, or a wallet with no pass to show', () => {
    assert.equal(passClockLine(900, 3, true), null);
    assert.equal(passClockLine(null, 0, true), null);
    assert.equal(passClockLine(180_000, 0, true), null);
    assert.equal(passClockLine(180_000, 2, false), null);
  });
});

describe('the console beside a peer whose clock is too far off for a $OREY pass', () => {
  it('says that router takes no pass from this wallet', async () => {
    const { peerClockCap } = await import('../src/router/console.ts');
    assert.equal(peerClockCap({ clockMs: 180_500 }, true), ' <span class=cap>its clock is 3 min ahead of this computer\u2019s: it takes no $OREY pass from this wallet</span>');
    assert.equal(peerClockCap({ clockMs: -7_200_000 }, true), ' <span class=cap>its clock is 2 h behind this computer\u2019s: it takes no $OREY pass from this wallet</span>');
  });
  it('says nothing for a close clock, an unknown one, or a wallet with no pass', async () => {
    const { peerClockCap } = await import('../src/router/console.ts');
    assert.equal(peerClockCap({ clockMs: 90_000 }, true), '');
    assert.equal(peerClockCap({}, true), '');
    assert.equal(peerClockCap({ clockMs: 180_500 }, false), '');
  });
});

describe('the MCP status tool on a clock too far off for a $OREY pass', () => {
  it('passes the router\'s line on to the agent, and says nothing for a close clock', async () => {
    const { holderPassText } = await import('../src/mcp.ts');
    assert.equal(holderPassText({ clock: { line: 'This computer\'s clock is 3 min behind the peer router.' } }), '$OREY pass: This computer\'s clock is 3 min behind the peer router.');
    assert.equal(holderPassText({ clock: { line: null } }), '');
    assert.equal(holderPassText({ clock: null }), '');
    assert.equal(holderPassText(null), '');
  });
});

describe('orrery peers on a peer whose clock is too far off for a $OREY pass', () => {
  it('says that router takes no pass from here', async () => {
    const { peerClockNote } = await import('../src/doctor.ts');
    assert.equal(peerClockNote(180_500), '; its clock is 3 min ahead of this computer\u2019s, so it takes no $OREY pass from here');
    assert.equal(peerClockNote(-7_200_000), '; its clock is 2 h behind this computer\u2019s, so it takes no $OREY pass from here');
    assert.equal(peerClockNote(60_000), '');
    assert.equal(peerClockNote(undefined), '');
  });
});

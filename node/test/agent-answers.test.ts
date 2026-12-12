import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AgentBook, parseAgentCaps } from '../src/router/agents.ts';
import { appendTrip } from '../src/spend.ts';

const trip = (at: number, cost: string, agent?: string) => ({ at, model: 'm', provider: 'p', providerName: 'P', inputTokens: 1, outputTokens: 1, cost, ...(agent ? { agent } : {}) });

describe('the answers each agent got today', () => {
  it('counts today\'s answers per agent from the log of answers, beside the spend, and leaves out yesterday and answers that named no agent', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'orrery-agent-answers-')), 'trips.jsonl');
    const now = Date.parse('2026-12-12T10:30:00Z');
    appendTrip(log, trip(Date.parse('2026-12-11T23:59:59Z'), '0.400000', 'researcher'));
    appendTrip(log, trip(Date.parse('2026-12-12T00:00:01Z'), '0.000010', 'researcher'));
    appendTrip(log, trip(Date.parse('2026-12-12T03:00:00Z'), '0.000020', 'researcher'));
    appendTrip(log, trip(Date.parse('2026-12-12T04:00:00Z'), '0.000005', 'coder'));
    appendTrip(log, trip(Date.parse('2026-12-12T05:00:00Z'), '0.000005'));
    const book = new AgentBook(parseAgentCaps('researcher=0.50, inbox=1'), log);
    assert.deepEqual(book.list(now).map((a) => [a.name, a.spent, a.answers]), [['coder', 5n, 1], ['inbox', 0n, 0], ['researcher', 30n, 2]]);
  });

  it('adds one for each answer the router pays for, a free one too, and a restart reads the same count back from the log', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'orrery-agent-answers-')), 'trips.jsonl');
    const now = Date.parse('2026-12-12T10:30:00Z');
    const book = new AgentBook(new Map(), log);
    for (const [cost, units] of [['0.000012', 12n], ['0.000000', 0n], ['0.000003', 3n]] as const) {
      book.spend('scout', units, now);
      appendTrip(log, trip(now, cost, 'scout'));
    }
    assert.deepEqual(book.list(now).map((a) => [a.name, a.spent, a.answers]), [['scout', 15n, 3]]);
    assert.deepEqual(new AgentBook(new Map(), log).list(now).map((a) => [a.name, a.spent, a.answers]), [['scout', 15n, 3]]);
  });

  it('starts again from none at 00:00 UTC', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'orrery-agent-answers-')), 'trips.jsonl');
    const book = new AgentBook(parseAgentCaps('researcher=0.50'), log);
    const late = Date.parse('2026-12-12T23:59:00Z');
    book.spend('researcher', 10n, late);
    appendTrip(log, trip(late, '0.000010', 'researcher'));
    assert.equal(book.list(late)[0].answers, 1);
    assert.deepEqual(book.list(Date.parse('2026-12-13T00:00:01Z')).map((a) => [a.name, a.spent, a.answers]), [['researcher', 0n, 0]]);
  });

  it('reaches /orrery/status as answers for each agent and the console\'s table of agents as a column after spent', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /spent: usd\(a\.spent\), answers: a\.answers, left:/);
    const consoleSrc = readFileSync(new URL('../src/router/console.ts', import.meta.url), 'utf8');
    assert.match(consoleSrc, /<th>spent<\/th><th>answers<\/th><th>left<\/th>/);
    assert.match(consoleSrc, /esc\(a\.spent\)\+'<\/td><td>'\+esc\(a\.answers\?\?0\)\+'<\/td><td>'\+\(a\.left===null/);
  });
});

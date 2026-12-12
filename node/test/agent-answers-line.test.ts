import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handle } from '../src/mcp.ts';
import { agentAnswersLine } from '../src/router/agents.ts';

type Reply = { ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> };
const reply = (body: unknown): Reply => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const agent = (name: string, answers?: number) => ({ name, cap: null, spent: '0.000001', left: null, ...(answers === undefined ? {} : { answers }) });

describe('the answers the agents got today, in one line', () => {
  it('counts them across the agents that got any, busiest first and by name when two got as many', () => {
    assert.equal(agentAnswersLine([agent('coder', 1), agent('writer', 4), agent('vault', 1), agent('researcher', 3), agent('archivist', 0), agent('auditor', 2), agent('inbox', 2), agent('scout', 2)]),
      '15 answers today (UTC) across 7 agents: writer 4, researcher 3, auditor 2, inbox 2, scout 2, coder 1, vault 1');
    assert.equal(agentAnswersLine([agent('writer', 1), agent('coder', 0)]), '1 answer today (UTC) across 1 agent: writer 1');
  });

  it('says nothing when no agent got an answer, or the router gives no count', () => {
    assert.equal(agentAnswersLine([]), null);
    assert.equal(agentAnswersLine([agent('coder', 0), agent('writer', 0)]), null);
    assert.equal(agentAnswersLine([agent('coder'), agent('writer')]), null);
  });

  it('closes the agents in the status tool of orrery mcp, and is left out for a router that gives no count', async () => {
    const st = (agents: unknown[]) => ({ spentToday: '0.000040', channels: [], providers: [], agents });
    const status = async (agents: unknown[]) => ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://r', (async (url: string) => (url.endsWith('/orrery/status') ? reply(st(agents)) : reply({}))) as never, '0', 'researcher')) as { result: { content: { text: string }[] } }).result.content[0].text;
    assert.match(await status([agent('coder', 1), agent('researcher', 3)]), /\nagents, today \(UTC\):\nresearcher \(this one\): \$0\.000001 spent today, no limit\ncoder: \$0\.000001 spent today, no limit\n4 answers today \(UTC\) across 2 agents: researcher 3, coder 1$/);
    assert.match(await status([agent('coder'), agent('researcher')]), /\ncoder: \$0\.000001 spent today, no limit$/);
  });

  it('is a line of orrery doctor after each agent\'s day', () => {
    const doctor = readFileSync(new URL('../src/doctor.ts', import.meta.url), 'utf8');
    assert.match(doctor, /out\.push\(\{ ok: null, what: ' {2}agent', detail: agentDayLine\(a\) \}\);\n {2}const agentAnswers = agentAnswersLine\(status\?\.agents \?\? \[\]\);\n {2}if \(agentAnswers\) out\.push\(\{ ok: null, what: ' {2}agent answers', detail: agentAnswers \}\);/);
  });
});

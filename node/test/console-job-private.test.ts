import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobRows } from '../src/router/console.ts';
import { handle } from '../src/mcp.ts';

const job = { name: 'claude-repo-1213', budget: '0.050000', spent: '0.000004', left: '0.049996', answers: 1, sealed: 1 };
const TAG = ' <span class=privtag title="every answer of this job goes sealed to an enclave this router verified, or is refused">private</span>';

test('a job kept private carries a private tag next to its name in the console’s Jobs table, and a plain job none', () => {
  assert.ok(jobRows([{ ...job, private: true }]).startsWith('<tr><td>claude-repo-1213' + TAG + '</td><td class=go>$0.000004 of $0.050000</td>'));
  assert.ok(jobRows([job]).startsWith('<tr><td>claude-repo-1213</td><td class=go>$'));
  assert.ok(!jobRows([{ ...job, private: 'yes' as unknown as boolean }]).includes('privtag'));
  assert.ok(jobRows([{ ...job, name: '<b>x</b>', private: true }]).startsWith('<tr><td>&lt;b&gt;x&lt;/b&gt;' + TAG + '</td>'));
});

test('the status tool of orrery mcp says a job is private, after what it spent and how many answers went sealed', async () => {
  const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://r', (async (url: string) => {
    if (url.endsWith('/orrery/status')) return reply({ spentToday: '0.000004', channels: [], providers: [] });
    if (url.endsWith('/orrery/tasks')) return reply({ tasks: [{ ...job, private: true }, { name: 'docs', budget: '0.010000', spent: '0.000000', left: '0.010000', answers: 0 }] });
    return reply({ rows: [] });
  }) as never, '0')) as { result: { content: { text: string }[] } };
  assert.match(out.result.content[0].text, /\ntasks:\nclaude-repo-1213: \$0\.000004 of \$0\.050000 spent, \$0\.049996 left, 1 answer, 1 of them sealed to an enclave this router verified; private, so a step no verified enclave can answer is refused\ndocs: \$0\.000000 of \$0\.010000 spent, \$0\.010000 left, 0 answers/);
});

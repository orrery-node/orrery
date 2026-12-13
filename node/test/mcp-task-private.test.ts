import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../src/mcp.ts';

type Sent = { url: string; headers: Record<string, string> };
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => ({ ok: status < 400, status, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, json: async () => body });
const run = async (name: string, args: Record<string, unknown>, answer: () => ReturnType<typeof reply>) => {
  const sent: Sent[] = [];
  const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, 'http://r', (async (url: string, init?: { headers?: Record<string, string> }) => {
    sent.push({ url, headers: init?.headers ?? {} });
    return answer();
  }) as never, '0')) as { result: { content: { text: string }[]; isError?: boolean } };
  return { sent, text: out.result.content[0].text, isError: out.result.isError === true };
};
const sealedHeaders = { 'x-orrery-provider': 'Vau1t', 'x-orrery-cost': '0.000020', 'x-orrery-task-spent': '0.000020', 'x-orrery-task-left': '0.009980', 'x-orrery-task-private': '1' };

test('ask with task_private marks the task private on the router, and the line under the answer says the task is private', async () => {
  const r = await run('ask', { model: 'qwen3-32b', prompt: 'hi', task: 'audit-7', task_budget: 0.01, task_private: true }, () => reply({ choices: [{ message: { content: 'Hello.' } }] }, 200, sealedHeaders));
  assert.equal(r.sent.length, 1);
  assert.equal(r.sent[0].headers['x-orrery-task'], 'audit-7');
  assert.equal(r.sent[0].headers['x-orrery-task-private'], '1');
  assert.match(r.text, /\n— task audit-7 \(private\): \$0\.000020 spent, \$0\.009980 left/);
});

test('a later call without the flag sends no mark of its own, and still says the task is private when the router keeps it so', async () => {
  const r = await run('ask', { model: 'qwen3-32b', prompt: 'hi', task: 'audit-7' }, () => reply({ choices: [{ message: { content: 'Hello.' } }] }, 200, sealedHeaders));
  assert.equal(r.sent[0].headers['x-orrery-task-private'], undefined);
  assert.match(r.text, /\n— task audit-7 \(private\): /);
  const plain = await run('ask', { model: 'qwen3-32b', prompt: 'hi', task: 'notes' }, () => reply({ choices: [{ message: { content: 'Hello.' } }] }, 200, { 'x-orrery-task-spent': '0.000010', 'x-orrery-task-left': '0.000990' }));
  assert.match(plain.text, /\n— task notes: \$0\.000010 spent, \$0\.000990 left/);
});

test('task_private without a task is refused before anything is sent, by every tool that takes it', async () => {
  for (const [name, args] of [['ask', { model: 'm', prompt: 'hi' }], ['embed', { model: 'bge-m3', input: 'hi' }], ['rerank', { model: 'bge-reranker', query: 'q', documents: ['a'] }], ['image', { model: 'flux', prompt: 'p' }]] as const) {
    const r = await run(name, { ...args, task_private: true }, () => reply({}));
    assert.equal(r.isError, true, name);
    assert.equal(r.sent.length, 0, name);
    assert.equal(r.text, 'task_private keeps a named job private: give the call a task too, e.g. task: "audit-7"; nothing was sent', name);
  }
});

test('embed sends the mark with its task too, and the four tools list task_private', async () => {
  const r = await run('embed', { model: 'bge-m3', input: 'hi', task: 'audit-7', task_private: true }, () => reply({ data: [{ embedding: [0.1] }] }, 200, sealedHeaders));
  assert.equal(r.sent[0].headers['x-orrery-task-private'], '1');
  const list = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'http://r', (async () => reply({})) as never, '0')) as { result: { tools: { name: string; inputSchema: { properties: Record<string, unknown> } }[] } };
  for (const n of ['ask', 'embed', 'rerank', 'image']) assert.ok('task_private' in (list.result.tools.find((t) => t.name === n)?.inputSchema.properties ?? {}), n);
});

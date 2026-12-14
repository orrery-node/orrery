import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../src/mcp.ts';
import { receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const enclave = { kind: 'Intel TDX + NVIDIA CC', image: '32634f5dadd915411ed3c3fd2977fb34', verdict: 'TDX quote checked against Intel roots' };
const row = (at: number) => ({ at, model: 'gpt-oss-120b', node: 'Vault Nine', enclave });

type Served = { since: string; task?: string; answers: number; rows: ReturnType<typeof row>[] };

/** A router that serves `served` at /orrery/sealed and records the URLs asked. */
function router(served: Served | null, status = 200) {
  const asked: string[] = [];
  const fetchFn = async (url: string) => {
    asked.push(url);
    return { ok: status === 200, status, headers: { get: () => null }, json: async () => served, body: null, text: async () => '' };
  };
  return { asked, fetchFn };
}

const call = async (args: Record<string, unknown>, fetchFn: unknown) =>
  ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sealed', arguments: args } }, 'http://r', fetchFn as never, '0', null)) as { result: { content: { text: string }[]; isError?: boolean } }).result;

test('orrery mcp lists a sealed tool that takes since, task and csv', async () => {
  const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'http://r', (async () => ({})) as never, '0')) as { result: { tools: { name: string; inputSchema: { properties: Record<string, unknown>; required?: string[] } }[] } };
  const t = out.result.tools.find((x) => x.name === 'sealed');
  assert.ok(t);
  assert.equal(t.inputSchema.required, undefined);
  assert.deepEqual(Object.keys(t.inputSchema.properties).sort(), ['csv', 'since', 'task']);
});

test('the sealed tool asks the router for one job’s sealed answers and prints them as orrery sealed --task does, newest first', async () => {
  const { asked, fetchFn } = router({ since: '30d', task: 'docs-note', answers: 2, rows: [row(4_000), row(1_000)] });
  const out = await call({ task: 'docs-note' }, fetchFn);
  assert.equal(out.isError, undefined);
  assert.deepEqual(asked, ['http://r/orrery/sealed?since=30d&task=docs-note']);
  const lines = out.content[0].text.split('\n');
  assert.equal(lines[0], 'sealed answers of docs-note, last 30d · what this router verified before it encrypted each prompt');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith(new Date(4_000).toISOString().slice(0, 16).replace('T', ' ')));
  assert.ok(lines.slice(1).every((l) => l.includes('Vault Nine') && l.includes('Intel TDX + NVIDIA CC') && l.includes('image 32634f5dadd91541…') && l.endsWith('TDX quote checked against Intel roots')));
});

test('without a task it lists every sealed answer, over the window asked; a window it cannot read stays 30d', async () => {
  const a = router({ since: '7d', answers: 1, rows: [row(2_000)] });
  assert.equal((await call({ since: '7d' }, a.fetchFn)).content[0].text.split('\n')[0], 'sealed answers, last 7d · what this router verified before it encrypted each prompt');
  assert.deepEqual(a.asked, ['http://r/orrery/sealed?since=7d']);
  const b = router({ since: '30d', answers: 0, rows: [] });
  await call({ since: 'a while' }, b.fetchFn);
  assert.deepEqual(b.asked, ['http://r/orrery/sealed?since=30d']);
});

test('when the router served only the latest rows, the tool says how many it left out and the command that lists them all', async () => {
  const { fetchFn } = router({ since: '30d', task: 'big-job', answers: 250, rows: [row(3_000), row(2_000)] });
  const lines = (await call({ task: 'big-job' }, fetchFn)).content[0].text.split('\n');
  assert.equal(lines[lines.length - 1], 'the latest 2 of 250; orrery sealed --task big-job --since 30d lists them all');
});

test('a job with none says how an MCP client keeps one private; the router-wide message is the one orrery sealed prints', async () => {
  assert.equal((await call({ task: 'plain-job' }, router({ since: '30d', task: 'plain-job', answers: 0, rows: [] }).fetchFn)).content[0].text,
    'No sealed answers for plain-job in the last 30d. Ask its models with :private, or give the agent tool private: true, to keep a job on nodes whose enclave this router verified.');
  assert.equal((await call({}, router({ since: '30d', answers: 0, rows: [] }).fetchFn)).content[0].text,
    'No sealed answers in the last 30d. Add :private to a model name to ask only nodes whose enclave this router verified.');
});

test('a name that is not a task name is refused before the router is asked; a router without the list says to restart it', async () => {
  const bad = router({ since: '30d', answers: 0, rows: [] });
  assert.deepEqual(await call({ task: 'two words' }, bad.fetchFn), { content: [{ type: 'text', text: 'task: the name the job was sent with, letters, digits, . _ : - (at most 64)' }], isError: true });
  assert.deepEqual(bad.asked, []);
  assert.deepEqual(await call({ task: 'docs-note' }, router(null, 404).fetchFn), { content: [{ type: 'text', text: 'this router does not list its sealed answers yet: restart it on this orrery-node' }], isError: true });
  assert.equal((await call({}, router(null, 500).fetchFn)).isError, true);
});

const tdx = { kind: 'Intel TDX + NVIDIA CC', image: '0123456789abcdef0123456789abcdef', verdict: 'TDX quote checked against Intel roots' };
const rc = (o: Partial<StreamReceipt> = {}): StreamReceipt => ({ node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'gpt-oss-120b', cost: '0.000010', ttftMs: 9, ...o });
const enc = new TextEncoder();
const stream = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;

test('a private job run by the agent tool ends by naming the sealed tool for that job; a job that is not private does not', async () => {
  const agentRouter = (priv: boolean) => {
    let n = 0;
    return async (url: string, init?: { body?: string }) => {
      if (url.endsWith('/v1/models')) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: [{ id: 'gpt-oss-120b', context_length: 131072, private_providers: 1, pricing: { completion_per_million: 0.4 } }, { id: 'qwen3-32b', context_length: 32768, private_providers: 1, pricing: { completion_per_million: 0.2 } }] }), body: null, text: async () => '' };
      n++;
      const model = (JSON.parse(init!.body!) as { model: string }).model.replace(/:private$/, '');
      const words = n === 1 ? '1. [small] List what the job needs.\n2. [big] Do the work.' : `answer ${n - 1}`;
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), body: stream(chunk({ choices: [{ index: 0, delta: { content: words }, finish_reason: null }] }), chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }), receiptFrame(rc({ model, ...(priv ? { enclave: tdx } : {}) })), 'data: [DONE]\n\n'), text: async () => '' };
    };
  };
  const agent = async (args: Record<string, unknown>, fetchFn: unknown) =>
    ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'agent', arguments: args } }, 'http://r', fetchFn as never, '0', null)) as { result: { content: { text: string }[]; isError?: boolean } }).result;
  const priv = await agent({ job: 'Write a note.', task: 'docs-note', private: true, small: 'qwen3-32b' }, agentRouter(true));
  assert.equal(priv.isError, undefined);
  assert.ok(priv.content[0].text.endsWith('\n— task docs-note: the spend tool with task docs-note gives this job’s whole bill, and the sealed tool with task docs-note the enclave each of its answers ran in'));
  const plain = await agent({ job: 'Write a note.', task: 'docs-plain', small: 'qwen3-32b' }, agentRouter(false));
  assert.ok(plain.content[0].text.endsWith('\n— task docs-plain: the spend tool with task docs-plain gives this job’s whole bill'));
});

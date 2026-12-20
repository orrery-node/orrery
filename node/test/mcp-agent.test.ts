import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../src/mcp.ts';
import { receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const enc = new TextEncoder();
const body = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const said = (t: string) => [chunk({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] }), chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })];
const tdx = { kind: 'Intel TDX + NVIDIA CC', image: '0123456789abcdef0123456789abcdef', verdict: 'TDX quote checked against Intel roots' };
const rc = (o: Partial<StreamReceipt> = {}): StreamReceipt => ({ node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'gpt-oss-120b', cost: '0.000010', ttftMs: 9, ...o });

const listed = [
  { id: 'gpt-oss-120b', context_length: 131072, private_providers: 1, pricing: { completion_per_million: 0.4 } },
  { id: 'mistral-small', context_length: 32768, private_providers: 0, pricing: { completion_per_million: 0.1 } },
  { id: 'qwen3-32b', context_length: 32768, private_providers: 1, pricing: { completion_per_million: 0.2 } },
];

type Sent = { url: string; headers: Record<string, string>; body: { model: string; stream?: boolean } };

/** A router that lists `listed`, plans in three steps and answers each request with the receipt `receipt` gives it. */
function router(receipt: (n: number, model: string) => StreamReceipt | null, models = listed) {
  const sent: Sent[] = [];
  const fetchFn = async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    if (url.endsWith('/v1/models')) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: models }), body: null, text: async () => '' };
    const b = JSON.parse(init!.body!) as Sent['body'];
    sent.push({ url, headers: init!.headers ?? {}, body: b });
    const n = sent.length;
    const words = n === 1 ? '1. [small] List what the job needs.\n2. [big] Do the work.\n3. [small] Check it and sum it up.' : `answer ${n - 1}`;
    const r = receipt(n, b.model.replace(/:private$/, ''));
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), body: body(...said(words), ...(r ? [receiptFrame(r)] : []), 'data: [DONE]\n\n'), text: async () => '' };
  };
  return { sent, fetchFn };
}

const call = async (args: Record<string, unknown>, fetchFn: unknown, agent: string | null = null) =>
  ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'agent', arguments: args } }, 'http://r', fetchFn as never, '0', agent)) as { result: { content: { text: string }[]; isError?: boolean } }).result;

test('orrery mcp lists an agent tool that takes a job, and private, budget, task, small, big, enclave_image and one_enclave', async () => {
  const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'http://r', (async () => ({})) as never, '0')) as { result: { tools: { name: string; inputSchema: { properties: Record<string, unknown>; required: string[] } }[] } };
  const t = out.result.tools.find((x) => x.name === 'agent');
  assert.ok(t);
  assert.deepEqual(t.inputSchema.required, ['job']);
  assert.deepEqual(Object.keys(t.inputSchema.properties).sort(), ['big', 'budget', 'enclave_image', 'job', 'one_enclave', 'private', 'small', 'task']);
});

test('the agent tool plans the job, runs its steps under one task and budget, and returns the last answer, the plan and the receipts', async () => {
  const { sent, fetchFn } = router((n, model) => rc({ model, cost: ['0.000007', '0.000007', '0.000009', '0.000010'][n - 1] }));
  const out = await call({ job: 'Write a note.', task: 'note', budget: 0.05 }, fetchFn);
  assert.equal(out.isError, undefined);
  assert.deepEqual(sent.map((s) => s.body.model), ['gpt-oss-120b', 'mistral-small', 'gpt-oss-120b', 'mistral-small']);
  assert.ok(sent.every((s) => s.body.stream === true && s.headers['x-orrery-receipt'] === '1' && s.headers['x-orrery-task'] === 'note' && s.headers['x-orrery-task-budget'] === '0.05'));
  const t = out.content[0].text;
  assert.match(t, /^answer 3\n\n— the plan, by gpt-oss-120b on Vault Nine:\n  1\. \[small\] List what the job needs\.\n  2\. \[big\] Do the work\.\n  3\. \[small\] Check it and sum it up\.\n— receipts:\n/);
  assert.match(t, /\n  plan +Vault Nine +gpt-oss-120b +\$0\.000007\n/);
  assert.match(t, /\n  3 small +Vault Nine +mistral-small +\$0\.000010\n/);
  assert.match(t, /\n  4 paid answers from 1 node · \$0\.000033 · each paid from your wallet to the node that served it\n— task note: the spend tool with task note gives this job’s whole bill$/);
  assert.doesNotMatch(t, /sealed|enclave|stopped/);
});

test('with private: true every request is asked as <model>:private of the models a private node serves, and each receipt names its enclave', async () => {
  const { sent, fetchFn } = router((_, model) => rc({ model, enclave: tdx }));
  const out = await call({ job: 'Write a note.', task: 'note', private: true }, fetchFn);
  assert.equal(out.isError, undefined);
  assert.deepEqual(sent.map((s) => s.body.model), ['gpt-oss-120b:private', 'qwen3-32b:private', 'gpt-oss-120b:private', 'qwen3-32b:private']);
  assert.ok(sent.every((s) => s.headers['x-orrery-task-budget'] === '0.25'));
  const t = out.content[0].text;
  assert.match(t, /\n— receipts, private:\n/);
  assert.equal(t.split('\n').filter((l) => /^ {2}(plan|\d (small|big)) .+ {2}Intel TDX \+ NVIDIA CC$/.test(l)).length, 4);
  assert.match(t, /\n  every answer was sealed to an enclave your router checked before the prompt left it\n  4 paid answers from 1 node/);
});

test('a private job stops at the first answer with no enclave on its receipt, says so, and is an error', async () => {
  const { sent, fetchFn } = router((n, model) => rc({ model, ...(n === 2 ? {} : { enclave: tdx }) }));
  const out = await call({ job: 'Write a note.', task: 'note', private: true }, fetchFn);
  assert.equal(out.isError, true);
  assert.equal(sent.length, 2);
  const t = out.content[0].text;
  assert.match(t, /^answer 1\n\n/);
  assert.match(t, /\n— stopped: step 1 of 3 came back with no enclave on its receipt, so the job stops there\n— task note:/);
  assert.doesNotMatch(t, /every answer was sealed/);
});

test('private with no model a private node serves asks nothing and says why', async () => {
  const { sent, fetchFn } = router(() => rc(), listed.map((m) => ({ ...m, private_providers: 0 })));
  const out = await call({ job: 'Write a note.', private: true }, fetchFn);
  assert.equal(out.isError, true);
  assert.equal(sent.length, 0);
  assert.match(out.content[0].text, /^no chat model on this router has a private node yet; the models tool says how many nodes in an enclave this router verified serve each$/);
});

test('an MCP server started with --agent sends the job as that agent; a job is needed, and a task name must fit the router’s rule', async () => {
  const { sent, fetchFn } = router((_, model) => rc({ model }));
  await call({ job: 'Write a note.', task: 'note' }, fetchFn, 'researcher');
  assert.ok(sent.length === 4 && sent.every((s) => s.headers['x-orrery-agent'] === 'researcher'));
  assert.deepEqual(await call({}, fetchFn), { content: [{ type: 'text', text: 'agent needs a job' }], isError: true });
  assert.deepEqual(await call({ job: 'x', task: 'no spaces allowed' }, fetchFn), { content: [{ type: 'text', text: 'task: letters, digits, . _ : - (at most 64)' }], isError: true });
  const named = await call({ job: 'Write a note.' }, router((_, model) => rc({ model })).fetchFn);
  assert.match(named.content[0].text, /\n— task agent-mcp-\d{4}-\d{4}: the spend tool with task agent-mcp-\d{4}-\d{4} gives this job’s whole bill$/);
});

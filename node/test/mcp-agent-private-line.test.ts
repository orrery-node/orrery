import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../src/mcp.ts';
import { receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const enc = new TextEncoder();
const body = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const said = (t: string) => [chunk({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] }), chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })];
const tdx = { kind: 'Intel TDX + NVIDIA CC', image: '0123456789abcdef0123456789abcdef', verdict: 'TDX quote checked against Intel roots' };

const listed = [
  { id: 'gpt-oss-120b', context_length: 131072, private_providers: 2, pricing: { completion_per_million: 0.4 } },
  { id: 'mistral-small', context_length: 32768, private_providers: 0, pricing: { completion_per_million: 0.1 } },
  { id: 'qwen3-32b', context_length: 32768, private_providers: 1, pricing: { completion_per_million: 0.2 } },
];

function router() {
  let n = 0;
  return async (url: string, init?: { body?: string }) => {
    if (url.endsWith('/v1/models')) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: listed }), body: null, text: async () => '' };
    n += 1;
    const model = (JSON.parse(init!.body!) as { model: string }).model.replace(/:private$/, '');
    const words = n === 1 ? '1. [small] List what the job needs.\n2. [big] Do the work.\n3. [small] Check it and sum it up.' : `answer ${n - 1}`;
    const r: StreamReceipt = { node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model, cost: '0.000010', ttftMs: 9, enclave: tdx };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), body: body(...said(words), receiptFrame(r), 'data: [DONE]\n\n'), text: async () => '' };
  };
}

const call = async (args: Record<string, unknown>) =>
  ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'agent', arguments: args } }, 'http://r', router() as never, '0', null)) as { result: { content: { text: string }[]; isError?: boolean } }).result;

test('the agent tool says, above a private job’s receipts, how many private nodes serve the models it asked', async () => {
  const out = await call({ job: 'Sum it up.', private: true, task: 'note' });
  assert.equal(out.isError, undefined);
  assert.match(out.content[0].text, /\n {2}3\. \[small\] Check it and sum it up\.\n— private: gpt-oss-120b \(big\) has 2 nodes, qwen3-32b \(small\) has 1 node, in an enclave this router verified\n— receipts, private:\n/);
});

test('a job asked without private has no such line', async () => {
  const out = await call({ job: 'Sum it up.', task: 'note' });
  assert.ok(!out.content[0].text.includes('— private:'));
  assert.match(out.content[0].text, /\n {2}3\. \[small\] Check it and sum it up\.\n— receipts:\n/);
});

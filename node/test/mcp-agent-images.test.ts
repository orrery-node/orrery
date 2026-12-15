import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../src/mcp.ts';
import { receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const enc = new TextEncoder();
const body = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const said = (t: string) => [chunk({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] }), chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })];
const VAULT = '9f86d081884c7d659a2feaa0c55ad015';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';
const rc = (model: string, image: string): StreamReceipt => ({ node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model, cost: '0.000010', ttftMs: 9, enclave: { kind: 'Intel TDX + NVIDIA CC', image, verdict: 'TDX quote checked against Intel roots' } });

const listed = [
  { id: 'gpt-oss-120b', context_length: 131072, private_providers: 1, pricing: { completion_per_million: 0.4 } },
  { id: 'mistral-small', context_length: 32768, private_providers: 0, pricing: { completion_per_million: 0.1 } },
  { id: 'qwen3-32b', context_length: 32768, private_providers: 1, pricing: { completion_per_million: 0.2 } },
];

type Sent = { headers: Record<string, string>; model: string };
/** A router that plans in three steps and answers each request from an enclave that booted images[n] (the last one after). */
function router(images: string[]) {
  const sent: Sent[] = [];
  const fetchFn = async (url: string, init?: { headers?: Record<string, string>; body?: string }) => {
    if (url.endsWith('/v1/models')) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: listed }), body: null, text: async () => '' };
    const model = (JSON.parse(init!.body!) as { model: string }).model;
    sent.push({ headers: init!.headers ?? {}, model });
    const n = sent.length;
    const words = n === 1 ? '1. [small] List what the job needs.\n2. [big] Do the work.\n3. [small] Check it and sum it up.' : `answer ${n - 1}`;
    const image = images[n - 1] ?? images[images.length - 1];
    return { ok: true, status: 200, headers: { get: (h: string) => (h === 'x-orrery-task-private' ? '1' : null) }, json: async () => ({}), body: body(...said(words), receiptFrame(rc(model.replace(/:private$/, ''), image)), 'data: [DONE]\n\n'), text: async () => '' };
  };
  return { sent, fetchFn };
}

const call = async (args: Record<string, unknown>, fetchFn: unknown) =>
  ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'agent', arguments: args } }, 'http://r', fetchFn as never, '0', null)) as { result: { content: { text: string }[]; isError?: boolean } }).result;

test('the agent tool with enclave_image pins every request of the job to that image, asks privately without private: true, and the receipts name the image', async () => {
  const { sent, fetchFn } = router([VAULT]);
  const out = await call({ job: 'Write a note.', task: 'note', enclave_image: VAULT.toUpperCase() }, fetchFn);
  assert.equal(out.isError, undefined);
  assert.equal(sent.length, 4);
  assert.ok(sent.every((s) => s.headers['x-orrery-task-images'] === VAULT && s.headers['x-orrery-task-private'] === '1' && s.model.endsWith(':private')));
  const t = out.content[0].text;
  assert.match(t, /\n— receipts, private, pinned to 9f86d081…d015:\n/);
  assert.match(t, /\n  every answer came from an enclave that booted the image you pinned the job to: 9f86d081…d015\n/);
});

test('enclave_image takes several images as a comma list or an array, each sent once', async () => {
  const listed2 = router([OTHER]);
  const a = await call({ job: 'Write a note.', task: 'note', enclave_image: `${VAULT}, ${OTHER}` }, listed2.fetchFn);
  assert.equal(a.isError, undefined);
  assert.ok(listed2.sent.every((s) => s.headers['x-orrery-task-images'] === [VAULT, OTHER].sort().join(',')));
  const arr = router([VAULT]);
  const b = await call({ job: 'Write a note.', task: 'note', enclave_image: [OTHER, VAULT, VAULT] }, arr.fetchFn);
  assert.equal(b.isError, undefined);
  assert.ok(arr.sent.every((s) => s.headers['x-orrery-task-images'] === [VAULT, OTHER].sort().join(',')));
  assert.match(b.content[0].text, /, pinned to 9f86d081…d015, a3f2b1c4…7f80:\n/);
});

test('an answer from an enclave that booted another image stops the pinned job there, and the tool says so as an error', async () => {
  const { sent, fetchFn } = router([VAULT, VAULT, OTHER]);
  const out = await call({ job: 'Write a note.', task: 'note', enclave_image: VAULT }, fetchFn);
  assert.equal(out.isError, true);
  assert.equal(sent.length, 3);
  assert.match(out.content[0].text, new RegExp(`\\n— stopped: step 2 of 3 came back from an enclave that booted ${OTHER}, not an image the job is pinned to, so the job stops there\\n`));
});

test('a plan the router refuses, for a pin no enclave booted, ends the job with the router\'s own reason and nothing paid', async () => {
  const why = `no provider with a verified enclave that booted one of the images task note is pinned to serves gpt-oss-120b, and nothing was sent`;
  const sent: string[] = [];
  const fetchFn = async (url: string) => {
    if (url.endsWith('/v1/models')) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: listed }), body: null, text: async () => '' };
    sent.push(url);
    return { ok: false, status: 503, headers: { get: () => null }, json: async () => ({}), body: null, text: async () => JSON.stringify({ error: { code: 'no_pinned_enclave', message: why } }) };
  };
  const out = await call({ job: 'Write a note.', task: 'note', enclave_image: OTHER }, fetchFn);
  assert.equal(out.isError, true);
  assert.equal(sent.length, 1);
  assert.equal(out.content[0].text, `the router refused the plan of the job, so no step was asked and nothing was paid: ${why}`);
});

test('an enclave_image that is not an image in hex is refused before anything is sent', async () => {
  for (const bad of ['', 'abc', 'z'.repeat(32), '0'.repeat(32), [], [VAULT, 'nope'], `${VAULT},`.repeat(1) + 'xyz']) {
    const { sent, fetchFn } = router([VAULT]);
    const out = await call({ job: 'Write a note.', task: 'note', enclave_image: bad }, fetchFn);
    assert.equal(out.isError, true, JSON.stringify(bad));
    assert.match(out.content[0].text, /^enclave_image takes an enclave image in hex, 32 to 96 characters, .+ Nothing was sent$/);
    assert.equal(sent.length, 0);
  }
});

test('without enclave_image the job sends no images and its receipts name none', async () => {
  const { sent, fetchFn } = router([VAULT]);
  const out = await call({ job: 'Write a note.', task: 'note', private: true }, fetchFn);
  assert.equal(out.isError, undefined);
  assert.ok(sent.every((s) => !('x-orrery-task-images' in s.headers)));
  assert.doesNotMatch(out.content[0].text, /pinned/);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_STEPS, parsePlan, pickSizes, readStream, renderReceipts, runAgent, stepMessages, type AgentEvent, type Done, type Step } from '../src/agent.ts';
import { receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const enc = new TextEncoder();
const body = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const delta = (t: string) => chunk({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] });
const stop = chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
const rc = (o: Partial<StreamReceipt> = {}): StreamReceipt => ({ node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'gpt-oss-120b', cost: '0.000020', ttftMs: 9, ...o });

test('a plan is read one numbered line a step, marked small or big; anything else in the reply is skipped', () => {
  const steps = parsePlan('Here is the plan:\n1. [small] List the files.\n2) [BIG] Write the summary.  \n- not a step\n3. [small] Check it.', 'job');
  assert.deepEqual(steps, [{ n: 1, size: 'small', what: 'List the files.' }, { n: 2, size: 'big', what: 'Write the summary.' }, { n: 3, size: 'small', what: 'Check it.' }]);
});

test('a reply with no step line is a plan of one big step: the job itself', () => {
  assert.deepEqual(parsePlan('I would rather just do it.', 'Sum up the notes'), [{ n: 1, size: 'big', what: 'Sum up the notes' }]);
  assert.deepEqual(parsePlan('1. List the files.', 'job'), [{ n: 1, size: 'big', what: 'job' }]);
});

test('a plan is cut at the most steps an agent runs', () => {
  const text = Array.from({ length: 9 }, (_, i) => `${i + 1}. [small] step ${i + 1}`).join('\n');
  const steps = parsePlan(text, 'job');
  assert.equal(steps.length, MAX_STEPS);
  assert.deepEqual(steps.map((s) => s.n), Array.from({ length: MAX_STEPS }, (_, i) => i + 1));
});

const listed = [
  { id: 'llama-3.3-70b', context_length: 131072, pricing: { completion_per_million: 0.6 } },
  { id: 'gpt-oss-120b', context_length: 131072, pricing: { completion_per_million: 0.4 } },
  { id: 'mistral-small', context_length: 32768, pricing: { completion_per_million: 0.1 } },
  { id: 'bge-m3', kind: 'embeddings', pricing: { completion_per_million: 0 } },
  { id: 'qwen-tiny', context_length: 8192, pricing: { completion_per_million: 0.01 }, holders_only: { open_to_you: 0 } },
  { id: 'gpt-oss-120b:root-1db62946', context_length: 131072, pricing: { completion_per_million: 0.05 } },
];

test('big is gpt-oss-120b when listed; small is the chat model cheapest per output token', () => {
  assert.deepEqual(pickSizes(listed), { small: 'mistral-small', big: 'gpt-oss-120b' });
});

test('a model that is not chat, a holders-only model closed to you, and a suffixed name are never picked by themselves', () => {
  assert.deepEqual(pickSizes([...listed, { id: 'bge-legacy', context_length: 8192, pricing: { prompt_per_million: 0.02, completion_per_million: 0 } }]), { small: 'mistral-small', big: 'gpt-oss-120b' });
  assert.equal(pickSizes([{ id: 'bge-legacy', context_length: 8192, pricing: { prompt_per_million: 0.02, completion_per_million: 0 } }]), null);
  assert.deepEqual(pickSizes(listed.filter((m) => m.id !== 'mistral-small')), { small: 'gpt-oss-120b', big: 'gpt-oss-120b' });
  assert.deepEqual(pickSizes([...listed, { id: 'qwen-open', context_length: 8192, pricing: { completion_per_million: 0.02 }, holders_only: { open_to_you: 1 } }]), { small: 'qwen-open', big: 'gpt-oss-120b' });
});

test('without gpt-oss-120b, big is the chat model with the longest context; a chat list of one is both', () => {
  assert.deepEqual(pickSizes(listed.filter((m) => m.id !== 'gpt-oss-120b')), { small: 'mistral-small', big: 'llama-3.3-70b' });
  assert.deepEqual(pickSizes([{ id: 'only-one', context_length: 4096, pricing: { completion_per_million: 0.2 } }]), { small: 'only-one', big: 'only-one' });
});

test('the models you name win, and a router with no chat model gives no pick unless you name both', () => {
  assert.deepEqual(pickSizes(listed, { big: 'llama-3.3-70b', small: 'gpt-oss-120b:root-1db62946' }), { small: 'gpt-oss-120b:root-1db62946', big: 'llama-3.3-70b' });
  assert.equal(pickSizes([{ id: 'bge-m3', kind: 'embeddings' }]), null);
  assert.deepEqual(pickSizes([], { small: 'a', big: 'b' }), { small: 'a', big: 'b' });
});

test('a step sees the job, the plan, what the steps before it returned, and which step is its own', () => {
  const steps: Step[] = [{ n: 1, size: 'small', what: 'List the files.' }, { n: 2, size: 'big', what: 'Write the summary.' }];
  const done: Done[] = [{ step: steps[0], model: 'mistral-small', text: ' a.ts, b.ts \n', receipt: null, finish: 'stop' }];
  const [sys, user] = stepMessages('Sum up the repo', steps, done, steps[1]);
  assert.equal(sys.role, 'system');
  assert.equal(user.content, 'Job: Sum up the repo\n\nPlan:\n1. List the files.\n2. Write the summary.\n\nDone so far:\n\nStep 1 (List the files.):\na.ts, b.ts\n\nNow do step 2: Write the summary.');
  assert.equal(stepMessages('Sum up the repo', steps, [], steps[0])[1].content.includes('Done so far'), false);
});

test('a stream is read to its text, its finish reason, and the receipt line the router wrote before [DONE]', async () => {
  const seen: string[] = [];
  const r = await readStream(body(delta('Hel'), delta('lo'), ': keep-alive\n\n', stop, receiptFrame(rc({ resumed: [{ from: 'Ironbridge Compute', chars: 34 }] })), 'data: [DONE]\n\n'), (t) => seen.push(t));
  assert.equal(r.text, 'Hello');
  assert.equal(r.finish, 'stop');
  assert.deepEqual(seen, ['Hel', 'lo']);
  assert.equal(r.receipt?.node, 'Vault Nine');
  assert.deepEqual(r.receipt?.resumed, [{ from: 'Ironbridge Compute', chars: 34 }]);
});

test('a stream split in the middle of a line, with CRLF line ends and no receipt, still reads whole', async () => {
  const whole = delta('One two') + stop;
  const crlf = whole.replace(/\n/g, '\r\n');
  const r = await readStream(body(crlf.slice(0, 17), crlf.slice(17)));
  assert.equal(r.text, 'One two');
  assert.equal(r.finish, 'stop');
  assert.equal(r.receipt, null);
});

test('a stream that just stops is not whole, and one that says why it stopped is no answer', async () => {
  assert.equal((await readStream(body(delta('One two')))).whole, false);
  assert.equal((await readStream(body(delta('One two'), stop, 'data: [DONE]\n\n'))).whole, true);
  await assert.rejects(readStream(body(delta('One two'), 'data: {"error":{"message":"the provider dropped the stream"}}\n\n')), /^Error: the provider dropped the stream$/);
});

type Call = { url: string; headers: Record<string, string>; body: { model: string; max_tokens: number; stream: boolean; messages: { role: string; content: string }[] } };

function fakeRouter(answers: ((c: Call) => { status?: number; error?: string; text?: string; receipt?: StreamReceipt })[]) {
  const calls: Call[] = [];
  const fetchFn = async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
    const c: Call = { url, headers: init.headers, body: JSON.parse(init.body) };
    calls.push(c);
    const a = answers[calls.length - 1](c);
    if (a.status && a.status !== 200) return { ok: false, status: a.status, body: null, text: async () => JSON.stringify({ error: { message: a.error } }) };
    return { ok: true, status: 200, body: body(delta(a.text ?? ''), stop, ...(a.receipt ? [receiptFrame(a.receipt)] : []), 'data: [DONE]\n\n'), text: async () => '' };
  };
  return { calls, fetchFn };
}

test('an agent plans with the big model, then runs each step on the model its size names, under one task and budget, asking each time for the receipt', async () => {
  const plan = '1. [small] List the files.\n2. [big] Write the summary.';
  const { calls, fetchFn } = fakeRouter([
    () => ({ text: plan, receipt: rc({ cost: '0.000010' }) }),
    () => ({ text: 'a.ts, b.ts', receipt: rc({ node: 'Ironbridge Compute', model: 'mistral-small', cost: '0.000002' }) }),
    () => ({ text: 'Two files.', receipt: rc({ cost: '0.000030', resumed: [{ from: 'Ironbridge Compute', chars: 12 }] }) }),
  ]);
  const events: AgentEvent['kind'][] = [];
  const r = await runAgent({ router: 'http://127.0.0.1:8377/', job: 'Sum up the repo', task: 'agent-test', budget: '0.05', models: { small: 'mistral-small', big: 'gpt-oss-120b' }, fetchFn, onEvent: (e) => events.push(e.kind) });
  assert.equal(r.stopped, null);
  assert.deepEqual(calls.map((c) => c.body.model), ['gpt-oss-120b', 'mistral-small', 'gpt-oss-120b']);
  assert.deepEqual(calls.map((c) => c.body.max_tokens), [400, 500, 1500]);
  assert.ok(calls.every((c) => c.url === 'http://127.0.0.1:8377/v1/chat/completions' && c.body.stream === true));
  assert.ok(calls.every((c) => c.headers['x-orrery-receipt'] === '1' && c.headers['x-orrery-task'] === 'agent-test' && c.headers['x-orrery-task-budget'] === '0.05'));
  assert.ok(calls[2].body.messages[1].content.includes('Step 1 (List the files.):\na.ts, b.ts'));
  assert.deepEqual(r.steps.map((d) => [d.step?.n, d.model, d.text, d.receipt?.cost]), [[1, 'mistral-small', 'a.ts, b.ts', '0.000002'], [2, 'gpt-oss-120b', 'Two files.', '0.000030']]);
  assert.deepEqual(events.filter((k) => k !== 'delta'), ['planned', 'step', 'step']);
  assert.ok(events.includes('delta'));
});

test('a step the router refuses ends the job there, with the reason, and keeps the steps already paid for', async () => {
  const { calls, fetchFn } = fakeRouter([
    () => ({ text: '1. [small] One.\n2. [big] Two.\n3. [small] Three.', receipt: rc() }),
    () => ({ text: 'done one', receipt: rc() }),
    () => ({ status: 402, error: 'This task has spent its budget of $0.000030.' }),
  ]);
  const r = await runAgent({ router: 'http://127.0.0.1:8377', job: 'job', task: 't', budget: '0.00003', models: { small: 's', big: 'b' }, fetchFn });
  assert.equal(calls.length, 3);
  assert.equal(r.steps.length, 1);
  assert.equal(r.stopped, 'step 2 of 3 was not answered: This task has spent its budget of $0.000030.');
});

test('the receipts read one row per paid answer, the node a dropped answer moved from, and the total paid to how many nodes', () => {
  const report = {
    task: 'agent-test', job: 'job', models: { small: 'mistral-small', big: 'gpt-oss-120b' }, stopped: null,
    plan: { step: null, model: 'gpt-oss-120b', text: '', finish: 'stop', receipt: rc({ cost: '0.000010', weights: `source=huggingface.co/openai/gpt-oss-120b; revision=main; root=1db62946${'a'.repeat(56)}` }) },
    steps: [
      { step: { n: 1, size: 'small' as const, what: 'a' }, model: 'mistral-small', text: '', finish: 'stop', receipt: rc({ node: 'Ironbridge Compute', provider: 'IronBxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'mistral-small', cost: '0.000002' }) },
      { step: { n: 2, size: 'big' as const, what: 'b' }, model: 'gpt-oss-120b', text: '', finish: 'stop', receipt: rc({ cost: '0.000030', resumed: [{ from: 'Ironbridge Compute', chars: 12 }] }) },
    ],
  };
  const out = renderReceipts(report);
  const lines = out.split('\n');
  assert.equal(lines[0], 'orrery agent · agent-test · receipts');
  assert.match(lines[1], /^ {2}plan +Vault Nine +gpt-oss-120b +root 1db62946 +\$0\.000010$/);
  assert.match(lines[2], /^ {2}1 small +Ironbridge Compute +mistral-small +\$0\.000002$/);
  assert.match(lines[3], /^ {2}2 big +Vault Nine +gpt-oss-120b +\$0\.000030$/);
  assert.equal(lines[4], '  2 big: Ironbridge Compute dropped it after 12 characters; Vault Nine picked it up there');
  assert.equal(lines[5], '  3 paid answers from 2 nodes · $0.000042 · each paid from your wallet to the node that served it');
});

const sealed = { kind: 'Intel TDX + NVIDIA CC', image: '0123456789abcdef0123456789abcdef', verdict: 'TD quote checked against Intel roots' };

test('a receipt that names its enclave reads back with it', async () => {
  const r = await readStream(body(delta('ok'), stop, receiptFrame(rc({ enclave: sealed })), 'data: [DONE]\n\n'));
  assert.deepEqual(r.receipt?.enclave, sealed);
});

test('private picks only models a private node serves', () => {
  const withPrivate = listed.map((m) => ({ ...m, private_providers: m.id === 'gpt-oss-120b' || m.id === 'llama-3.3-70b' ? 1 : 0 }));
  assert.deepEqual(pickSizes(withPrivate, {}, { private: true }), { small: 'gpt-oss-120b', big: 'gpt-oss-120b' });
  assert.deepEqual(pickSizes(withPrivate.map((m) => (m.id === 'gpt-oss-120b' ? { ...m, private_providers: 0 } : m)), {}, { private: true }), { small: 'llama-3.3-70b', big: 'llama-3.3-70b' });
  assert.equal(pickSizes(withPrivate.map((m) => ({ ...m, private_providers: 0 })), {}, { private: true }), null);
  assert.deepEqual(pickSizes(withPrivate), { small: 'mistral-small', big: 'gpt-oss-120b' });
});

test('a private job asks every request as <model>:private and keeps going while each receipt names an enclave', async () => {
  const { calls, fetchFn } = fakeRouter([
    () => ({ text: '1. [small] One.\n2. [big] Two.', receipt: rc({ enclave: sealed }) }),
    () => ({ text: 'one', receipt: rc({ enclave: sealed }) }),
    () => ({ text: 'two', receipt: rc({ enclave: sealed }) }),
  ]);
  const r = await runAgent({ router: 'http://127.0.0.1:8377', job: 'job', task: 't', budget: '0.05', models: { small: 'qwen3-32b', big: 'gpt-oss-120b' }, private: true, fetchFn });
  assert.deepEqual(calls.map((c) => c.body.model), ['gpt-oss-120b:private', 'qwen3-32b:private', 'gpt-oss-120b:private']);
  assert.equal(r.private, true);
  assert.equal(r.stopped, null);
  assert.deepEqual(r.steps.map((d) => d.model), ['qwen3-32b', 'gpt-oss-120b']);
});

test('a private job ends at the first answer whose receipt names no enclave, and asks nothing after it', async () => {
  const stepGap = fakeRouter([
    () => ({ text: '1. [small] One.\n2. [big] Two.\n3. [small] Three.', receipt: rc({ enclave: sealed }) }),
    () => ({ text: 'one', receipt: rc() }),
  ]);
  const a = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models: { small: 's', big: 'b' }, private: true, fetchFn: stepGap.fetchFn });
  assert.equal(stepGap.calls.length, 2);
  assert.equal(a.steps.length, 1);
  assert.equal(a.stopped, 'step 1 of 3 came back with no enclave on its receipt, so the job stops there');
  const planGap = fakeRouter([() => ({ text: '1. [small] One.', receipt: rc() })]);
  const b = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models: { small: 's', big: 'b' }, private: true, fetchFn: planGap.fetchFn });
  assert.equal(planGap.calls.length, 1);
  assert.equal(b.steps.length, 0);
  assert.equal(b.stopped, 'the plan came back with no enclave on its receipt, so no step was asked');
});

test('the receipts of a private job put each enclave in a column of its own and say every answer was sealed', () => {
  const d = (n: number | null, cost: string): Done => ({ step: n === null ? null : { n, size: 'big', what: 'x' }, model: 'gpt-oss-120b', text: '', finish: 'stop', receipt: rc({ cost, enclave: sealed }) });
  const lines = renderReceipts({ task: 'p', job: 'job', models: { small: 'gpt-oss-120b', big: 'gpt-oss-120b' }, private: true, plan: d(null, '0.000010'), steps: [d(1, '0.000020')], stopped: null }).split('\n');
  assert.match(lines[1], /^ {2}plan +Vault Nine +gpt-oss-120b +\$0\.000010 +Intel TDX \+ NVIDIA CC$/);
  assert.match(lines[2], /^ {2}1 big +Vault Nine +gpt-oss-120b +\$0\.000020 +Intel TDX \+ NVIDIA CC$/);
  assert.equal(lines[3], '  every answer was sealed to an enclave your router checked before the prompt left it');
  assert.equal(lines[4], '  2 paid answers from 1 node · $0.000030 · each paid from your wallet to the node that served it');
});

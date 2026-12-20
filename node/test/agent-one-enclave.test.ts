import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderReceipts, runAgent, type Done } from '../src/agent.ts';
import { receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const enc = new TextEncoder();
const body = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const delta = (t: string) => chunk({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] });
const stop = chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
const KEY = 'a37387e6d190be85ca5af230b343f9054c30e489dfde64b7c8691c86b228672f';
const OTHER = '5c1d0f7e9a2b4c6d8e0f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f';
const rc = (key: string | null): StreamReceipt => ({ node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'gpt-oss-120b', cost: '0.000020', ttftMs: 9, enclave: { kind: 'Intel TDX + NVIDIA CC', image: '9f86d081884c7d659a2feaa0c55ad015', ...(key === null ? {} : { key }), verdict: 'TDX quote checked against Intel roots' } });

type Call = { headers: Record<string, string>; model: string };
function router(texts: string[], keys: (string | null)[]) {
  const calls: Call[] = [];
  const fetchFn = async (_url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
    calls.push({ headers: init.headers, model: (JSON.parse(init.body) as { model: string }).model });
    const n = calls.length - 1;
    return { ok: true, status: 200, headers: { get: (h: string) => (h === 'x-orrery-task-private' ? '1' : null) }, body: body(delta(texts[n] ?? ''), stop, receiptFrame(rc(n < keys.length ? keys[n] : keys[keys.length - 1])), 'data: [DONE]\n\n'), text: async () => '' };
  };
  return { calls, fetchFn };
}

const models = { small: 'qwen3-32b', big: 'gpt-oss-120b' };

test('a job held to one enclave asks the plan privately, then sends every step the key of the enclave that answered it', async () => {
  const r = router(['1. [small] One.\n2. [big] Two.', 'one', 'two'], [KEY.toUpperCase()]);
  const report = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models, oneEnclave: true, fetchFn: r.fetchFn });
  assert.equal(r.calls.length, 3);
  assert.ok(r.calls.every((c) => c.headers['x-orrery-task-private'] === '1' && c.model.endsWith(':private')));
  assert.equal('x-orrery-enclave-key' in r.calls[0].headers, false);
  assert.ok(r.calls.slice(1).every((c) => c.headers['x-orrery-enclave-key'] === KEY));
  assert.equal(report.private, true);
  assert.equal(report.key, KEY);
  assert.equal(report.stopped, null);
  assert.equal(report.steps.length, 2);
});

test('a job not held to one enclave sends no key and reports none', async () => {
  const r = router(['1. [small] One.', 'one'], [KEY]);
  const report = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models, private: true, fetchFn: r.fetchFn });
  assert.ok(r.calls.every((c) => !('x-orrery-enclave-key' in c.headers)));
  assert.equal('key' in report, false);
});

test('a plan whose receipt names no enclave key asks no step, and an answer from another key ends the job there', async () => {
  const noKey = router(['1. [small] One.', 'one'], [null]);
  const p = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models, oneEnclave: true, fetchFn: noKey.fetchFn });
  assert.equal(noKey.calls.length, 1);
  assert.deepEqual(p.steps, []);
  assert.equal(p.stopped, 'the plan came back with no enclave key on its receipt, so no step was asked');
  const moved = router(['1. [small] One.\n2. [big] Two.\n3. [small] Three.', 'one', 'two', 'three'], [KEY, KEY, OTHER]);
  const s = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models, oneEnclave: true, fetchFn: moved.fetchFn });
  assert.equal(moved.calls.length, 3);
  assert.equal(s.steps.length, 2);
  assert.equal(s.stopped, `step 2 of 3 came back from an enclave holding another key (${OTHER.slice(0, 16)}), not the one that answered the plan (${KEY.slice(0, 16)}), so the job stops there`);
});

test('the receipts name the key only when every answer came from the enclave holding it', () => {
  const d = (n: number | null, key: string): Done => ({ step: n === null ? null : { n, size: 'big', what: 'x' }, model: 'gpt-oss-120b', text: '', finish: 'stop', receipt: rc(key), held: true });
  const lines = (plan: Done, steps: Done[], key?: string) => renderReceipts({ task: 'p', job: 'job', models, private: true, ...(key ? { key } : {}), plan, steps, stopped: null }).split('\n');
  const all = lines(d(null, KEY), [d(1, KEY)], KEY);
  assert.equal(all[5], `  every answer came from the one enclave holding key ${KEY.slice(0, 16)}, the one that answered the plan`);
  assert.match(all[6], /^ {2}2 paid answers from 1 node/);
  assert.ok(!lines(d(null, KEY), [d(1, OTHER)], KEY).some((l) => l.includes('the one enclave holding key')));
  assert.ok(!lines(d(null, KEY), [d(1, KEY)]).some((l) => l.includes('the one enclave holding key')));
});

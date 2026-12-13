import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderReceipts, runAgent, type Done } from '../src/agent.ts';
import { receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const enc = new TextEncoder();
const body = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const delta = (t: string) => chunk({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] });
const stop = chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
const sealed = { kind: 'Intel TDX + NVIDIA CC', image: '32634f5dadd915411ed3c3fd2977fb34', verdict: 'TDX quote checked against Intel roots' };
const rc = (o: Partial<StreamReceipt> = {}): StreamReceipt => ({ node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'gpt-oss-120b', cost: '0.000020', ttftMs: 9, ...o });

type Call = { headers: Record<string, string>; model: string };
function router(texts: string[], echo: (c: Call) => boolean) {
  const calls: Call[] = [];
  const fetchFn = async (_url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
    const c: Call = { headers: init.headers, model: (JSON.parse(init.body) as { model: string }).model };
    calls.push(c);
    const marked = echo(c);
    return { ok: true, status: 200, headers: { get: (n: string) => (n === 'x-orrery-task-private' && marked ? '1' : null) }, body: body(delta(texts[calls.length - 1] ?? ''), stop, receiptFrame(rc({ enclave: sealed })), 'data: [DONE]\n\n'), text: async () => '' };
  };
  return { calls, fetchFn };
}

test('a private job marks itself private on the router with every request; a plain job sends no mark', async () => {
  const priv = router(['1. [small] One.\n2. [big] Two.', 'one', 'two'], () => true);
  await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models: { small: 'qwen3-32b', big: 'gpt-oss-120b' }, private: true, fetchFn: priv.fetchFn });
  assert.equal(priv.calls.length, 3);
  assert.ok(priv.calls.every((c) => c.headers['x-orrery-task-private'] === '1' && c.model.endsWith(':private')));
  const plain = router(['1. [small] One.', 'one'], () => false);
  await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models: { small: 'qwen3-32b', big: 'gpt-oss-120b' }, fetchFn: plain.fetchFn });
  assert.ok(plain.calls.every((c) => !('x-orrery-task-private' in c.headers)));
});

test('an answer the router sent holding the job private is marked held; one from a router that ignores the mark is not', async () => {
  const held = router(['1. [small] One.', 'one'], (c) => c.headers['x-orrery-task-private'] === '1');
  const r = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models: { small: 's', big: 'b' }, private: true, fetchFn: held.fetchFn });
  assert.equal(r.plan.held, true);
  assert.deepEqual(r.steps.map((d) => d.held), [true]);
  const older = router(['1. [small] One.', 'one'], () => false);
  const o = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models: { small: 's', big: 'b' }, private: true, fetchFn: older.fetchFn });
  assert.equal('held' in o.plan, false);
  assert.equal(o.stopped, null);
});

test('the receipts say the router held the job private only when it did for every answer, after the line on the enclaves', () => {
  const d = (n: number | null, held: boolean): Done => ({ step: n === null ? null : { n, size: 'big', what: 'x' }, model: 'gpt-oss-120b', text: '', finish: 'stop', receipt: rc({ enclave: sealed }), ...(held ? { held: true as const } : {}) });
  const report = (plan: Done, steps: Done[], priv = true) => renderReceipts({ task: 'p', job: 'job', models: { small: 'gpt-oss-120b', big: 'gpt-oss-120b' }, private: priv, plan, steps, stopped: null }).split('\n');
  const all = report(d(null, true), [d(1, true)]);
  assert.equal(all[3], '  every answer was sealed to an enclave your router checked before the prompt left it');
  assert.equal(all[4], '  your router held the job private too: a step no enclave it verified could answer is refused, and nothing is sent');
  assert.match(all[5], /^ {2}2 paid answers from 1 node/);
  const one = report(d(null, true), [d(1, false)]);
  assert.ok(!one.some((l) => l.includes('held the job private')));
  assert.ok(!report(d(null, true), [d(1, true)], false).some((l) => l.includes('held the job private')));
});

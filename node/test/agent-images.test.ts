import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pinnedImage, renderReceipts, runAgent, type Done } from '../src/agent.ts';
import { receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const enc = new TextEncoder();
const body = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const delta = (t: string) => chunk({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] });
const stop = chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
const VAULT = '9f86d081884c7d659a2feaa0c55ad015';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';
const enclave = (image: string) => ({ kind: 'Intel TDX + NVIDIA CC', image, verdict: 'TDX quote checked against Intel roots' });
const rc = (image: string): StreamReceipt => ({ node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'gpt-oss-120b', cost: '0.000020', ttftMs: 9, enclave: enclave(image) });

type Call = { headers: Record<string, string>; model: string };
function router(texts: string[], images: string[]) {
  const calls: Call[] = [];
  const fetchFn = async (_url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
    calls.push({ headers: init.headers, model: (JSON.parse(init.body) as { model: string }).model });
    const n = calls.length - 1;
    return { ok: true, status: 200, headers: { get: (h: string) => (h === 'x-orrery-task-private' ? '1' : null) }, body: body(delta(texts[n] ?? ''), stop, receiptFrame(rc(images[n] ?? images[images.length - 1])), 'data: [DONE]\n\n'), text: async () => '' };
  };
  return { calls, fetchFn };
}

const models = { small: 'qwen3-32b', big: 'gpt-oss-120b' };

test('a job pinned to enclave images sends them with every request, asks every model privately, and reports them', async () => {
  const r = router(['1. [small] One.\n2. [big] Two.', 'one', 'two'], [VAULT]);
  const report = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models, images: [VAULT.toUpperCase()], fetchFn: r.fetchFn });
  assert.equal(r.calls.length, 3);
  assert.ok(r.calls.every((c) => c.headers['x-orrery-task-images'] === VAULT && c.headers['x-orrery-task-private'] === '1' && c.model.endsWith(':private')));
  assert.equal(report.private, true);
  assert.deepEqual(report.images, [VAULT]);
  assert.equal(report.stopped, null);
  assert.equal(report.steps.length, 2);
});

test('a job not pinned sends no images and reports none', async () => {
  const r = router(['1. [small] One.', 'one'], [VAULT]);
  const report = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models, private: true, fetchFn: r.fetchFn });
  assert.ok(r.calls.every((c) => !('x-orrery-task-images' in c.headers)));
  assert.equal('images' in report, false);
});

test('an answer from an enclave that booted another image ends the pinned job there', async () => {
  const atStep = router(['1. [small] One.\n2. [big] Two.', 'one', 'two'], [VAULT, VAULT, OTHER]);
  const s = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models, images: [VAULT], fetchFn: atStep.fetchFn });
  assert.equal(s.steps.length, 2);
  assert.equal(s.stopped, `step 2 of 2 came back from an enclave that booted ${OTHER}, not an image the job is pinned to, so the job stops there`);
  const atPlan = router(['1. [small] One.', 'one'], [OTHER]);
  const p = await runAgent({ router: 'http://r', job: 'job', task: 't', budget: '0.05', models, images: [VAULT], fetchFn: atPlan.fetchFn });
  assert.equal(atPlan.calls.length, 1);
  assert.deepEqual(p.steps, []);
  assert.equal(p.stopped, `the plan came back from an enclave that booted ${OTHER}, not an image the job is pinned to, so no step was asked`);
});

test('an image matches a pin given whole or as its first characters, either way round', () => {
  const whole = `${VAULT}${'7'.repeat(64)}`;
  assert.equal(pinnedImage(VAULT, [whole]), true);
  assert.equal(pinnedImage(VAULT.toUpperCase(), [VAULT]), true);
  assert.equal(pinnedImage(whole, [VAULT]), true);
  assert.equal(pinnedImage(OTHER, [VAULT]), false);
  assert.equal(pinnedImage(OTHER, [VAULT, OTHER]), true);
});

test('the receipts name the pinned image only when every answer came from an enclave that booted it', () => {
  const d = (n: number | null, image: string): Done => ({ step: n === null ? null : { n, size: 'big', what: 'x' }, model: 'gpt-oss-120b', text: '', finish: 'stop', receipt: rc(image), held: true });
  const lines = (plan: Done, steps: Done[], images?: string[]) => renderReceipts({ task: 'p', job: 'job', models, private: true, ...(images ? { images } : {}), plan, steps, stopped: null }).split('\n');
  const all = lines(d(null, VAULT), [d(1, VAULT)], [VAULT]);
  assert.equal(all[5], '  every answer came from an enclave that booted the image you pinned the job to: 9f86d081…d015');
  assert.match(all[6], /^ {2}2 paid answers from 1 node/);
  assert.ok(lines(d(null, VAULT), [d(1, VAULT)], [OTHER, VAULT])[5].endsWith('booted one of the images you pinned the job to: a3f2b1c4…7f80, 9f86d081…d015'));
  assert.ok(!lines(d(null, VAULT), [d(1, OTHER)], [VAULT]).some((l) => l.includes('you pinned the job to')));
  assert.ok(!lines(d(null, VAULT), [d(1, VAULT)]).some((l) => l.includes('you pinned the job to')));
});

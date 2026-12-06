import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickModel, plan, planCommand, readBill, renderBill, routerModels, taskName } from '../src/run.ts';

test('a task name comes from the client, the folder and the UTC time, and fits the router’s rule', () => {
  const at = new Date('2026-11-11T08:34:05Z');
  assert.equal(taskName('claude', '/Users/dev/code/todo-app', at), 'claude-todo-app-1111-0834');
  assert.equal(taskName('claude', '/tmp/My Project (v2)!', at), 'claude-my-project-v2-1111-0834');
  assert.equal(taskName('claude', '/', at), 'claude-job-1111-0834');
  const long = taskName('claude', `/x/${'a'.repeat(200)}`, at);
  assert.match(long, /^[A-Za-z0-9._:\-]{1,64}$/);
});

test('the model is gpt-oss-120b when listed, else the longest context', () => {
  assert.equal(pickModel([{ id: 'llama-3.3-70b', context_length: 131072 }, { id: 'gpt-oss-120b', context_length: 131072 }]), 'gpt-oss-120b');
  assert.equal(pickModel([{ id: 'small', context_length: 8192 }, { id: 'big', context_length: 262144 }, {}]), 'big');
  assert.equal(pickModel([]), undefined);
});

test('the plan points Claude Code at the router, tags the job, and passes no key on', () => {
  const p = plan('claude', {
    router: 'http://127.0.0.1:7171/', task: 'claude-todo-1111-0834', budget: '0.05', model: 'gpt-oss-120b', args: ['-p', 'hi'],
    env: { PATH: '/bin', ANTHROPIC_API_KEY: 'sk-ant-real', ANTHROPIC_AUTH_TOKEN: 'real-token', ANTHROPIC_CUSTOM_HEADERS: 'x-team: a\nx-orrery-task: old\nx-orrery-task-budget: 9', NOPE: undefined },
  });
  assert.equal(p.command, 'claude');
  assert.deepEqual(p.args, ['--model', 'gpt-oss-120b', '-p', 'hi']);
  assert.equal(p.env.ANTHROPIC_BASE_URL, 'http://127.0.0.1:7171');
  assert.equal(p.env.ANTHROPIC_API_KEY, 'orrery');
  assert.equal(p.env.ANTHROPIC_AUTH_TOKEN, undefined);
  assert.ok(!JSON.stringify(p.env).includes('sk-ant-real') && !JSON.stringify(p.env).includes('real-token'));
  assert.equal(p.env.ANTHROPIC_CUSTOM_HEADERS, 'x-team: a\nx-orrery-task: claude-todo-1111-0834\nx-orrery-task-budget: 0.05');
  assert.equal(p.env.ANTHROPIC_SMALL_FAST_MODEL, 'gpt-oss-120b');
  assert.equal(p.env.PATH, '/bin');
  assert.ok(!('NOPE' in p.env));
});

test('with keepPlace, every request says more steps are to come, and a keep-place header the user set is left alone', () => {
  const p = plan('claude', { router: 'http://r', task: 't', budget: '0.05', model: 'gpt-oss-120b', args: [], env: { ANTHROPIC_CUSTOM_HEADERS: 'x-team: a' }, keepPlace: true });
  assert.equal(p.env.ANTHROPIC_CUSTOM_HEADERS, 'x-team: a\nx-orrery-task: t\nx-orrery-task-budget: 0.05\nx-orrery-keep-place: 1');
  const own = plan('claude', { router: 'http://r', task: 't', model: 'gpt-oss-120b', args: [], env: { ANTHROPIC_CUSTOM_HEADERS: 'X-Orrery-Keep-Place: 0' }, keepPlace: true });
  assert.equal(own.env.ANTHROPIC_CUSTOM_HEADERS, 'X-Orrery-Keep-Place: 0\nx-orrery-task: t');
  const off = plan('claude', { router: 'http://r', task: 't', model: 'gpt-oss-120b', args: [], env: {}, keepPlace: false });
  assert.equal(off.env.ANTHROPIC_CUSTOM_HEADERS, 'x-orrery-task: t');
});

test('a model the user names for the client is left alone, and no budget means no budget header', () => {
  const p = plan('claude', { router: 'http://r', task: 't', model: 'gpt-oss-120b', args: ['--model', 'qwen3-coder'], env: {} });
  assert.deepEqual(p.args, ['--model', 'qwen3-coder']);
  assert.equal(p.env.ANTHROPIC_CUSTOM_HEADERS, 'x-orrery-task: t');
});

const routerStub = (tasks: unknown, rows: unknown, ok = true) => async (url: string) => ({
  ok,
  json: async () => (url.includes('/orrery/tasks') ? { tasks } : url.includes('/orrery/spend') ? { rows } : { data: [{ id: 'gpt-oss-120b', context_length: 131072 }] }),
});

test('the bill joins the task book (money) with the log of answers (tokens)', async () => {
  const bill = await readBill('http://r/', 'job', routerStub(
    [{ name: 'job', budget: '0.050000', spent: '0.004062', answers: 7 }, { name: 'other', budget: '1.000000', spent: '0.5', answers: 3 }],
    [{ key: 'job', answers: 7, inputTokens: 91156, outputTokens: 4571, usd: '0.004062' }],
  ));
  assert.deepEqual(bill, { task: 'job', answers: 7, inputTokens: 91156, outputTokens: 4571, spent: '0.004062', budget: '0.050000' });
  assert.equal(renderBill(bill, 'job'), 'orrery · job\n  7 answers · 95,727 tokens (91,156 in, 4,571 out) · $0.004062 of $0.05 budget\n  each answer paid from your wallet to the node that served it');
});

test('a session with no paid answer and a router that went away both say so', async () => {
  const none = await readBill('http://r', 'job', routerStub([], []));
  assert.equal(renderBill(none, 'job'), 'orrery · job\n  no paid answers in this session');
  const gone = await readBill('http://r', 'job', async () => { throw new Error('refused'); });
  assert.equal(gone, null);
  assert.match(renderBill(gone, 'job'), /the router did not answer/);
  const one = renderBill({ task: 'job', answers: 1, inputTokens: 10, outputTokens: 5, spent: '0.000001' }, 'job');
  assert.match(one, /1 answer · 15 tokens \(10 in, 5 out\) · \$0\.000001\n/);
  const small = renderBill({ task: 'job', answers: 1, inputTokens: 10, outputTokens: 5, spent: '0.000001', budget: '0.001000' }, 'job');
  assert.match(small, /\$0\.000001 of \$0\.001 budget\n/);
  assert.match(renderBill({ task: 'job', answers: 2, inputTokens: 1, outputTokens: 1, spent: '0.5', budget: '1.000000' }, 'job'), /of \$1\.00 budget/);
});

test('routerModels reads the list, and returns null when nothing is there', async () => {
  assert.deepEqual(await routerModels('http://r', routerStub([], [])), [{ id: 'gpt-oss-120b', context_length: 131072 }]);
  assert.equal(await routerModels('http://r', routerStub([], [], false)), null);
  assert.equal(await routerModels('http://r', async () => { throw new Error('refused'); }), null);
});

test('any other command gets the router as its endpoint and a key that names the job and its budget', () => {
  const p = planCommand({ router: 'http://127.0.0.1:7171/', task: 'aider-app-1111-0834', budget: '0.25', command: 'aider', args: ['--model', 'openai/gpt-oss-120b'], env: { PATH: '/bin', OPENAI_API_KEY: 'sk-real', ANTHROPIC_API_KEY: 'sk-ant-real', ANTHROPIC_AUTH_TOKEN: 'tok' } });
  assert.equal(p.command, 'aider');
  assert.deepEqual(p.args, ['--model', 'openai/gpt-oss-120b']);
  assert.equal(p.env.OPENAI_BASE_URL, 'http://127.0.0.1:7171/v1');
  assert.equal(p.env.OPENAI_API_BASE, 'http://127.0.0.1:7171/v1');
  assert.equal(p.env.ANTHROPIC_BASE_URL, 'http://127.0.0.1:7171');
  assert.equal(p.env.OPENAI_API_KEY, 'orrery/aider-app-1111-0834/0.25');
  assert.equal(p.env.ANTHROPIC_API_KEY, 'orrery/aider-app-1111-0834/0.25');
  assert.ok(!JSON.stringify(p.env).includes('sk-real') && !JSON.stringify(p.env).includes('sk-ant-real') && !('ANTHROPIC_AUTH_TOKEN' in p.env));
});

test('the bill says what holding $OREY took off the job, from a router that read that job alone', async () => {
  const line = 'Holding $OREY took $0.000560 off 2 of these answers: the nodes that served them charge holders 35% less.';
  const stub = (spend: unknown) => async (url: string) => ({ ok: true, json: async () => (url.includes('/orrery/tasks') ? { tasks: [{ name: 'my job', budget: '1.000000', spent: '0.001040', answers: 2 }, { name: 'job', budget: '1.000000', spent: '0.001040', answers: 2 }] } : spend) });
  const asked: string[] = [];
  const bill = await readBill('http://r', 'my job', async (url: string) => { asked.push(url); return stub({ task: 'my job', rows: [{ key: 'my job', answers: 2, inputTokens: 100, outputTokens: 40, usd: '0.001040' }], held: { answers: 2, usd: '0.000560', off: [3500], line } })(url); });
  assert.ok(asked.some((u) => u.includes('/orrery/spend?') && u.includes('task=my%20job')), 'the bill asks for this job’s spend alone');
  assert.equal(renderBill(bill, 'my job'), `orrery · my job\n  2 answers · 140 tokens (100 in, 40 out) · $0.001040 of $1.00 budget\n  ${line}\n  each answer paid from your wallet to the node that served it`);
  const older = await readBill('http://r', 'job', stub({ rows: [{ key: 'job', answers: 2, inputTokens: 100, outputTokens: 40, usd: '0.001040' }], held: { answers: 9, usd: '0.01', off: [3500], line } }));
  assert.ok(!renderBill(older, 'job').includes('Holding $OREY'), 'a router that read every job does not put its savings on this one');
  const none = await readBill('http://r', 'job', stub({ task: 'job', rows: [{ key: 'job', answers: 2, inputTokens: 100, outputTokens: 40, usd: '0.001040' }], held: { answers: 0, usd: '0.000000', off: [], line: '' } }));
  assert.ok(!renderBill(none, 'job').includes('Holding $OREY'), 'a job with no answer at a holder price has no such line');
});

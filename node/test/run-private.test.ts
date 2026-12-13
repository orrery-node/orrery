import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickModel, plan, planCommand, privateRefusal } from '../src/run.ts';
import { taskFromKey, taskKey } from '../src/router/tasks.ts';

const listed = [
  { id: 'gpt-oss-120b', context_length: 131072, private_providers: 1 },
  { id: 'llama-3.3-70b', context_length: 131072, private_providers: 2 },
  { id: 'deepseek-v3', context_length: 163840, private_providers: 0 },
];

test('a private Claude Code session marks every request private, and a mark the user set to 0 does not undo it', () => {
  const p = plan('claude', { router: 'http://127.0.0.1:7171/', task: 'claude-repo-1213-1900', budget: '0.5', model: 'gpt-oss-120b', args: ['-p', 'hi'], env: { ANTHROPIC_CUSTOM_HEADERS: 'x-orrery-task-private: 0\nx-trace: 7' }, private: true });
  const lines = p.env.ANTHROPIC_CUSTOM_HEADERS.split('\n');
  assert.deepEqual(lines, ['x-trace: 7', 'x-orrery-task: claude-repo-1213-1900', 'x-orrery-task-budget: 0.5', 'x-orrery-task-private: 1']);
});

test('a session without --private sends no mark of its own, and leaves a header the user set as it is', () => {
  const p = plan('claude', { router: 'http://r', task: 't', budget: '0.5', model: 'gpt-oss-120b', args: [], env: { ANTHROPIC_CUSTOM_HEADERS: 'x-orrery-task-private: 1' } });
  assert.deepEqual(p.env.ANTHROPIC_CUSTOM_HEADERS.split('\n'), ['x-orrery-task-private: 1', 'x-orrery-task: t', 'x-orrery-task-budget: 0.5']);
  const q = plan('claude', { router: 'http://r', task: 't', budget: '0.5', model: 'gpt-oss-120b', args: [], env: {} });
  assert.ok(!q.env.ANTHROPIC_CUSTOM_HEADERS.includes('private'));
});

test('any other tool gets a key that ends /private, which the router reads as the job made private', () => {
  const p = planCommand({ router: 'http://r', task: 'any-job', budget: '0.002', command: 'some-agent', args: [], env: {}, private: true });
  assert.equal(p.env.OPENAI_API_KEY, 'orrery/any-job/0.002/private');
  assert.equal(p.env.ANTHROPIC_API_KEY, 'orrery/any-job/0.002/private');
  assert.deepEqual(taskFromKey(p.env.OPENAI_API_KEY), { name: 'any-job', budget: '0.002', private: true });
  assert.equal(taskKey('any-job', null, true), 'orrery/any-job/private');
  assert.equal(planCommand({ router: 'http://r', task: 'any-job', budget: '0.002', command: 'x', args: [], env: {} }).env.OPENAI_API_KEY, 'orrery/any-job/0.002');
});

test('a private session picks among the models a node in a verified enclave serves: gpt-oss-120b when it has one, else the longest context', () => {
  assert.equal(pickModel(listed, { private: true }), 'gpt-oss-120b');
  assert.equal(pickModel(listed.map((m) => (m.id === 'gpt-oss-120b' ? { ...m, private_providers: 0 } : m)), { private: true }), 'llama-3.3-70b');
  assert.equal(pickModel(listed.map((m) => ({ ...m, private_providers: 0 })), { private: true }), undefined);
  assert.equal(pickModel(listed.map((m) => ({ ...m, private_providers: 0 }))), 'gpt-oss-120b');
});

test('a private session is refused before it starts when its model has no such node, or no model has one, and says which models do', () => {
  assert.equal(privateRefusal(listed, 'gpt-oss-120b'), null);
  assert.equal(privateRefusal(listed, 'llama-3.3-70b:cheap'), null);
  assert.equal(privateRefusal(listed, 'deepseek-v3'), 'deepseek-v3 has no node in an enclave this router verified, so a private session could not ask it; nothing was started. Private nodes serve gpt-oss-120b (1), llama-3.3-70b (2)');
  assert.equal(privateRefusal(listed, undefined), null);
  const none = listed.map((m) => ({ ...m, private_providers: 0 }));
  assert.equal(privateRefusal(none, undefined), 'no model on this router has a node in an enclave it verified yet, so a private session could not ask any; nothing was started');
  assert.equal(privateRefusal(none, 'gpt-oss-120b'), privateRefusal(none, undefined));
});

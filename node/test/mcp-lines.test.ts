import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentToolText, answeredWeightsLine, patienceOf } from '../src/mcp.ts';
import { weightsHeader } from '../src/manifest.ts';
import type { AgentReport, Done } from '../src/agent.ts';

const models = { small: 'qwen3-32b', big: 'gpt-oss-120b' };
const done = (n: number | null, text: string): Done => ({ step: n === null ? null : { n, size: n === 1 ? 'small' : 'big', what: 'x' }, model: n === 1 ? 'qwen3-32b' : 'gpt-oss-120b', text, finish: 'stop', receipt: null });
const report = (r: Partial<AgentReport>): AgentReport => ({ task: 't-41', job: 'summarise the notes', models, plan: done(null, '1. [small] list the notes\n2. [big] write the summary'), steps: [done(1, 'a, b'), done(2, '  The summary.  ')], stopped: null, ...r });

test('the agent tool answers with the last step\u2019s answer, then the plan the big model wrote, then where the whole bill is', () => {
  const t = agentToolText(report({}));
  assert.ok(t.startsWith('The summary.\n\n\u2014 the plan, by gpt-oss-120b:\n  1. [small] list the notes\n  2. [big] write the summary\n\u2014 receipts:\n'));
  assert.ok(t.endsWith('\u2014 task t-41: the spend tool with task t-41 gives this job\u2019s whole bill'));
  assert.ok(!t.includes('sealed tool'));
});

test('a private job says its receipts are private, the line given, and where to see the enclave of each answer', () => {
  const t = agentToolText(report({ private: true }), 'held private: no step leaves your router unsealed');
  assert.ok(t.includes('\n\u2014 held private: no step leaves your router unsealed\n\u2014 receipts, private:\n'));
  assert.ok(t.endsWith(', and the sealed tool with task t-41 the enclave each of its answers ran in'));
});

test('a job pinned to enclave images names them short; a job that stopped says why; an empty or missing answer is said so', () => {
  const image = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
  assert.ok(agentToolText(report({ images: [image, 'abcd'] })).includes('\u2014 receipts, pinned to 9f86d081\u20260a08, abcd:\n'));
  assert.ok(agentToolText(report({ stopped: 'the budget ran out' })).includes('\n\u2014 stopped: the budget ran out\n'));
  assert.ok(agentToolText(report({ steps: [done(1, 'a'), done(2, '   ')] })).startsWith('(the last step returned an empty answer)\n'));
  assert.ok(agentToolText(report({ steps: [] })).startsWith('(the job stopped before a step was answered)\n'));
  assert.ok(agentToolText(report({ plan: done(null, '  ') })).includes(':\n  (no plan came back)\n'));
});

test('the line under an answer names the weights the node states for it, and nothing when it states none or says something no price list could', () => {
  const h = weightsHeader({ source: 'huggingface.co/openai/gpt-oss-120b', license: 'apache-2.0', root: 'cdc1090e'.repeat(8) });
  assert.equal(answeredWeightsLine(h), '\n\u2014 weights: original: huggingface.co/openai/gpt-oss-120b, files root cdc1090e\u2026090e, apache-2.0 license, as the node states them on its price list');
  assert.equal(answeredWeightsLine(null), '');
  assert.equal(answeredWeightsLine('source=a; source=b'), '');
  assert.equal(answeredWeightsLine('colour=blue'), '');
});

test('an agent\u2019s call waits its own 0 to 30 seconds for a busy node, and 30 otherwise', () => {
  assert.equal(patienceOf(0), '0');
  assert.equal(patienceOf(12.5), '12.5');
  assert.equal(patienceOf(30), '30');
  for (const p of [31, -1, '5', null, undefined, Number.NaN]) assert.equal(patienceOf(p), '30');
});

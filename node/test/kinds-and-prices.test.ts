import assert from 'node:assert/strict';
import { test } from 'node:test';
import { perMillion } from '../src/pricing.ts';
import { workKind } from '../src/spend.ts';
import { isEmbedding } from '../src/bench.ts';
import { PLAN_SYSTEM, planMessages } from '../src/agent.ts';
import { latestOnNpm, NO_UPDATE_CHECK, updateCheckOff } from '../src/doctor.ts';

test('a price a million tokens is said in dollars, to the tenth of a cent below $0.10', () => {
  assert.equal(perMillion(60_000), '$0.060/M');
  assert.equal(perMillion(99_999), '$0.100/M');
  assert.equal(perMillion(100_000), '$0.10/M');
  assert.equal(perMillion(2_500_000), '$2.50/M');
  assert.equal(perMillion(0), '$0.000/M');
});

test('the work a listed model does is what its listing says, else embeddings with no output price, else chat', () => {
  assert.equal(workKind({ kind: 'rerank', price: { output: 0 } }), 'rerank');
  assert.equal(workKind({ price: { output: 0 } }), 'embeddings');
  assert.equal(workKind({ price: { output: 150_000 } }), 'chat');
  assert.equal(workKind(undefined), 'chat');
});

test('a model is benched as an embedding model by the same rule, so a listed kind wins over a zero output price', () => {
  assert.equal(isEmbedding({ price: { output: 0 } }), true);
  assert.equal(isEmbedding({ kind: 'embeddings', price: { output: 10 } }), true);
  assert.equal(isEmbedding({ kind: 'rerank', price: { output: 0 } }), false);
  assert.equal(isEmbedding({ price: { output: 10 } }), false);
  assert.equal(isEmbedding(undefined), false);
});

test('an agent\u2019s plan is asked with the planning rules as the system message and the job, word for word, as the user\u2019s', () => {
  const job = 'Summarise these notes:\n- one\n- two';
  assert.deepEqual(planMessages(job), [{ role: 'system', content: PLAN_SYSTEM }, { role: 'user', content: job }]);
  assert.match(PLAN_SYSTEM, /Break the job into 2 to 5 steps/);
  assert.match(PLAN_SYSTEM, /\[small\].*\[big\]/s);
});

test('the npm update check is off only with the variable set to 1, and then npm is not asked at all', async () => {
  assert.equal(updateCheckOff({ [NO_UPDATE_CHECK]: '1' }), true);
  for (const v of ['0', 'true', 'yes', '', undefined]) assert.equal(updateCheckOff({ [NO_UPDATE_CHECK]: v }), false);
  assert.equal(updateCheckOff({}), false);
  assert.equal(await latestOnNpm({ [NO_UPDATE_CHECK]: '1' }), 'off');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tripPrivateJobCap } from '../src/router/console.ts';

const TAG = ' <span class=privtag title="every answer of this job goes sealed to an enclave this router verified, or is refused">';

test('a request from a job kept private is tagged with the job in the console list', () => {
  assert.equal(tripPrivateJobCap({ task: 'audit-7', privateTask: true }), `${TAG}private job audit-7</span>`);
  assert.equal(tripPrivateJobCap({ task: 'a<b>&"c', privateTask: true }), `${TAG}private job a&lt;b&gt;&amp;&quot;c</span>`);
});

test('a plain job, a request with no job, and a mark with no job name carry no tag', () => {
  assert.equal(tripPrivateJobCap({ task: 'notes' }), '');
  assert.equal(tripPrivateJobCap({ task: 'notes', privateTask: false }), '');
  assert.equal(tripPrivateJobCap({}), '');
  assert.equal(tripPrivateJobCap({ privateTask: true }), '');
  assert.equal(tripPrivateJobCap({ task: '', privateTask: true }), '');
});

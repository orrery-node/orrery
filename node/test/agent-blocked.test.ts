import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agentBlocked, agentBlockedText } from '../src/router/agents.ts';
import type { ProviderEntry } from '../src/router/registry.ts';
import { agentDayLine } from '../src/doctor.ts';

type M = { id: string; weights?: { source: string; derivedFrom?: string } };
const node = (address: string, models: M[], enclave = false) => ({ address, manifest: { models }, tee: enclave ? { verified: true } : null }) as unknown as ProviderEntry;
const ORIGINAL = { source: 'meta-llama/Llama-3.3-70B-Instruct' };
const DERIVED = { source: 'someone/llama-awq', derivedFrom: 'meta-llama/Llama-3.3-70B-Instruct' };
const nodes = [
  node('A', [{ id: 'llama-3.3-70b', weights: ORIGINAL }]),
  node('B', [{ id: 'llama-3.3-70b', weights: DERIVED }], true),
  node('C', [{ id: 'llama-3.3-70b' }, { id: 'qwen3-32b' }, { id: 'deepseek-v3' }]),
];

describe('the models an agent’s own settings keep it from (blocked in /orrery/status)', () => {
  it('names a model no node serves, and nothing for one any node serves', () => {
    assert.deepEqual(agentBlocked(['llama-3.3-70b', 'gone-model'], nodes), [{ model: 'gone-model', why: 'no node serves it' }]);
    assert.deepEqual(agentBlocked([], nodes), []);
  });

  it('names a model no node serving it states the builds the agent is held to', () => {
    assert.deepEqual(agentBlocked(['llama-3.3-70b', 'qwen3-32b'], nodes, 'original'), [{ model: 'qwen3-32b', why: 'no node serving it states the original weights' }]);
    assert.deepEqual(agentBlocked(['llama-3.3-70b', 'qwen3-32b'], nodes, 'open'), [{ model: 'qwen3-32b', why: 'no node serving it states where its weights come from' }]);
  });

  it('on the privacy route, names a model no node serving it has a verified enclave for, together with the builds when both hold it', () => {
    assert.deepEqual(agentBlocked(['llama-3.3-70b', 'deepseek-v3'], nodes, undefined, 'privacy'), [{ model: 'deepseek-v3', why: 'no node serving it has an enclave this router verified' }]);
    assert.deepEqual(agentBlocked(['llama-3.3-70b'], nodes, 'original', 'privacy'), [{ model: 'llama-3.3-70b', why: 'no node serving it both states the original weights and has an enclave this router verified' }]);
    assert.deepEqual(agentBlocked(['llama-3.3-70b'], nodes, 'open', 'privacy'), []);
    assert.deepEqual(agentBlocked(['deepseek-v3'], nodes, undefined, 'price'), []);
  });

  it('says it beside the agent’s day, last', () => {
    const blocked = [{ model: 'qwen3-32b', why: 'no node serving it states the original weights' }, { model: 'gone-model', why: 'no node serves it' }];
    assert.equal(agentBlockedText(blocked), 'cannot reach qwen3-32b (no node serving it states the original weights), gone-model (no node serves it)');
    assert.equal(agentDayLine({ name: 'archivist', cap: null, spent: '0.000000', left: null, models: ['llama-3.3-70b', 'qwen3-32b'], weights: 'original', blocked: blocked.slice(0, 1) }),
      'archivist: $0.000000 spent today (UTC), no limit; may use llama-3.3-70b, qwen3-32b; only nodes that state the original weights; cannot reach qwen3-32b (no node serving it states the original weights)');
    assert.equal(agentDayLine({ name: 'researcher', cap: null, spent: '0.000000', left: null, models: ['llama-3.3-70b'] }), 'researcher: $0.000000 spent today (UTC), no limit; may use llama-3.3-70b');
  });

  it('is in the router status, the console and the status tool of orrery mcp', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /\.\.\.this\.agentBlockedOf\(a\.name\) \}\)\)/);
    const consoleJs = readFileSync(new URL('../src/router/console.ts', import.meta.url), 'utf8');
    assert.match(consoleJs, /cannot reach '\+a\.blocked\.map/);
    const mcp = readFileSync(new URL('../src/mcp.ts', import.meta.url), 'utf8');
    assert.match(mcp, /g\.blocked\?\.length \? `; \$\{agentBlockedText\(g\.blocked\)\}`/);
  });
});

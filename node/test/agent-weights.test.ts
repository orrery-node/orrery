import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AgentBook, agentWeightsText, parseAgentWeights, strictestWeights } from '../src/router/agents.ts';
import { agentDayLine } from '../src/doctor.ts';

describe('the builds an agent may be answered by (--agent-weights)', () => {
  it('reads name=original or name=open and refuses anything else at start', () => {
    assert.deepEqual([...parseAgentWeights('auditor=original, scout=OPEN')], [['auditor', 'original'], ['scout', 'open']]);
    assert.equal(parseAgentWeights(undefined).size, 0);
    assert.equal(parseAgentWeights('  ').size, 0);
    for (const bad of ['auditor', 'auditor=', 'auditor=derived', 'auditor=private', 'a b=open', 'auditor=original:cheap'])
      assert.throws(() => parseAgentWeights(bad), /--agent-weights takes name=original or name=open, comma-separated \(auditor=original,scout=open\)/);
  });

  it('goes with the stricter of the request and the agent, original over open', () => {
    assert.equal(strictestWeights(null, undefined), null);
    assert.equal(strictestWeights(null, 'open'), 'open');
    assert.equal(strictestWeights(null, 'original'), 'original');
    assert.equal(strictestWeights('open', 'original'), 'original');
    assert.equal(strictestWeights('original', 'open'), 'original');
    assert.equal(strictestWeights('open', undefined), 'open');
    assert.equal(strictestWeights('open', 'open'), 'open');
  });

  it('says it beside the agent’s day, after its models and route', () => {
    assert.equal(agentWeightsText('original'), 'only nodes that state the original weights');
    assert.equal(agentWeightsText('open'), 'only nodes that state where their weights come from');
    assert.equal(agentDayLine({ name: 'auditor', cap: '0.50', spent: '0.010000', left: '0.490000', models: ['llama-3.3-70b'], route: 'privacy', weights: 'original' }),
      'auditor: $0.010000 of $0.50 spent today (UTC), $0.490000 left; may use llama-3.3-70b; every request sealed to an enclave this router verified, or refused; only nodes that state the original weights');
    assert.equal(agentDayLine({ name: 'scout', cap: null, spent: '0.000000', left: null, weights: 'open' }), 'scout: $0.000000 spent today (UTC), no limit; only nodes that state where their weights come from');
  });

  it('lists an agent kept to some builds before it spends anything', () => {
    assert.deepEqual(new AgentBook(new Map()).list(Date.now(), ['scout']).map((a) => [a.name, a.cap, a.spent]), [['scout', null, 0n]]);
  });

  it('is read by the router and the CLI, and the docs and help name it', () => {
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.match(cli, /agentWeights: parseAgentWeights\(flag\('agent-weights', process\.env\.ORRERY_AGENT_WEIGHTS\)\)/);
    assert.match(cli, /--agent-weights <name=original\|open,…>/);
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /strictestWeights\(weightsAsked\.weights, agentWeights\)/);
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    assert.match(docs, /<tr><td><code>--agent-weights<\/code><\/td>/);
    assert.match(docs, /ORRERY_AGENT_WEIGHTS/);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AgentBook, agentRouteText, parseAgentRoutes } from '../src/router/agents.ts';
import { routeNamed, ROUTES } from '../src/router/policy.ts';
import { agentDayLine } from '../src/doctor.ts';

describe('a route per agent (--agent-route)', () => {
  it('reads name=route, with a model suffix or a route name, and refuses anything else at start', () => {
    assert.deepEqual([...parseAgentRoutes('inbox=private, coder=cheap,scout=NEAR,quick=fast,judge=trusted,saver=floor')], [['inbox', 'privacy'], ['coder', 'price'], ['scout', 'near'], ['quick', 'speed'], ['judge', 'reputation'], ['saver', 'price']]);
    for (const r of ROUTES) assert.equal(parseAgentRoutes(`a=${r}`).get('a'), r);
    assert.equal(parseAgentRoutes(undefined).size, 0);
    assert.equal(parseAgentRoutes(' ').size, 0);
    for (const bad of ['inbox', 'inbox=', 'inbox=secret', 'a b=private', 'inbox=private:cheap', 'x=constructor', 'x=toString'])
      assert.throws(() => parseAgentRoutes(bad), /--agent-route takes name=route, comma-separated \(inbox=private,coder=cheap\), where a route is private, cheap, fast, trusted, floor, auto, price, speed, reputation, privacy, burn or near/);
  });

  it('names a route the way a suffix or the route itself does, and nothing else', () => {
    assert.equal(routeNamed('private'), 'privacy');
    assert.equal(routeNamed(' Cheap '), 'price');
    assert.equal(routeNamed('burn'), 'burn');
    for (const w of ['', 'lan', 'holder', 'open', 'original', 'constructor', '__proto__', 'hasOwnProperty']) assert.equal(routeNamed(w), null, w);
  });

  it('says the route beside the agent’s day, the privacy route as sealed or refused', () => {
    assert.equal(agentRouteText('privacy'), 'every request sealed to an enclave this router verified, or refused');
    assert.equal(agentRouteText('price'), 'every request by the price route');
    assert.equal(agentDayLine({ name: 'inbox', cap: null, spent: '0.000000', left: null, route: 'privacy' }), 'inbox: $0.000000 spent today (UTC), no limit; every request sealed to an enclave this router verified, or refused');
    assert.equal(agentDayLine({ name: 'researcher', cap: '0.000020', spent: '0.000005', left: '0.000015', models: ['llama-3.3-70b'] }), 'researcher: $0.000005 of $0.000020 spent today (UTC), $0.000015 left; may use llama-3.3-70b');
  });

  it('lists an agent the router keeps to a route even before it spends anything', () => {
    const book = new AgentBook(new Map([['researcher', 20n]]));
    assert.deepEqual(book.list(Date.now(), ['inbox', 'researcher']).map((a) => [a.name, a.cap, a.spent]), [['inbox', null, 0n], ['researcher', 20n, 0n]]);
    assert.deepEqual(book.list().map((a) => a.name), ['researcher']);
  });

  it('is read by the router and the CLI, and the docs and help name it', () => {
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.match(cli, /agentRoutes: parseAgentRoutes\(flag\('agent-route', process\.env\.ORRERY_AGENT_ROUTES\)\)/);
    assert.match(cli, /--agent-route <name=route,…>/);
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    assert.match(docs, /<tr><td><code>--agent-route<\/code><\/td>/);
    assert.match(docs, /ORRERY_AGENT_ROUTES/);
  });
});

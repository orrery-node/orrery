import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agentQuoteLine } from '../src/router/agents.ts';
import { handle } from '../src/mcp.ts';

const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });

describe('a quote asked as an agent (/orrery/quote?agent=)', () => {
  it('says the builds it is held to and how many such requests what is left of its day buys at the cheapest', () => {
    assert.equal(agentQuoteLine({ name: 'auditor', model: 'llama-3.3-70b', weights: 'original', day: { cap: 500_000n, left: 490_000n }, cheapest: 397n }),
      'As agent auditor: only nodes that state the original weights; $0.490000 of $0.500000 left today (UTC), about 1,234 of these at the cheapest.');
    assert.equal(agentQuoteLine({ name: 'scout', model: 'llama-3.3-70b', weights: 'open', day: null, cheapest: 397n }), 'As agent scout: only nodes that state where their weights come from.');
    assert.equal(agentQuoteLine({ name: 'free', model: 'm', day: { cap: 10n, left: 10n }, cheapest: 0n }), 'As agent free: $0.000010 of $0.000010 left today (UTC), and the cheapest is free.');
    assert.equal(agentQuoteLine({ name: 'nobody', model: 'm', day: null, cheapest: 5n }), 'As agent nobody: no limit or setting of its own, so priced as any request.');
  });

  it('says a spent day as spent, with no count, and a day too short for one at the cheapest as that', () => {
    assert.equal(agentQuoteLine({ name: 'researcher', model: 'llama-3.3-70b', day: { cap: 20n, left: 2n }, cheapest: 397n }),
      'As agent researcher: $0.000002 of $0.000020 left today (UTC), not enough for one of these at the cheapest ($0.000397).');
    assert.equal(agentQuoteLine({ name: 'researcher', model: 'llama-3.3-70b', day: { cap: 1000n, left: 397n }, cheapest: 397n }),
      'As agent researcher: $0.000397 of $0.001000 left today (UTC), about 1 of these at the cheapest.');
    assert.equal(agentQuoteLine({ name: 'researcher', model: 'llama-3.3-70b', day: { cap: 20n, left: 0n }, cheapest: 397n }),
      'As agent researcher: its $0.000020 for today (UTC) is spent; it can spend again from 00:00 UTC.');
  });

  it('prices an agent on the privacy route only where an enclave was verified, and says when none serving the model has one', () => {
    assert.equal(agentQuoteLine({ name: 'inbox', model: 'llama-3.3-70b', route: 'privacy', sealed: { nodes: 1, of: 3 }, day: null }),
      'As agent inbox: sealed to an enclave this router verified, 1 of 3 nodes serving llama-3.3-70b.');
    assert.equal(agentQuoteLine({ name: 'inbox', model: 'deepseek-v3', route: 'privacy', sealed: { nodes: 0, of: 2 }, day: null }),
      'As agent inbox: sealed to an enclave this router verified, and none of the 2 nodes serving deepseek-v3 has one, so a request from it is refused before anything is sent.');
    assert.equal(agentQuoteLine({ name: 'inbox', model: 'solo', route: 'privacy', sealed: { nodes: 0, of: 1 }, day: null }),
      'As agent inbox: sealed to an enclave this router verified, and none of the node serving solo has one, so a request from it is refused before anything is sent.');
    assert.equal(agentQuoteLine({ name: 'inbox', model: 'nobody-serves', route: 'privacy', sealed: { nodes: 0, of: 0 }, day: null }),
      'As agent inbox: every request sealed to an enclave this router verified, or refused.');
    assert.equal(agentQuoteLine({ name: 'coder', model: 'm', route: 'price', sealed: { nodes: 0, of: 4 }, day: null }), 'As agent coder: every request by the price route.');
  });

  it('the quote tool of orrery mcp --agent asks as that agent, and without one asks as nobody', async () => {
    const asked: string[] = [];
    const fetchFn = async (url: string) => {
      asked.push(url);
      return reply({ text: 'quote' });
    };
    await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'quote', arguments: { model: 'llama-3.3-70b' } } }, 'http://r', fetchFn as never, '0', 'coder');
    await handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'quote', arguments: { model: 'llama-3.3-70b' } } }, 'http://r', fetchFn as never, '0');
    assert.match(asked[0], /[?&]agent=coder(&|$)/);
    assert.doesNotMatch(asked[1], /agent=/);
  });

  it('is read by the router from the query, the header or the key, and the docs name it', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /const agentQ = url\.searchParams\.get\('agent'\) \|\| \(req\.headers\['x-orrery-agent'\]/);
    assert.match(server, /const weightsAskQ = strictestWeights\(weightsQ\.weights, agentWQ\)/);
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    assert.match(docs, /<code>GET \/orrery\/quote\?model=…&amp;agent=&lt;name&gt;<\/code> prices a request the way that agent is answered/);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handle, HOLDERS_ONLY_ASK_HINT, holderAnswerText, holderModelsStatusText, holderModelText, spendText, holderStatusText, lanStatusText, mcpNear, nearDefaultLine, nearStatusText } from '../src/mcp.ts';
import { LAN_ONLY_NOT_LISTENING, lanQuoteLine } from '../src/router/policy.ts';

type Reply = { ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> };
const reply = (body: unknown, status = 200): Reply => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });
const ask = async (args: Record<string, unknown>) => {
  const sent: Record<string, string>[] = [];
  const fetchFn = async (_url: string, init?: { headers?: Record<string, string> }) => {
    sent.push(init?.headers ?? {});
    return reply({ choices: [{ message: { content: 'Hello.' } }] });
  };
  await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: args } }, 'http://r', fetchFn as never, '0');
  return sent.at(-1) ?? {};
};

describe('one request kept on this network, through orrery mcp', () => {
  it('lan_only on the ask tool sends x-orrery-lan-only, and nothing when it is not set', async () => {
    assert.equal((await ask({ model: 'm', prompt: 'hi', lan_only: true }))['x-orrery-lan-only'], '1');
    assert.equal((await ask({ model: 'm', prompt: 'hi' }))['x-orrery-lan-only'], undefined);
    assert.equal((await ask({ model: 'm', prompt: 'hi', lan_only: 'yes' }))['x-orrery-lan-only'], undefined);
  });

  it('the ask tool offers lan_only and says what it does', async () => {
    const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'http://r', (async () => reply({})) as never, '0')) as { result: { tools: { name: string; inputSchema: { properties: Record<string, { type: string; description: string }> } }[] } };
    const lan = r.result.tools.find((t) => t.name === 'ask')?.inputSchema.properties.lan_only;
    assert.equal(lan?.type, 'boolean');
    assert.match(lan?.description ?? '', /keep this one request on the router's own network/);
  });

  it('a router that does not listen on its network says why the request went nowhere', () => {
    assert.match(LAN_ONLY_NOT_LISTENING, /does not listen on it \(start it with --lan-listen\)/);
  });

  it('lan_only on the quote tool asks the router to price only the nodes on its network', async () => {
    const asked: string[] = [];
    const fetchFn = async (url: string) => {
      asked.push(url);
      return reply({ text: 'quote' });
    };
    await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'quote', arguments: { model: 'gpt-oss-120b', lan_only: true } } }, 'http://r', fetchFn as never, '0');
    await handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'quote', arguments: { model: 'gpt-oss-120b' } } }, 'http://r', fetchFn as never, '0');
    assert.match(asked[0], /[?&]lan=1(&|$)/);
    assert.doesNotMatch(asked[1], /lan=/);
  });

  it('a quote kept to this network says what it priced, and why nothing when nothing', () => {
    assert.equal(lanQuoteLine(1, true), 'on this network only: the node reached here, priced; a request kept here asks no node elsewhere');
    assert.equal(lanQuoteLine(2, true), 'on this network only: the 2 nodes reached here, priced; a request kept here asks no node elsewhere');
    assert.equal(lanQuoteLine(0, true), 'on this network only: no node reached here lists this model, so a request kept here would be refused (503 lan_only)');
    assert.match(lanQuoteLine(0, false), /does not listen on it \(start it with --lan-listen\)/);
  });

  it('the status tool says what the router reaches on its own network and whether lan_only can work', () => {
    assert.equal(lanStatusText(null), '');
    assert.equal(lanStatusText({ nodes: 1 }), 'this network: 1 node reached directly; add lan_only (or :lan to the model) to keep a request here');
    assert.equal(lanStatusText({ nodes: 2, refused: 6 }), 'this network: 2 nodes reached directly; add lan_only (or :lan to the model) to keep a request here; 6 kept here refused so far');
    assert.equal(lanStatusText({ nodes: 0 }), 'this network: no node reached directly yet; a request kept here would be refused until a node says where it is');
    assert.equal(lanStatusText({ nodes: 1, only: true }), 'this network: 1 node reached directly; --lan-only: every request stays here');
    assert.equal(lanStatusText({ nodes: 1, unsigned: ['Halo Compute'] }), 'this network: 1 node reached directly; add lan_only (or :lan to the model) to keep a request here; not followed: Halo Compute (its beacon was not signed by the node key on its listing)');
    assert.equal(lanStatusText({ nodes: 1, unsigned: [] }), 'this network: 1 node reached directly; add lan_only (or :lan to the model) to keep a request here');
  });
});

describe('an agent told where its answer came from', () => {
  const answered = async (lan: boolean) => {
    const headers: Record<string, string> = { 'x-orrery-provider': 'HaLoAddr1111111111111111111111111111111111', 'x-orrery-provider-name': 'Halo%20Compute', 'x-orrery-route': 'auto', 'x-orrery-cost': '0.000010', 'x-orrery-ttft-ms': '120', ...(lan ? { 'x-orrery-lan': '1' } : {}) };
    const fetchFn = async () => ({ ok: true, status: 200, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, json: async () => ({ choices: [{ message: { content: 'Hello.' } }] }) });
    const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'm', prompt: 'hi' } } }, 'http://r', fetchFn as never, '0')) as { result: { content: { text: string }[] } };
    return r.result.content[0].text;
  };

  it('the ask tool says a node answered on this network, at its address there, and nothing about it otherwise', async () => {
    assert.match(await answered(true), /\u2014 answered by Halo Compute \(HaLoAd\u2026\) on this network, at its address there, in 120 ms via route auto/);
    assert.match(await answered(false), /\u2014 answered by Halo Compute \(HaLoAd\u2026\) in 120 ms via route auto/);
    assert.doesNotMatch(await answered(false), /on this network/);
  });
});

describe('an agent told about the near route', () => {
  it('the status tool says :near asks the nodes here first while one is reached and requests are not kept here already', () => {
    assert.equal(nearStatusText({ nodes: 1 }), 'this network: add :near to the model to ask that node first for one request; a model none of them serves is still answered by the rest');
    assert.equal(nearStatusText({ nodes: 2 }), 'this network: add :near to the model to ask those 2 nodes first for one request; a model none of them serves is still answered by the rest');
    assert.equal(nearStatusText({ nodes: 0 }), '');
    assert.equal(nearStatusText({ nodes: 1, only: true }), '');
    assert.equal(nearStatusText({ nodes: 1, first: true }), '');
    assert.equal(nearStatusText(null), '');
  });
});

describe('orrery mcp --near', () => {
  it('sends every call by the near route, and nothing extra without it', async () => {
    const sent: Record<string, string>[] = [];
    const fetchFn = async (_url: string, init?: { headers?: Record<string, string> }) => {
      sent.push(init?.headers ?? {});
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: 'Hello.' } }] }) };
    };
    await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'm', prompt: 'hi' } } }, 'http://r', fetchFn as never, '0', null, { near: true });
    assert.equal(sent.at(-1)?.['x-orrery-route'], 'near');
    await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'm', prompt: 'hi' } } }, 'http://r', fetchFn as never, '0', null);
    assert.equal(sent.at(-1)?.['x-orrery-route'], undefined);
  });
});

describe('an agent told its call went near by default', () => {
  it('says so only when --near chose the route, not when the model named it or another route answered', () => {
    const said = '\n\u2014 sent by the near route because this server runs with --near; put a route on the model (:cheap, :fast, :lan) to choose another';
    assert.equal(nearDefaultLine({ near: true }, 'qwen3-32b', 'near'), said);
    assert.equal(nearDefaultLine({ near: true }, 'qwen3-32b:near', 'near'), '');
    assert.equal(nearDefaultLine({ near: true }, 'qwen3-32b:cheap', 'price'), '');
    assert.equal(nearDefaultLine({}, 'qwen3-32b', 'near'), '');
    assert.equal(nearDefaultLine({ near: true }, 'qwen3-32b', null), '');
  });
});

describe('turning on the near route for orrery mcp', () => {
  it('takes --near on the command line or ORRERY_NEAR=1 in the environment, and nothing else', () => {
    assert.equal(mcpNear(['node', 'cli', 'mcp', '--near'], {}), true);
    assert.equal(mcpNear(['node', 'cli', 'mcp'], { ORRERY_NEAR: '1' }), true);
    assert.equal(mcpNear(['node', 'cli', 'mcp'], { ORRERY_NEAR: 'yes' }), false);
    assert.equal(mcpNear(['node', 'cli', 'mcp'], {}), false);
  });
});

describe('the status tool saying what $OREY gets an agent on this network', () => {
  it('names the nodes here that give the holder price, with the discount, and that :near asks them first; nothing without one', () => {
    assert.equal(holderStatusText({ holderHere: [{ name: 'Halo Compute', off: 3500 }] }), 'this network: your $OREY gets the holder price here at Halo Compute (\u221235%); :near asks it first');
    assert.equal(holderStatusText({ holderHere: [{ name: 'Halo Compute', off: 3500 }, { name: 'Vault Nine', off: 1000 }] }), 'this network: your $OREY gets the holder price here at Halo Compute (\u221235%), Vault Nine (\u221210%); :near asks them first');
    assert.equal(holderStatusText({ holderHere: [] }), '');
    assert.equal(holderStatusText({}), '');
    assert.equal(holderStatusText(null), '');
  });
});

describe('the models tool on models kept for $OREY holders', () => {
  it('says at how many nodes a model is for holders only and whether this wallet gets in', () => {
    assert.equal(holderModelText({ nodes: 1, open_to_you: 1 }), '  \u00b7  open to $OREY holders only at 1 node: your wallet gets in');
    assert.equal(holderModelText({ nodes: 3, open_to_you: 2 }), '  \u00b7  open to $OREY holders only at 3 nodes: your wallet gets in at 2');
    assert.equal(holderModelText({ nodes: 2, open_to_you: 0 }), '  \u00b7  open to $OREY holders only at 2 nodes: your wallet does not get the holder price there yet');
    assert.equal(holderModelText(undefined), '');
  });

  it('tells a wallet without the holder price when the model opens to every wallet, where a holders-first window keeps it', () => {
    assert.equal(holderModelText({ nodes: 1, open_to_you: 0, opens_at: '2026-12-06T16:46:20.000Z' }), '  \u00b7  open to $OREY holders only at 1 node: your wallet does not get the holder price there yet; it opens to every wallet at 6 Dec 16:46 UTC');
    assert.equal(holderModelText({ nodes: 2, open_to_you: 0, opens_at: '2026-12-12T00:00:00.000Z' }), '  \u00b7  open to $OREY holders only at 2 nodes: your wallet does not get the holder price there yet; the first of them opens to every wallet at 12 Dec 00:00 UTC');
    assert.equal(holderModelText({ nodes: 1, open_to_you: 1, opens_at: '2026-12-12T00:00:00.000Z' }), '  \u00b7  open to $OREY holders only at 1 node: your wallet gets in');
  });
});

describe('the ask tool refused a model kept for $OREY holders', () => {
  it('gives the reason and points the agent at the models tool', async () => {
    const fetchFn = (async () => new Response(JSON.stringify({ error: { code: 'holders_only', message: 'gemma-3-27b-early on this node is open to $OREY holders only, from 0.1% of the supply' } }), { status: 403, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'gemma-3-27b-early', prompt: 'hi', patience: 0 } } }, 'http://127.0.0.1:1', fetchFn, '0')) as { result: { content: { text: string }[]; isError?: boolean } };
    assert.equal(out.result.content[0].text, `the router could not answer: gemma-3-27b-early on this node is open to $OREY holders only, from 0.1% of the supply\n${HOLDERS_ONLY_ASK_HINT}`);
    assert.equal(out.result.isError, true);
  });
});

describe('the status tool on models kept for $OREY holders', () => {
  it('names them, at how many nodes, and where this wallet gets in', () => {
    assert.equal(holderModelsStatusText([{ holdersOnly: { models: ['gemma-3-27b-early'], youGetIn: true } }, {}]), 'kept for $OREY holders: gemma-3-27b-early at 1 node; your wallet gets in at it');
    assert.equal(holderModelsStatusText([{ holdersOnly: { models: ['a'], youGetIn: true } }, { holdersOnly: { models: ['a', 'b'], youGetIn: false } }]), 'kept for $OREY holders: a, b at 2 nodes; your wallet gets in at 1 of them');
    assert.equal(holderModelsStatusText([{}]), '');
    assert.equal(holderModelsStatusText(undefined), '');
  });
});

describe('the spend tool on answers from models kept for $OREY holders', () => {
  it('says how many came from them, under what holding took off', () => {
    const row = { key: 'm', answers: 2, inputTokens: 2, outputTokens: 2, usd: '0.000002', cacheKept: 0 };
    const out = spendText({ since: '24h', by: 'model', rows: [row], total: { ...row, key: 'total' }, held: { answers: 2, line: 'Holding $OREY took $0.000001 off 2 of these answers.' }, holdersOnly: { answers: 1, line: 'One of these answers came from a model its node keeps for $OREY holders.' } } as never);
    assert.ok(out.endsWith('Holding $OREY took $0.000001 off 2 of these answers.\nOne of these answers came from a model its node keeps for $OREY holders.'), out);
  });
});

describe('the ask tool on what $OREY did for an answer', () => {
  it('names the holder price and a model kept for holders from the router headers, and says nothing without them', () => {
    const h = (o: Record<string, string>) => new Headers(o);
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-holders-only': '1' })), ' at your $OREY holder price (\u221235%), from a model this node keeps for $OREY holders');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '2000' })), ' at your $OREY holder price (\u221220%)');
    assert.equal(holderAnswerText(h({})), '');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-ahead': '2' })), ' at your $OREY holder price (\u221235%), ahead of 2 in line at a busy node');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-holders-only': '1', 'x-orrery-ahead': '1' })), ' at your $OREY holder price (\u221235%), from a model this node keeps for $OREY holders, ahead of 1 in line at a busy node');
  });
});

describe('the status tool saying what $OREY did for an agent on this network so far', () => {
  it('counts the answers here at the holder price and names the routers here that let its wallet into their map', async () => {
    const { holderStatusText: held, holderMapStatusText } = await import('../src/mcp.ts');
    const here = [{ name: 'Halo Compute', off: 3500 }];
    assert.equal(held({ holderHere: here, held: 1 }), 'this network: your $OREY gets the holder price here at Halo Compute (\u221235%); :near asks it first; 1 answer here came at it since the router started');
    assert.equal(held({ holderHere: here, held: 4 }), 'this network: your $OREY gets the holder price here at Halo Compute (\u221235%); :near asks it first; 4 answers here came at it since the router started');
    assert.equal(held({ holderHere: here, held: 0 }), 'this network: your $OREY gets the holder price here at Halo Compute (\u221235%); :near asks it first');
    assert.equal(holderMapStatusText([{ url: 'http://192.168.1.30:8787', lanHolderIn: true }, { url: 'http://192.168.1.31:8787' }]), 'this network: 1 router here keeps its map for $OREY holders and let this wallet in: http://192.168.1.30:8787');
    assert.equal(holderMapStatusText([{ url: 'a' }]), '');
    assert.equal(holderMapStatusText(undefined), '');
  });
});

import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { oneForTools } from '../src/desk/carry.ts';
import { readOwnStatus } from '../src/provider/console.ts';
import { KeepLoaded, type OllamaFetch } from '../src/provider/loaded.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { refusal, refusedText } from '../src/provider/refusal.ts';
import { handsTools, noToolsLine, NoTools, readNoTools, TOOLS_FORGET_MS, usesTools } from '../src/provider/tools.ts';

// An agent hands the model tools with every step. Where a model server cannot let the model use them, the node says so.
const closing: (() => void)[] = [];
after(() => { for (const c of closing) c(); });
const LOOK = [{ type: 'function', function: { name: 'look', parameters: { type: 'object' } } }];
const OLLAMA = '{"error":{"message":"registry.ollama.ai/library/gemma:7b does not support tools","type":"api_error"}}';
const VLLM = '{"object":"error","message":"\\"auto\\" tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set","code":400}';
const LLAMA_CPP = '{"error":{"code":500,"message":"tools param requires --jinja flag","type":"server_error"}}';

describe('what a refusal says when tools are the reason', () => {
  const offer = { id: 'gemma-7b', upstreamModel: 'gemma:7b', context: 8_192 };

  it('is known from the words of Ollama, vLLM and llama.cpp, and only for a request that handed it tools', () => {
    for (const [status, text] of [[400, OLLAMA], [400, VLLM], [500, LLAMA_CPP]] as const) {
      const r = refusal(status, text, offer, true);
      // 502, so a router that does not know the code yet asks the next node, as it always did.
      assert.deepEqual([r.kind, r.status, r.code, r.message], ['tools', 502, 'tools_not_supported', 'this model cannot use tools on this node'], text);
      assert.match(r.log, /^the model server cannot let gemma:7b use tools \(\d+\): requests that hand it some go to other nodes from here on\. In Ollama .*--jinja$/);
      assert.equal(refusal(status, text, offer).kind, 'other');
    }
    assert.equal(refusal(400, 'bad input near "does it support tools? no"', offer, true).kind, 'other');
    assert.equal(refusedText({ tools: 2 }), '2 in the last 24 h: 2 with tools it cannot use');
    assert.deepEqual([{}, { tools: [] }, { tools: 'look' }, { tools: LOOK }].map(handsTools), [false, false, false, true]);
  });

  it('is believed for six hours, until the model does use one, or until its server went away', () => {
    let now = 0;
    const n = new NoTools(() => now);
    n.mark('b'); n.mark('a');
    assert.deepEqual(n.list(), ['a', 'b']);
    n.clear('a');
    now = TOOLS_FORGET_MS;
    assert.deepEqual(n.list(), ['b']);
    now += 1;
    assert.deepEqual(n.list(), []);
    n.mark('c'); n.forget();
    assert.deepEqual(n.list(), []);
  });

  it('is read from /health as a list of names and as nothing else', () => {
    assert.deepEqual(readNoTools(['muse', 7, '', 'x'.repeat(201)]), ['muse']);
    assert.deepEqual([readNoTools([]), readNoTools('muse'), readNoTools(undefined)], [undefined, undefined, undefined]);
    assert.equal(noToolsLine([]), null);
    assert.match(noToolsLine(['a', 'b', 'c', 'd', 'e'])!, /^ {2}tools {17}a, b, c, d and 1 more cannot use tools in your model server/);
  });
});

describe('what Ollama says a model can do', () => {
  it('is asked once, and again when Ollama has been away', async () => {
    const asked: string[] = [], told: [string, boolean][] = [];
    let up = true;
    const fetchFn: OllamaFetch = async (url, init) => {
      if (!up) throw new Error('ECONNREFUSED');
      const path = new URL(url).pathname, ok = (v: unknown) => ({ ok: true, status: 200, json: async () => v });
      if (path === '/api/ps') return ok({ models: [{ name: 'llama3.2:3b', expires_at: '2099-01-01T00:00:00Z' }] });
      if (path !== '/api/show') return ok({});
      const { model } = JSON.parse(init.body!) as { model: string };
      asked.push(model);
      return ok(model === 'old:1b' ? { details: {} } : { capabilities: model === 'gemma:7b' ? ['completion'] : ['completion', 'tools'] });
    };
    const k = new KeepLoaded({ baseUrl: 'http://127.0.0.1:1/v1', models: ['llama3.2:3b', 'gemma:7b', 'old:1b'], log: () => undefined, fetchFn, canUseTools: (m, can) => void told.push([m, can]) });
    await k.look();
    await k.look();
    assert.deepEqual(asked, ['llama3.2:3b', 'gemma:7b', 'old:1b']);
    // One that is too old to say leaves it to what it answers.
    assert.deepEqual(told, [['llama3.2:3b', true], ['gemma:7b', false]]);
    up = false;
    await k.look();
    up = true;
    await k.look();
    assert.equal(asked.length, 6);
    assert.deepEqual([usesTools(null), usesTools({ capabilities: [] }), usesTools({ capabilities: ['tools'] })], [null, null, true]);
  });
});

describe('a node whose model cannot use tools', () => {
  async function open(refuses: () => boolean) {
    const server = createServer((req, res) => {
      if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"object":"list","data":[{"id":"gemma:7b"}]}');
      let body = '';
      req.on('data', (c) => (body += c)).on('end', () => {
        if (refuses() && (JSON.parse(body) as { tools?: unknown }).tools) return void res.writeHead(400, { 'content-type': 'application/json' }).end(OLLAMA);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 2 } })}\n\ndata: [DONE]\n\n`);
      });
    });
    await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
    closing.push(() => { server.closeAllConnections(); server.close(); });
    const channel = Keypair.generate().publicKey, node = new ProviderNode({
      name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET, authority: Keypair.generate().publicKey.toBase58(),
      dataDir: mkdtempSync(join(tmpdir(), 'orrery-tools-')), upstream: { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` }, keepLoaded: false, redeem: { everySecs: 0 },
      models: [{ id: 'gemma-7b', upstreamModel: 'gemma:7b', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 2_000_000 } }],
    } as unknown as ProviderConfig), log: string[] = [];
    node.log = (l: string) => void log.push(l);
    const own = await node.listen(), port = (own.address() as AddressInfo).port;
    closing.push(() => { void node.close(); own.closeAllConnections(); });
    (node as unknown as { ledger: Map<string, unknown> }).ledger.set(channel.toBase58(), {
      channel: { payer: Keypair.generate().publicKey, provider: node.pda, sessionKey: Keypair.generate().publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 1n, closingAt: 0n },
      checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
    });
    const ask = async (tools?: unknown) => {
      const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel.toBase58() }, body: JSON.stringify({ model: 'gemma-7b', max_tokens: 40, messages: [{ role: 'user', content: 'Where is the key?' }], ...(tools ? { tools } : {}) }) });
      const text = await r.text();
      return [r.status, r.ok ? 'answered' : (JSON.parse(text) as { error: { code: string } }).error.code];
    };
    return { log, ask, health: async () => (await (await fetch(`http://127.0.0.1:${port}/health`)).json()) as { noTools?: string[] }, status: async () => (await readOwnStatus(port, node.consoleKey()))! };
  }

  it('says so on /health and in its status after the first such request, and goes on answering plain questions', async () => {
    let refuses = true;
    const n = await open(() => refuses);
    assert.deepEqual([(await n.health()).noTools, (await n.status()).noTools], [undefined, undefined]);
    assert.deepEqual(await n.ask(LOOK), [502, 'tools_not_supported']);
    assert.deepEqual([(await n.health()).noTools, (await n.status()).noTools], [['gemma-7b'], ['gemma-7b']]);
    // What the server said, which can name what was asked, stays out of the log.
    assert.equal(n.log.filter((l) => l.startsWith('the model server cannot let gemma:7b use tools (400)')).length, 1);
    assert.equal(n.log.join('\n').includes('registry.ollama.ai'), false);
    refuses = false;
    const [status] = await n.ask(LOOK);
    assert.equal(status, 200);
    assert.equal((await n.health()).noTools, undefined);
  });

  it('answers a plain question while it says that it takes no tools', async () => {
    const n = await open(() => true);
    await n.ask(LOOK);
    assert.deepEqual(await n.ask(), [200, 'answered']);
    assert.deepEqual((await n.health()).noTools, ['gemma-7b']);
  });
});

describe('a list of nodes', () => {
  it('always names one that can use tools when there is one, and is otherwise as it was', () => {
    const can = (p: string) => p.startsWith('can');
    assert.deepEqual(oneForTools(['a', 'b', 'c', 'd', 'can', 'e'], can), ['a', 'b', 'can', 'c', 'd', 'e']);
    for (const l of [['a', 'can', 'b', 'c'], ['a', 'b', 'can'], ['a', 'b', 'c', 'd'], []]) assert.deepEqual(oneForTools(l, can), l);
  });
});

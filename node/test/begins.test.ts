// How soon a node begins to answer: taken by the node itself, and said to whoever runs it.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { beginsLine, beginsOf, beginsSentence, secs } from '../src/provider/begins.ts';
import { readOwnStatus } from '../src/provider/console.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';

const closing: (() => void)[] = [];
after(() => { for (const c of closing) c(); });
const said = (firstMs: number | undefined, model = 'llama3.2-3b') => ({ model, ...(firstMs === undefined ? {} : { firstMs }) });

describe('how soon a node begins', () => {
  it('is the middle one of a model\u2019s last nine waits, so one long prompt says little', () => {
    assert.deepEqual(beginsOf([1_500, 1_400, 30_000, 1_600, 1_450].map((ms) => said(ms))), [{ model: 'llama3.2-3b', ms: 1_500, of: 5 }]);
    // Newest first: a node that has moved to a better computer says so after five answers.
    const moved = (n: number) => beginsOf([...Array(n).fill(1_000), ...Array(20).fill(12_000)].map((ms: number) => said(ms)))[0];
    assert.deepEqual([moved(4), moved(5)], [{ model: 'llama3.2-3b', ms: 12_000, of: 9 }, { model: 'llama3.2-3b', ms: 1_000, of: 9 }]);
  });

  it('is said for each model, the longest wait first, and vectors have none', () => {
    const b = beginsOf([said(900, 'muse'), said(undefined, 'vectors'), said(11_200, 'glm'), said(1_100, 'muse')]);
    assert.deepEqual(b.map((x) => [x.model, x.ms, x.of]), [['glm', 11_200, 1], ['muse', 900, 2]]);
  });

  it('reads as a sentence, and says what helps only where it is long', () => {
    assert.equal(beginsLine([{ model: 'muse', ms: 1_480, of: 9 }]), '  begins in             1.5 s to the first word on muse (the middle of its last 9 answers)');
    assert.equal(beginsSentence([{ model: 'glm', ms: 10_730, of: 1 }, { model: 'muse', ms: 900, of: 2 }]), '11 s to the first word on glm, 0.9 s to the first word on muse (the middle of its last 2 answers). Whoever shares questions out asks nodes that begin sooner more often: a smaller model, or one the graphics card has room for, begins sooner');
    assert.deepEqual([beginsLine([]), beginsLine(undefined), beginsSentence([])], [null, null, null]);
    assert.deepEqual([3, 640, 9_949, 9_950, 61_000].map(secs), ['0.1 s', '0.6 s', '9.9 s', '10 s', '61 s']);
  });
});

describe('a node that has answered', () => {
  /** Opens the stream at once, as model servers do, and says its first word this much later. */
  async function modelServer(waitMs: () => number, first: Record<string, unknown> = { content: 'Hello' }) {
    const server = createServer((req, res) => {
      if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"object":"list","data":[{"id":"m:8b"}]}');
      req.resume().on('end', () => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const say = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
        say({ choices: [{ index: 0, delta: { role: 'assistant', content: '', refusal: null, tool_calls: [] } }] });
        setTimeout(() => {
          say({ choices: [{ index: 0, delta: first }] });
          setTimeout(() => {
            say({ choices: [{ index: 0, delta: { content: ' there' }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 2 } });
            res.end('data: [DONE]\n\n');
          }, 400);
        }, waitMs());
      });
    });
    await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
    closing.push(() => { server.closeAllConnections(); server.close(); });
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  }

  async function nodeOver(baseUrl: string) {
    const channel = Keypair.generate().publicKey, node = new ProviderNode({
      name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET, authority: Keypair.generate().publicKey.toBase58(),
      dataDir: mkdtempSync(join(tmpdir(), 'orrery-begins-')), upstream: { baseUrl }, keepLoaded: false, redeem: { everySecs: 0 },
      models: [{ id: 'm', upstreamModel: 'm:8b', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 2_000_000 } }],
    } as unknown as ProviderConfig), log: string[] = [];
    node.log = (l: string) => void log.push(l);
    const server = await node.listen(), port = (server.address() as AddressInfo).port;
    closing.push(() => { void node.close(); server.closeAllConnections(); });
    (node as unknown as { ledger: Map<string, unknown> }).ledger.set(channel.toBase58(), {
      channel: { payer: Keypair.generate().publicKey, provider: node.pda, sessionKey: Keypair.generate().publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 1n, closingAt: 0n },
      checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
    });
    const ask = async () => (await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel.toBase58() }, body: JSON.stringify({ model: 'm', max_tokens: 50, messages: [{ role: 'user', content: 'Which cat?' }] }) })).text();
    return { log, ask, status: async () => (await readOwnStatus(port, node.consoleKey()))! };
  }

  it('says how long its first word took: not the empty piece that opens a stream, and not the whole answer', async () => {
    const n = await nodeOver(await modelServer(() => 300));
    assert.deepEqual((await n.status()).begins, []);
    assert.match(await n.ask(), /Hello/);
    const [b] = (await n.status()).begins!;
    assert.deepEqual([b.model, b.of], ['m', 1]);
    assert.ok(b.ms >= 290 && b.ms < 650, String(b.ms));
    const line = n.log.find((l) => /^served m /.test(l))!;
    assert.match(line, / {2}first word 0\.[3-6] s$/);
  });

  it('counts a tool it asks for as its first word', async () => {
    const n = await nodeOver(await modelServer(() => 200, { tool_calls: [{ index: 0, id: 'c', type: 'function', function: { name: 'look', arguments: '{}' } }] }));
    await n.ask();
    const ms = (await n.status()).begins![0].ms;
    assert.ok(ms >= 190 && ms < 550, String(ms));
  });
});

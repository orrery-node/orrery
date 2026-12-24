// A long prompt is read before it is answered. The router waits for as long as one of that length may take, looks whether
// the node is still there, and stops when nobody waits any more; the node then stops its model.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { AskerLeft, firstWordMs, MOST_MS, whileItReads, WORD_MS } from '../src/reading.ts';
import { away } from '../src/router/patience.ts';

const closing: (() => void)[] = [];
after(() => closing.forEach((c) => c()));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A node that starts to answer after `ms`, unless it is told to stop. */
const reads = (ms: number) => (signal: AbortSignal) => new Promise<Response>((yes, no) => {
  const t = setTimeout(() => yes(new Response('hello')), ms);
  signal.addEventListener('abort', () => { clearTimeout(t); no(signal.reason as Error); });
});

describe('the wait for the first word', () => {
  it('goes by the length of the prompt, up to a limit, and gives a picture the time it takes to draw', () => {
    assert.ok(firstWordMs(12) < WORD_MS + 1_000);
    for (const [tokens, ms] of [[1_050, 22_277], [2_066, 45_532], [4_138, 124_175], [1_050, 28_118], [2_066, 64_217], [4_138, 154_574]]) assert.ok(firstWordMs(tokens) > ms, `${tokens} tokens took a small computer ${ms} ms`);
    assert.ok(firstWordMs(4_000) > firstWordMs(1_000));
    assert.equal(firstWordMs(500_000), MOST_MS);
    assert.ok(MOST_MS + 10_000 < 300_000, 'the node waits ten seconds longer than the router, and fetch gives up after five minutes');
    assert.ok(firstWordMs(8, 'image') > 120_000);
  });

  it('lasts while the node is there, and looks for it now and then', async () => {
    let looked = 0;
    const r = await whileItReads(reads(130), { mostMs: 5_000, firstMs: 30, everyMs: 30, there: async () => ++looked > 0 });
    assert.equal(await r.text(), 'hello');
    assert.ok(looked >= 2, `${looked}`);
    const had = looked;
    await sleep(80);
    assert.equal(looked, had, 'nobody looks once the answer began');
  });

  it('asks nothing extra when the answer begins at once', async () => {
    await whileItReads(reads(5), { mostMs: 5_000, firstMs: 60, there: async () => assert.fail('looked') as never });
  });

  it('ends when the node is gone twice in a row, or when the time is up, as a node that is away', async () => {
    const t0 = Date.now(), seen = [true, false, true, false, false];
    await assert.rejects(whileItReads(reads(9_000), { mostMs: 5_000, firstMs: 10, everyMs: 10, there: async () => seen.shift() ?? false }), (e) => away(e) && /it was gone while it read the prompt/.test((e as Error).message));
    assert.equal(seen.length, 0, 'one look that failed was not enough');
    await assert.rejects(whileItReads(reads(9_000), { mostMs: 5_000, firstMs: 10, there: () => Promise.reject(new Error('fetch failed')) }), away);
    await assert.rejects(whileItReads(reads(9_000), { mostMs: 60, firstMs: 10, everyMs: 10, there: async () => true }), (e) => away(e) && (e as Error).message === 'timeout after 60ms');
    assert.ok(Date.now() - t0 < 2_000);
  });

  it('ends at once when whoever asked has left', async () => {
    const left = new AbortController(), t0 = Date.now();
    setTimeout(() => left.abort(new AskerLeft('gone')), 20);
    await assert.rejects(whileItReads(reads(9_000), { mostMs: 9_000, left: left.signal }), AskerLeft);
    await assert.rejects(whileItReads(async () => assert.fail('asked') as never, { mostMs: 9_000, left: left.signal }), AskerLeft, 'and nothing is sent for somebody who left before it asked');
    assert.ok(Date.now() - t0 < 2_000);
  });

  it('at a node: the model stops when the router leaves before the first word, nothing is owed, and the next is answered', async () => {
    const at: { cut: number; begun: number } = { cut: 0, begun: 0 };
    let hold = true;
    const model: Server = createServer((req, res) => {
      req.resume();
      if (req.method !== 'POST') return void res.end('{"data":[]}');
      at.begun += 1;
      res.on('close', () => (at.cut += res.writableFinished ? 0 : 1));
      if (hold) return;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'hello' } }], usage: { prompt_tokens: 10, completion_tokens: 10 } })}\n\ndata: [DONE]\n\n`);
    });
    await new Promise<void>((r) => model.listen(0, '127.0.0.1', r));
    closing.push(() => { model.closeAllConnections(); model.close(); });
    const node = new ProviderNode({
      name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET, keepLoaded: false,
      authority: Keypair.generate().publicKey.toBase58(), dataDir: mkdtempSync(join(tmpdir(), 'orrery-reading-')), upstream: { baseUrl: `http://127.0.0.1:${(model.address() as AddressInfo).port}/v1` },
      models: [{ id: 'm', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 1_000_000 } }], redeem: { everySecs: 3_600 },
    } as ProviderConfig);
    node.log = () => undefined;
    const server = await node.listen(), ledger = (node as unknown as { ledger: Map<string, { owed: bigint }> }).ledger, key = Keypair.generate().publicKey, channel = Keypair.generate().publicKey.toBase58();
    closing.push(() => { void node.close(); server.closeAllConnections(); });
    ledger.set(channel, {
      channel: { payer: key, provider: node.pda, sessionKey: key, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 0n, closingAt: 0n },
      checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
    } as never);
    const off = new AbortController();
    const ask = (signal?: AbortSignal) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-orrery-channel': channel }, body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'Read this.' }] }) });
    const cut = ask(off.signal).then(() => 'answered', () => 'left');
    for (let i = 0; i < 300 && !at.begun; i++) await sleep(10);
    off.abort();
    assert.equal(await cut, 'left');
    for (let i = 0; i < 300 && !at.cut; i++) await sleep(10);
    assert.deepEqual(at, { begun: 1, cut: 1 });
    hold = false;
    assert.match(await (await ask()).text(), /hello/);
    assert.equal(ledger.get(channel)!.owed, 20n, 'the second answer alone');
    assert.equal(at.cut, 1);
  });
});

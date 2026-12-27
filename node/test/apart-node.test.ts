// A real node in front of a stand-in model server that remembers every prompt it has read: what goes to that server, and
// what comes back to somebody who guesses a prompt another wallet had sent.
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

const closing: (() => void)[] = [];
after(() => { for (const c of closing) c(); });
const nap = (ms: number) => new Promise((go) => setTimeout(go, ms));

/** Reads 200 tokens in 600 ms, one it knows at once, and says so in every way a server can. */
async function modelServer(owner?: string) {
  const known = new Set<string>(), asked: { salt?: string; body: Record<string, unknown>; cached: number }[] = [];
  let left = 0;
  const server: Server = createServer((req, res) => {
    if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'list', data: [{ id: 'm:8b', ...(owner ? { owned_by: owner } : {}) }] }));
    if (req.url !== '/v1/chat/completions') return void res.writeHead(404).end();
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d)).on('end', async () => {
      const body = JSON.parse(Buffer.concat(parts).toString()) as Record<string, unknown>, key = `${body.cache_salt ?? ''}|${JSON.stringify(body.messages)}`, cached = known.has(key) ? 199 : 0;
      known.add(key);
      asked.push({ salt: body.cache_salt as string | undefined, body, cached });
      let whole = false;
      res.on('close', () => { if (!whole) left += 1; });
      await nap(cached ? 5 : 600);
      const say = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      say({ choices: [{ index: 0, delta: { content: 'Hel' } }] });
      if (JSON.stringify(body.messages).includes('slowly')) await nap(1_000);
      say({ choices: [{ index: 0, delta: { content: 'lo' }, finish_reason: 'stop' }], timings: { cache_n: cached, prompt_n: 200 - cached, prompt_ms: cached ? 5 : 600 } });
      say({ choices: [], usage: { prompt_tokens: 200, completion_tokens: 2, total_tokens: 202, prompt_tokens_details: { cached_tokens: cached }, cost: cached ? 0.1 : 1 }, timings: { cache_n: cached } });
      res.write('data: [DONE]\n\n');
      whole = true;
      res.end();
    });
  });
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  closing.push(() => { server.closeAllConnections(); server.close(); });
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked, left: () => left };
}

/** Reads message by message, 0.4 ms for each four letters it has not just read, and keeps what it read for everybody. */
async function reader() {
  const known = new Set<string>(), bodies: Record<string, unknown>[] = [];
  const server: Server = createServer((req, res) => {
    if (req.url !== '/v1/chat/completions') return void res.writeHead(req.url === '/v1/models' ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'list', data: [{ id: 'm:8b', owned_by: 'library' }] }));
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d)).on('end', async () => {
      const body = JSON.parse(Buffer.concat(parts).toString()) as { messages: { content: string }[] };
      bodies.push(body as never);
      let start = '', fresh = 0, all = 0;
      for (const m of body.messages) {
        const n = Math.ceil(JSON.stringify(m).length / 4);
        start += JSON.stringify(m);
        all += n;
        if (!known.has(start)) fresh += n;
        known.add(start);
      }
      await nap(fresh * 0.4);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: all, completion_tokens: 1, total_tokens: all + 1, prompt_tokens_details: { cached_tokens: all - fresh } } })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  closing.push(() => { server.closeAllConnections(); server.close(); });
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bodies };
}

async function nodeOver(base: string, over: Partial<ProviderConfig['upstream']> = {}, cachedInput?: number) {
  const node = new ProviderNode({
    name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET,
    authority: Keypair.generate().publicKey.toBase58(), dataDir: mkdtempSync(join(tmpdir(), 'orrery-apart-')), upstream: { baseUrl: `${base}/v1`, ...over }, keepLoaded: false,
    models: [{ id: 'm', upstreamModel: 'm:8b', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 1_000_000, ...(cachedInput === undefined ? {} : { cachedInput }) } }], redeem: { everySecs: 3_600 },
  } as ProviderConfig);
  node.log = () => undefined;
  const server = await node.listen();
  closing.push(() => { void node.close(); server.closeAllConnections(); });
  const port = (server.address() as AddressInfo).port, ledger = (node as unknown as { ledger: Map<string, { owed: bigint } & Record<string, unknown>> }).ledger;
  const wallet = () => {
    const channel = Keypair.generate().publicKey.toBase58();
    ledger.set(channel, {
      channel: { payer: Keypair.generate().publicKey, provider: node.pda, sessionKey: Keypair.generate().publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 0n, closingAt: 0n },
      checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
    });
    /** One question, its text long enough to be about 200 tokens. */
    return async (about: string, more: Record<string, unknown> = {}, signal?: AbortSignal) => {
      const t0 = performance.now();
      const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-orrery-channel': channel }, body: JSON.stringify({ model: 'm', max_tokens: 10, messages: [{ role: 'user', content: `${about} `.repeat(800).slice(0, 800) }], ...more }) });
      const ms = performance.now() - t0, text = await r.text(), l = ledger.get(channel)!, cost = l.owed;
      // Paid, as a router pays after each answer.
      Object.assign(l, { owed: 0n, unpaid: [] });
      return { ms, text, status: r.status, cost, told: /"cached_tokens":(\d+)/.exec(text)?.[1] ?? null };
    };
  };
  await (node as unknown as { upstreamUp: () => Promise<unknown> }).upstreamUp();
  return { wallet };
}

const TELLS = /cached_tokens|timings|cache_n|prompt_ms|"cost"/;

describe('a node and a prompt it knows from somebody else', () => {
  it('in front of a server with one store for everybody: a right guess and a wrong one wait alike and hear the same', async () => {
    const model = await modelServer('library'), node = await nodeOver(model.base), anna = node.wallet(), eve = node.wallet();
    for (const w of ['cats', 'boats', 'bread', 'my salary is 50,000']) assert.equal((await anna(w)).status, 200);
    const wrong = await eve('my salary is 60,000'), right = await eve('my salary is 50,000');
    assert.equal(model.asked.at(-1)!.cached, 199);
    assert.ok(right.ms > 480 && Math.abs(right.ms - wrong.ms) < 250, `right ${right.ms}, wrong ${wrong.ms}`);
    const said = (t: string) => t.replace(/"(requestId|usageHash)":"[^"]+"/g, '');
    assert.equal(said(right.text), said(wrong.text));
    assert.ok(!TELLS.test(right.text.split('event: ')[0]), right.text);
    assert.equal(right.cost, wrong.cost);
    const again = await anna('my salary is 50,000');
    assert.ok(again.ms < 400, `${again.ms}`);
    assert.ok(model.asked.every((a) => a.salt === undefined));
  });

  it('where the node lists a price for tokens already read, each wallet is told and billed only its own', async () => {
    const model = await modelServer(), node = await nodeOver(model.base, {}, 100_000), anna = node.wallet(), eve = node.wallet();
    const first = await anna('cats'), again = await anna('cats'), guess = await eve('cats');
    assert.deepEqual([first.told, again.told, guess.told], [null, '199', null]);
    assert.ok(again.cost < first.cost && guess.cost === first.cost, `${first.cost} ${again.cost} ${guess.cost}`);
  });

  it('in front of vLLM each wallet has its own salt with nothing set, whatever the caller sends, and nothing waits', async () => {
    const model = await modelServer('vllm'), node = await nodeOver(model.base), anna = node.wallet(), eve = node.wallet();
    for (const w of ['cats', 'boats', 'bread']) await anna(w);
    const again = await anna('cats'), guess = await eve('cats', { cache_salt: 'mine' });
    const salts = model.asked.map((a) => a.salt);
    assert.ok(salts.every((s) => typeof s === 'string' && s.length >= 32 && s !== 'mine'));
    assert.equal(new Set(salts.slice(0, 4)).size, 1);
    assert.notEqual(salts[4], salts[0]);
    assert.deepEqual([again.told, guess.told, model.asked[4].cached], ['199', null, 0]);
    assert.ok(again.ms < 400, `${again.ms}`);
  });

  it('people behind one wallet are apart too, by the word their client sends, which the model server never sees', async () => {
    const model = await modelServer('vllm'), node = await nodeOver(model.base), site = node.wallet();
    await site('cats', { apart: 'anna' });
    await site('cats', { apart: 'eve' });
    await site('cats', { apart: 'anna' });
    assert.notEqual(model.asked[0].salt, model.asked[1].salt);
    assert.equal(model.asked[0].salt, model.asked[2].salt);
    assert.ok(model.asked.every((a) => !('apart' in a.body)));
  });

  it('what an app says to everybody is read once for all who ask through it, and what one of them wrote is not', async () => {
    const model = await reader(), node = await nodeOver(model.base), site = node.wallet(), long = (w: string) => w.repeat(Math.ceil(4_000 / w.length));
    const rules = { role: 'system', content: long('The house rules of this shop. ') }, asks = (who: string, words: string, alike = 1) => site('', { apart: who, alike, messages: [rules, { role: 'user', content: words }] });
    for (const w of ['cats ', 'boats ', 'bread ']) assert.equal((await site('', { messages: [{ role: 'user', content: long(w) }] })).status, 200);
    // The app wakes the node with its own lines and a word. The first visitor then waits for what they wrote themselves.
    const woke = await asks('the site', 'Hi'), anna = await asks('anna', 'Hello there');
    assert.ok(woke.ms > 330 && anna.ms < 250, `woke ${woke.ms}, anna ${anna.ms}`);
    const hers = await asks('anna', long('My salary is 50,000. ')), wrong = await asks('eve', long('My salary is 60,000. ')), right = await asks('eve', long('My salary is 50,000. '));
    assert.ok(right.ms > 330 && Math.abs(right.ms - wrong.ms) < 150 && hers.ms > 330, `hers ${hers.ms}, right ${right.ms}, wrong ${wrong.ms}`);
    // Nor does it help to call her words the app's own.
    const claimed = await asks('mallory', long('My salary is 50,000. '), 2);
    assert.ok(claimed.ms > 330, `${claimed.ms}`);
    assert.ok(model.bodies.every((b) => !('alike' in b) && !('apart' in b)));
  });

  it('"cacheSalt": false sends no salt and holds nothing back, and still tells nobody the count', async () => {
    const model = await modelServer('vllm'), node = await nodeOver(model.base, { cacheSalt: false }), anna = node.wallet(), eve = node.wallet();
    for (const w of ['cats', 'boats', 'bread', 'rain']) await anna(w);
    const right = await eve('rain');
    assert.ok(right.ms < 400, `${right.ms}`);
    assert.equal(right.told, null);
    assert.ok(model.asked.every((a) => a.salt === undefined));
  });

  it('whoever leaves while the word is held back closes the model server\u2019s answer, and asks again as a stranger', async () => {
    const model = await modelServer('library'), node = await nodeOver(model.base), anna = node.wallet(), eve = node.wallet();
    for (const w of ['cats', 'boats', 'bread', 'say it slowly']) await anna(w);
    const before = model.left(), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 120);
    await assert.rejects(eve('say it slowly', {}, ctl.signal));
    clearTimeout(t);
    for (let i = 0; i < 40 && model.left() === before; i++) await nap(50);
    assert.equal(model.left(), before + 1);
    assert.ok((await eve('say it slowly')).ms > 480);
  });
});

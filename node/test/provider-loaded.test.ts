import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair, PublicKey } from '@solana/web3.js';
import { KeepLoaded, LEAVES_SOON_MS, LOAD_WAIT_MS, LOADED_LOOK_MS, STAY_MS, type OllamaFetch } from '../src/provider/loaded.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { refusal } from '../src/provider/refusal.ts';
import { busySaid, nodeFullSaid } from '../src/router/server.ts';
import { draftConfig } from '../src/provider/init.ts';
import { USDC_MAINNET } from '../src/brand.ts';

const MIN = 60_000;

/** An Ollama on paper: what it holds and until when, with a clock the test moves. */
function ollama(models = ['llama3.1:8b']) {
  const t = { now: Date.parse('2026-12-24T12:00:00Z'), held: new Map<string, number>(), asked: [] as string[], up: true, refuses: null as string | null, loadMs: 0, status: 200 };
  const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
  const fetchFn: OllamaFetch = async (url, init) => {
    if (!t.up) throw new Error('ECONNREFUSED');
    const path = new URL(url).pathname;
    if (path === '/api/ps') {
      t.asked.push('ps');
      for (const [m, at] of t.held) if (at <= t.now) t.held.delete(m);
      return t.status !== 200 ? answer(t.status, { error: 'no' }) : answer(200, { models: [...t.held].map(([name, at]) => ({ name, model: name, expires_at: new Date(at).toISOString() })) });
    }
    const b = JSON.parse(init.body!) as { model: string; keep_alive: string; stream: boolean; prompt?: unknown };
    assert.deepEqual(Object.keys(b).sort(), ['keep_alive', 'model', 'stream']);
    t.asked.push(`${path} ${b.model} ${b.keep_alive}`);
    if (t.refuses) return answer(500, { error: t.refuses });
    if (!t.held.has(b.model)) t.now += t.loadMs;
    t.held.set(b.model, t.now + Number(b.keep_alive.replace('m', '')) * MIN);
    return answer(200, { model: b.model, response: '', done: true, done_reason: 'load' });
  };
  const log: string[] = [];
  const keep = new KeepLoaded({ baseUrl: 'http://127.0.0.1:11434/v1', models, log: (l) => log.push(l), fetchFn, now: () => t.now });
  /** `mins` minutes go by, with a look each minute. */
  const pass = async (mins: number) => { for (let i = 0; i < mins; i++) { t.now += LOADED_LOOK_MS; await keep.look(); } };
  return { t, log, keep, pass, touches: () => t.asked.filter((a) => a !== 'ps') };
}

describe('a node keeps the model it sells in memory', () => {
  it('reads it in when the node starts, and hours without a question later it is still there', async () => {
    const o = ollama();
    o.t.loadMs = 14_000;
    await o.keep.look();
    assert.deepEqual(o.touches(), ['/api/generate llama3.1:8b 10m']);
    assert.deepEqual(o.log, ['keeping llama3.1:8b in memory while the node runs (read from the disk in 14 s), so a question after a quiet hour is answered at once ("keepLoaded": false in provider.json turns that off)']);
    for (let i = 0; i < 300; i++) { await o.pass(1); assert.ok(o.t.held.has('llama3.1:8b')); }
    // Asked again only when it is about to leave, and said once.
    assert.ok(o.touches().length <= 1 + Math.ceil((300 * MIN) / (STAY_MS - LEAVES_SOON_MS - LOADED_LOOK_MS)), String(o.touches().length));
    assert.equal(o.log.length, 1);
  });

  it('a question leaves it Ollama\u2019s own five minutes, and it stays all the same', async () => {
    const o = ollama();
    await o.keep.look();
    o.t.held.set('llama3.1:8b', o.t.now + 5 * MIN);
    for (let i = 0; i < 20; i++) { await o.pass(1); assert.ok(o.t.held.has('llama3.1:8b')); }
  });

  it('leaves alone one its owner keeps in memory for good', async () => {
    const o = ollama();
    o.t.held.set('llama3.1:8b', o.t.now + 200 * 365 * 24 * 60 * MIN);
    await o.keep.look();
    await o.pass(30);
    assert.deepEqual(o.touches(), []);
  });

  it('does not push out a model its owner is using, and comes back when that one has left', async () => {
    const o = ollama();
    o.t.held.set('gemma3:27b', o.t.now + 4 * MIN);
    await o.keep.look();
    await o.pass(3);
    assert.deepEqual(o.touches(), []);
    await o.pass(2);
    assert.deepEqual(o.touches(), ['/api/generate llama3.1:8b 10m']);
    // Another model took its place: no reason to think it was put out by hand.
    o.t.held.clear();
    o.t.held.set('gemma3:27b', o.t.now + 2 * MIN);
    await o.pass(1);
    assert.equal(o.touches().length, 1);
    await o.pass(2);
    assert.equal(o.touches().length, 2);
  });

  it('one put out with ollama stop stays out, until a question brings it back', async () => {
    const o = ollama();
    await o.keep.look();
    o.t.held.clear();
    await o.pass(60);
    assert.equal(o.touches().length, 1);
    assert.equal(o.log[1], 'llama3.1:8b left memory before its time (ollama stop, or a short OLLAMA_KEEP_ALIVE), so it stays out until a question brings it back');
    assert.equal(o.log.length, 2);
    o.t.held.set('llama3.1:8b', o.t.now + 5 * MIN);
    await o.pass(20);
    assert.ok(o.t.held.has('llama3.1:8b'));
  });

  it('with several models it brings back the one last asked for, and never loads one over another', async () => {
    const o = ollama(['llama3.1:8b', 'qwen2.5:7b']);
    o.keep.asked('qwen2.5:7b');
    o.keep.asked('somebody-elses');
    await o.keep.look();
    await o.pass(30);
    assert.deepEqual([...new Set(o.touches())], ['/api/generate qwen2.5:7b 10m']);
  });

  it('knows a model listed without its tag', async () => {
    const o = ollama(['mistral']);
    o.t.held.set('mistral:latest', o.t.now + 1 * MIN);
    await o.keep.look();
    assert.deepEqual(o.touches(), ['/api/generate mistral 10m']);
    assert.match(o.log[0], /^keeping mistral in memory/);
  });

  it('asks a server that is not Ollama once, and one that is not up again a minute later', async () => {
    const o = ollama();
    o.t.up = false;
    await o.pass(3);
    o.t.up = true;
    o.t.status = 502;
    await o.pass(1);
    o.t.status = 200;
    await o.pass(1);
    assert.equal(o.touches().length, 1);
    const v = ollama();
    v.t.status = 404;
    await v.pass(10);
    assert.deepEqual(v.t.asked, ['ps']);
    assert.deepEqual(v.log, []);
  });

  it('says once why Ollama could not, in Ollama\u2019s words, and tries again after ten minutes', async () => {
    const o = ollama();
    o.t.refuses = 'model requires more system memory (5.6 GiB) than is available (3.1 GiB)';
    await o.keep.look();
    await o.pass(25);
    assert.equal(o.touches().length, 3);
    assert.deepEqual(o.log, ['Ollama could not keep llama3.1:8b in memory: model requires more system memory (5.6 GiB) than is available (3.1 GiB)']);
    o.t.refuses = null;
    await o.pass(10);
    assert.match(o.log[1], /^keeping llama3\.1:8b in memory/);
  });

  it('a question that comes while it is being read waits a little, then is better off elsewhere', async () => {
    let done = () => {};
    const keep = new KeepLoaded({
      baseUrl: 'http://127.0.0.1:11434', models: ['a:1b'], log: () => undefined,
      fetchFn: async (url) => {
        if (url.endsWith('/api/ps')) return { ok: true, status: 200, json: async () => ({ models: [] }) };
        await new Promise<void>((r) => (done = r));
        return { ok: true, status: 200, json: async () => ({}) };
      },
    });
    assert.equal(await keep.ready('a:1b', 5), true);
    const look = keep.look();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(await keep.ready('a:1b', 20), false);
    assert.equal(await keep.ready('b:1b', 20), true);
    const waiting = keep.ready('a:1b', 5_000);
    done();
    assert.equal(await waiting, true);
    await look;
    // Inside the 20 seconds a router waits for the first word.
    assert.ok(LOAD_WAIT_MS < 15_000);
  });
});

describe('a node that cannot take a question right now says busy', () => {
  const closing: (() => void)[] = [];
  after(() => closing.forEach((c) => c()));
  const listening = async (s: Server) => {
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
    closing.push(() => { s.close(); s.closeAllConnections(); });
    return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  };
  const start = async (base: string, over: Partial<ProviderConfig> = {}) => {
    const node = new ProviderNode({
      name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET,
      authority: Keypair.generate().publicKey.toBase58(), dataDir: mkdtempSync(join(tmpdir(), 'orrery-loaded-')), upstream: { baseUrl: `${base}/v1` },
      models: [{ id: 'm', upstreamModel: 'm:8b', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 1_000_000 } }], redeem: { everySecs: 3_600 }, ...over,
    } as ProviderConfig);
    const log: string[] = [];
    node.log = (l: string) => void log.push(l);
    const server = await node.listen();
    closing.push(() => { void node.close(); server.closeAllConnections(); });
    const session = Keypair.generate(), channel = Keypair.generate().publicKey.toBase58(), ledger = (node as unknown as { ledger: Map<string, { owed: bigint }> }).ledger as Map<string, { owed: bigint } & Record<string, unknown>>;
    ledger.set(channel, {
      channel: { payer: Keypair.generate().publicKey, provider: node.pda, sessionKey: session.publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 0n, closingAt: 0n },
      checkedAt: Date.now() + MIN, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
    });
    const ask = () => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel }, body: JSON.stringify({ model: 'm', max_tokens: 10, messages: [{ role: 'user', content: 'hi' }] }) });
    return { ask, log, owed: () => ledger.get(channel)!.owed };
  };

  it('its model server busy: 503 busy with nothing owed, where it used to read as a broken node', async () => {
    const seen: string[] = [];
    const n = await start(await listening(createServer((req, res) => { seen.push(req.url!); res.writeHead(req.url === '/v1/chat/completions' ? 503 : 404).end('server busy, please try again'); })));
    const r = await n.ask();
    assert.equal(r.status, 503);
    assert.equal(r.headers.get('x-orrery-busy'), 'server');
    assert.deepEqual(await r.json(), { error: { code: 'busy', message: 'the model server had no room for one more' } });
    assert.equal(n.owed(), 0n);
    assert.equal(seen.filter((u) => u === '/api/ps').length, 1);
  });

  it('keepLoaded false asks nothing of the model server, and a hosted API is never asked', async () => {
    const seen: string[] = [];
    const base = await listening(createServer((req, res) => { seen.push(req.url!); res.writeHead(404).end(); }));
    await start(base, { keepLoaded: false });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(seen.filter((u) => u.startsWith('/api/')), []);
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /keepLoaded === false \|\| !ownServer\(this\.cfg\.upstream\.baseUrl\)/);
  });

  it('a busy model server and one with a key: which of the two a refusal is', () => {
    const offer = { id: 'q', context: 1 };
    for (const status of [429, 503]) assert.deepEqual([refusal(status, '', offer).status, refusal(status, '', offer).code], [503, 'busy']);
    for (const status of [401, 404, 500]) assert.deepEqual([refusal(status, '', offer).status, refusal(status, '', offer).code], [502, 'upstream_error']);
  });

  it('a router says which it was, and takes only the two words it knows', () => {
    assert.equal(nodeFullSaid(0, null, busySaid('loading')), 'provider answered 503 (busy): its model was still being read into memory');
    assert.equal(nodeFullSaid(0, null, busySaid('server')), 'provider answered 503 (busy): its model server had no room for one more');
    assert.equal(busySaid('<script>'), null);
    assert.equal(nodeFullSaid(0, null, busySaid(null)), 'provider answered 503 (busy): every slot was answering');
  });

  it('--no-keep-loaded is written into the config, and nothing is written without it', () => {
    const found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['llama3.1:8b'] };
    assert.equal(draftConfig(found, { keepLoaded: false }).keepLoaded, false);
    assert.equal('keepLoaded' in draftConfig(found, { keepLoaded: true }), false);
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    assert.match(docs, /<code>keepLoaded<\/code><\/td><td>on unless <code>false<\/code>/);
  });
});

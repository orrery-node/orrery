// How long a model thinks before it answers is for whoever asks to say: the word goes from an app or the terminal through
// the router and the node to the model server, and a server that will not hear of it is asked again without it.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { boxed } from '../src/ask.ts';
import { USDC_MAINNET } from '../src/brand.ts';
import { EFFORT_FORGET_MS, effortIn, effortOf, EFFORTS, NoEffort, refusesEffort } from '../src/effort.ts';
import { ProviderNode, upstreamBody, type ProviderConfig } from '../src/provider/node.ts';
import { toOpenAI } from '../src/router/anthropic.ts';
import { responsesToChat } from '../src/router/responses.ts';
import { receiptFrame } from '../src/router/streamreceipt.ts';
import { at, network, open, run, skip } from './talknet.ts';

const closing: (() => void)[] = [];
after(() => { for (const c of closing) c(); });
const OLLAMA = '{"error":{"message":"registry.ollama.ai/library/gemma:7b does not support thinking","type":"api_error"}}';
const VLLM = '{"object":"error","message":"[{\'type\': \'literal_error\', \'loc\': (\'body\', \'reasoning_effort\'), \'msg\': \\"Input should be \'low\', \'medium\' or \'high\'\\"}]","code":400}';

describe('the word for how long to think', () => {
  it('is one of seven, and nothing else goes to a model server', () => {
    const base = { messages: [{ role: 'user', content: 'hi' }] };
    for (const e of EFFORTS) assert.equal(upstreamBody({ ...base, reasoning_effort: e }, 'm', 64).reasoning_effort, e);
    for (const e of ['LOW', 'lots', '', 3, null, { effort: 'low' }, ['low']]) assert.equal('reasoning_effort' in upstreamBody({ ...base, reasoning_effort: e }, 'm', 64), false, String(e));
    // The field of another API with the same meaning takes a budget in tokens too, and is not read.
    assert.equal('reasoning' in upstreamBody({ ...base, reasoning: { effort: 'high' } }, 'm', 64), false);
    assert.equal(effortOf('high'), 'high');
  });

  it('is typed in a terminal in any letters, and a slip is named', () => {
    assert.equal(effortIn(' Low '), 'low');
    for (const typed of [undefined, '', '--json', 'quick']) assert.throws(() => effortIn(typed), /^Error: --effort says how long the model thinks before it answers: low, medium or high$/);
  });

  it('comes from the Responses API as that API writes it, and not from an app that asked for something else', () => {
    assert.equal(responsesToChat({ model: 'm', input: 'hi', reasoning: { effort: 'high', summary: 'auto' } }).reasoning_effort, 'high');
    for (const reasoning of [undefined, null, {}, { effort: null }, { effort: 'lots' }, 'high']) assert.equal('reasoning_effort' in responsesToChat({ model: 'm', input: 'hi', reasoning }), false);
    assert.equal('reasoning_effort' in toOpenAI({ model: 'm', max_tokens: 9, messages: [{ role: 'user', content: 'hi' }], output_config: { effort: 'max' } }), false);
  });

  it('is what a server refused only when it says so, before it did any work', () => {
    assert.deepEqual([[400, OLLAMA], [400, VLLM], [422, VLLM], [400, 'think value "none" is not supported for this model']].map(([s, t]) => refusesEffort(s as number, t as string)), [true, true, true, true]);
    assert.deepEqual([[400, '{"error":"maximum context length is 8192"}'], [500, OLLAMA], [429, 'thinking too much'], [400, 'I thought of nothing']].map(([s, t]) => refusesEffort(s as number, t as string)), [false, false, false, false]);
  });

  it('is left out for that model and that word, for six hours or until the server went away', () => {
    let now = 0;
    const n = new NoEffort(() => now);
    n.mark('gemma', 'none');
    assert.deepEqual([n.has('gemma', 'none'), n.has('gemma', 'low'), n.has('muse', 'none')], [true, false, false]);
    now = EFFORT_FORGET_MS;
    assert.equal(n.has('gemma', 'none'), true);
    now += 1;
    assert.equal(n.has('gemma', 'none'), false);
    n.mark('gemma', 'low'); n.forget();
    assert.equal(n.has('gemma', 'low'), false);
  });
});

describe('a node asked with it', () => {
  /** A node on a model server that answers `turns` with a status and its words, or answers when that is null. */
  async function porch(turns: (effort: unknown) => [number, string] | null, own?: Record<string, unknown>) {
    const heard: unknown[] = [], server = createServer((req, res) => {
      if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"object":"list","data":[{"id":"gemma:7b"}]}');
      let raw = '';
      req.on('data', (c) => (raw += c)).on('end', () => {
        const { reasoning_effort: e } = JSON.parse(raw) as { reasoning_effort?: unknown }, no = turns(e);
        heard.push(e ?? null);
        if (no) return void res.writeHead(no[0], { 'content-type': 'application/json' }).end(no[1]);
        res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 2 } })}\n\ndata: [DONE]\n\n`);
      });
    });
    await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
    closing.push(() => { server.closeAllConnections(); server.close(); });
    const node = new ProviderNode({
      name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET, authority: Keypair.generate().publicKey.toBase58(),
      dataDir: mkdtempSync(join(tmpdir(), 'orrery-effort-')), upstream: { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, ...(own ? { body: own } : {}) }, keepLoaded: false, redeem: { everySecs: 0 },
      models: [{ id: 'gemma-7b', upstreamModel: 'gemma:7b', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 2_000_000 } }],
    } as unknown as ProviderConfig), log: string[] = [];
    node.log = (l: string) => void log.push(l);
    const door = await node.listen(), port = (door.address() as AddressInfo).port;
    closing.push(() => { void node.close(); door.closeAllConnections(); });
    // Each question comes from another wallet, so none waits for the last one to be paid.
    const wallet = (channel = Keypair.generate().publicKey) => void (node as unknown as { ledger: Map<string, unknown> }).ledger.set(channel.toBase58(), {
      channel: { payer: Keypair.generate().publicKey, provider: node.pda, sessionKey: Keypair.generate().publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 1n, closingAt: 0n },
      checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
    });
    const ask = async (reasoning_effort?: unknown) => {
      const channel = Keypair.generate().publicKey;
      wallet(channel);
      const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel.toBase58() }, body: JSON.stringify({ model: 'gemma-7b', max_tokens: 40, messages: [{ role: 'user', content: 'Hi' }], reasoning_effort }) }), text = await r.text();
      return r.ok ? (text.match(/Hello/g) ?? []).length : `${r.status} ${(JSON.parse(text) as { error: { code: string } }).error.code}`;
    };
    return { heard, log, ask };
  }

  it('tells its model server, and says nothing when nothing was said', async () => {
    const n = await porch(() => null);
    assert.deepEqual([await n.ask('low'), await n.ask(), await n.ask('quick')], [1, 1, 1]);
    assert.deepEqual(n.heard, ['low', null, null]);
  });

  it('is answered all the same by a model that cannot be told, which is asked twice once', async () => {
    const n = await porch((e) => (e ? [400, OLLAMA] : null));
    assert.deepEqual([await n.ask('low'), await n.ask('low'), await n.ask()], [1, 1, 1]);
    assert.deepEqual(n.heard, ['low', null, null, null]);
    // Its owner reads which model, which word and what happens now, and none of what the server said.
    assert.equal(n.log.filter((l) => l === 'the model server does not take "low" for how long gemma:7b thinks: asked without it, here and from now on').length, 1);
    assert.equal(n.log.join('\n').includes('registry.ollama.ai'), false);
  });

  it('keeps telling a server the words it takes when it does not take another one', async () => {
    const n = await porch((e) => (e === 'max' ? [400, VLLM] : null));
    assert.deepEqual([await n.ask('max'), await n.ask('high'), await n.ask('max')], [1, 1, 1]);
    assert.deepEqual(n.heard, ['max', null, 'high', null]);
  });

  it('is told of any other refusal as before, after one question', async () => {
    const n = await porch(() => [400, '{"error":"this model\'s maximum context length is 8192 tokens"}']), away = await porch(() => [500, OLLAMA]);
    assert.equal(await n.ask('low'), '400 context_length_exceeded');
    assert.equal(await away.ask('low'), '502 upstream_error');
    assert.deepEqual([n.heard, away.heard], [['low'], ['low']]);
  });

  it('believes nothing that asking without the word did not show', async () => {
    let broken = true;
    const n = await porch((e) => (broken || e ? [400, OLLAMA] : null));
    assert.equal(await n.ask('low'), '502 upstream_error');
    broken = false;
    assert.equal(await n.ask('low'), 1);
    assert.deepEqual(n.heard, ['low', null, 'low', null]);
  });

  it('goes by what whoever asks said, and by its owner when that was nothing', async () => {
    const n = await porch((e) => (e === 'none' ? [400, VLLM] : null), { reasoning_effort: 'medium' });
    assert.deepEqual([await n.ask(), await n.ask('high'), await n.ask('none')], [1, 1, 1]);
    assert.deepEqual(n.heard, ['medium', 'high', 'none', 'medium']);
  });
});

describe('orrery ask --effort', () => {
  it('puts the word into the box, whose size does not tell that it is there', () => {
    const one = boxed('muse', 'Hi?'), other = boxed('muse', 'Hi?', [], undefined, undefined, 'low');
    assert.equal('reasoning_effort' in JSON.parse(one.text.toString('utf8')), false);
    assert.equal(JSON.parse(other.text.toString('utf8')).reasoning_effort, 'low');
    assert.equal(one.text.length, other.text.length);
  });

  it('goes with every question to a node a site pays, and to no one else', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    writeFileSync(at('lease.txt'), 'The deposit is two months of rent.');
    const got = await run(`$O ask ${net.by} --effort low "Is my deposit safe?" < lease.txt`);
    assert.equal(got.code, 0, got.err);
    assert.deepEqual(net.nodes[0]!.whole.map((r) => r.reasoning_effort), ['low']);
    assert.equal(net.nodes[0]!.read[0]!.at(-1)!.content.startsWith('Is my deposit safe?'), true);
    assert.doesNotMatch(net.held.join('\n'), /effort|"low"/);
    assert.equal((await run(`$O ask ${net.by} "And now?"`)).code, 0);
    assert.equal('reasoning_effort' in net.nodes[0]!.whole[1]!, false);
    const slip = await run(`$O ask ${net.by} --effort quick "And now?"`);
    assert.deepEqual([slip.code, net.nodes[0]!.whole.length], [1, 2]);
    assert.match(slip.err, /low, medium or high/);
  });

  it('goes through a router of your own, with one question and with one for each file', { skip }, async () => {
    const seen: { reasoning_effort?: string; messages: { content: string }[] }[] = [], s = createServer((req, res) => {
      if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'muse', context_length: 32_000 }] }));
      let raw = '';
      req.on('data', (d) => (raw += d)).on('end', () => {
        seen.push(JSON.parse(raw));
        res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'It is fine.' } }] })}\n\n${receiptFrame({ provider: 'x', node: 'Porch Node', model: 'muse', cost: '0.000100' } as Parameters<typeof receiptFrame>[0])}data: [DONE]\n\n`);
      });
    });
    open.push(s);
    await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
    const mine = `--router http://127.0.0.1:${(s.address() as AddressInfo).port}`, many = mkdtempSync(join(tmpdir(), 'orrery-effort-files-'));
    for (const n of ['a', 'b']) writeFileSync(join(many, `${n}.txt`), `Paper ${n}`);
    const one = await run(`$O ask ${mine} --effort HIGH "Is it fine?"`), each = await run(`$O ask ${mine} --effort low --each "${many}" "Is it fine?"`), plain = await run(`$O ask ${mine} "Is it fine?"`);
    assert.deepEqual([one.code, each.code, plain.code], [0, 0, 0], one.err + each.err + plain.err);
    assert.deepEqual(seen.map((r) => r.reasoning_effort ?? null), ['high', 'low', 'low', null]);
    assert.equal(seen[0]!.messages.at(-1)!.content, 'Is it fine?');
  });
});

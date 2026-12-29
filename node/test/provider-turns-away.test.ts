import { mkdtempSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { providerConsolePage, readOwnStatus } from '../src/provider/console.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { noticeSentence, readNotice } from '../src/provider/payouts.ts';
import { answersAgain, BUSY_MS, ModelsTurnedAway, refusedFirst, turnsAwayLine, turnsAwayNotice, turnsAwaySentence } from '../src/provider/turns-away.ts';

// A node can list a model that its model server no longer runs. Its owner is told, and told again when it answers.
const closing: (() => void)[] = [];
after(() => { for (const c of closing) c(); });
const AT = Date.parse('2026-12-25T20:49:00Z');

describe('a model that answers nobody', () => {
  it('is said with the third refusal in a row, once, and its next answer is said too', () => {
    const m = new ModelsTurnedAway();
    assert.deepEqual([m.refused('a', 'other', AT), m.refused('a', 'other', AT + 1), m.list()], [null, null, []]);
    assert.deepEqual(m.refused('a', 'unknown_model', AT + 2), { model: 'a', times: 3, since: AT, kind: 'unknown_model' });
    assert.equal(m.refused('a', 'unknown_model', AT + 3), null, 'said once');
    assert.deepEqual(m.list().map((r) => r.times), [4]);
    assert.deepEqual([m.answered('a'), m.answered('a'), m.list()], [true, false, []]);
    // An answer between them starts the count again, and one model says nothing about another.
    m.refused('b', 'other', AT); m.refused('b', 'other', AT);
    assert.equal(m.answered('b'), false);
    assert.deepEqual([m.refused('b', 'other', AT), m.refused('c', 'other', AT), m.refused('b', 'other', AT)], [null, null, null]);
    // A question that was too long, brought tools or came at a busy moment says nothing about the model.
    for (let i = 0; i < 9; i++) for (const kind of ['too_long', 'tools', 'busy'] as const) assert.equal(m.refused('d', kind, AT), null);
    assert.deepEqual(m.list(), []);
  });

  it('is said of a server that has been busy for half an hour with not one answer', () => {
    const m = new ModelsTurnedAway(), busy = (min: number, model = 'a') => m.refused(model, 'busy', AT + min * 60_000);
    // Many at one moment are a busy moment, and so are a few that are far apart.
    assert.deepEqual([0, 0, 1, 1, 2, 2, 29].map((min) => busy(min)), Array(7).fill(null));
    assert.deepEqual([[0, 200, 400, 600].map((min) => busy(min, 'b')), m.list()], [Array(4).fill(null), []]);
    assert.deepEqual(busy(30), { model: 'a', times: 8, since: AT, kind: 'busy' });
    assert.deepEqual([busy(31), m.list().map((r) => [r.model, r.times])], [null, [['a', 9]]]);
    assert.deepEqual([m.answered('a'), m.list(), busy(32)], [true, [], null]);
    // One answer in between, and it was a server with a lot to do.
    for (const min of [40, 45, 50]) busy(min, 'c');
    assert.equal(m.answered('c'), false);
    assert.deepEqual([75, 80, 85, 90].map((min) => busy(min, 'c')), Array(4).fill(null));
    // Refusals that say more are said as before, and keep their reason when a busy one follows.
    assert.deepEqual([m.refused('d', 'key', AT), busy(1, 'd'), m.refused('d', 'key', AT), busy(1, 'd')], [null, null, null, null]);
    assert.deepEqual(m.refused('d', 'key', AT), { model: 'd', times: 5, since: AT, kind: 'key' });
    busy(2, 'd');
    assert.equal(m.list()[0].kind, 'key');
    assert.equal(BUSY_MS, 30 * 60_000);
  });

  it('is told in words that name the model, the time and what to do', () => {
    const row = { model: 'qwen3-32b', times: 3, since: AT, kind: 'other' as const };
    assert.equal(turnsAwaySentence([row]), 'Your model server turned away the last 3 questions for qwen3-32b, the first at 20:49 UTC. Routers ask other nodes meanwhile. orrery provider check asks your models and shows what they say.');
    assert.match(turnsAwaySentence([{ ...row, kind: 'unknown_model' }])!, /20:49 UTC\. It says it does not know that model\. Routers/);
    assert.match(turnsAwaySentence([{ ...row, kind: 'key' }])!, /20:49 UTC\. It says the key is not good\. Routers/);
    assert.match(turnsAwaySentence([{ ...row, kind: 'busy' }])!, /20:49 UTC\. It says it is busy, every time\. Routers/);
    assert.match(turnsAwaySentence(['a', 'b', 'c', 'd'].map((model) => ({ ...row, model })))!, / for c, .* 1 more model does the same\. Routers/);
    assert.match(turnsAwaySentence(['a', 'b', 'c', 'd', 'e'].map((model) => ({ ...row, model })))!, / 2 more models do the same\. /);
    assert.deepEqual([turnsAwaySentence(undefined), turnsAwaySentence([]), turnsAwayLine([])], [null, null, null]);
    assert.match(turnsAwayLine([row])!, /^ {2}answers nobody {8}Your model server turned away/);
    // The node's page runs the same function by itself.
    const alone = new Function(`return ${turnsAwaySentence.toString()}`)() as typeof turnsAwaySentence;
    assert.equal(alone([row]), turnsAwaySentence([row]));
    assert.match(providerConsolePage(), /const turnsAwaySentence=(async )?function/);
    assert.equal(turnsAwayNotice('Porch', answersAgain('m'), 'm', true).text, 'Porch: m answers again');
    assert.match(noticeSentence('hooks.slack.com', { at: 0, what: 'model', status: 200 }, 300_000), /the last, a notice about one of its models 5 min ago, got through/);
  });

  it('is asked first by orrery provider check, when it was refused in the last day', () => {
    const models = ['a', 'b', 'c', 'd'].map((id) => ({ id })), ids = (r: Parameters<typeof refusedFirst>[1]) => refusedFirst(models, r, AT).map((m) => m.id).join('');
    assert.equal(ids([]), 'abcd');
    assert.equal(ids([{ at: AT - 1, model: 'd', kind: 'other' }, { at: AT - 1, model: 'c', kind: 'busy' }, { at: AT - 90_000_000, model: 'b', kind: 'key' }]), 'dabc');
  });
});

describe('a node with a model its model server does not run', () => {
  it('says so in its log, its status and to its webhook while it goes on selling the other one, and says when it is back', async () => {
    const open = async (f: RequestListener) => {
      const s = createServer(f);
      await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
      closing.push(() => { s.closeAllConnections(); s.close(); });
      return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    };
    const told: { text: string; model?: { node: string; model: string; answers: boolean } }[] = [];
    let runs = false;
    const read = (then: (body: string) => void): RequestListener => (req) => { let b = ''; req.on('data', (c) => (b += c)).on('end', () => then(b)); };
    const hook = await open((req, res) => { read((b) => { const said = JSON.parse(b) as (typeof told)[number]; if (said.model) told.push(said); res.writeHead(200).end('ok'); })(req, res); });
    const server = await open((req, res) => {
      if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"object":"list","data":[{"id":"small"},{"id":"large"}]}');
      read((b) => {
        const body = JSON.parse(b) as { model: string; messages: { content: string }[] };
        if (body.model === 'large' && !runs) return void res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: `out of memory while reading: ${body.messages[0].content}` } }));
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 2 } })}\n\ndata: [DONE]\n\n`);
      })(req, res);
    });
    const dir = mkdtempSync(join(tmpdir(), 'orrery-turns-')), model = (id: string) => ({ id, context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 2_000_000 } });
    const node = new ProviderNode({
      name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET, authority: Keypair.generate().publicKey.toBase58(),
      dataDir: dir, upstream: { baseUrl: `${server}/v1` }, keepLoaded: false, redeem: { everySecs: 0 }, notify: { url: hook }, models: [model('small'), model('large')],
    } as unknown as ProviderConfig), log: string[] = [], rows: string[] = [];
    node.log = (l, short) => { log.push(l); if (short) rows.push(short.join(': ')); };
    const own = await node.listen(), port = (own.address() as AddressInfo).port;
    closing.push(() => { void node.close(); own.closeAllConnections(); });
    // Each question comes from a payer of its own: an answer is owed for until its router signs for it.
    const ask = async (name: string) => {
      const channel = Keypair.generate().publicKey;
      (node as unknown as { ledger: Map<string, unknown> }).ledger.set(channel.toBase58(), {
        channel: { payer: Keypair.generate().publicKey, provider: node.pda, sessionKey: Keypair.generate().publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 1n, closingAt: 0n },
        checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
      });
      const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel.toBase58() }, body: JSON.stringify({ model: name, max_tokens: 40, stream: true, messages: [{ role: 'user', content: 'my secret plan' }] }) });
      await r.text();
      return r.status;
    };
    const heard = async (n: number) => { for (let i = 0; i < 200 && told.length < n; i++) await new Promise((go) => setTimeout(go, 10)); return told.length; };
    const status = async () => (await readOwnStatus(port, node.consoleKey()))!;

    assert.deepEqual([await ask('large'), await ask('large'), await ask('small')], [502, 502, 200]);
    assert.deepEqual([(await status()).turnsAway, told.length], [undefined, 0]);
    assert.equal(await ask('large'), 502);
    assert.equal(await heard(1), 1);
    assert.deepEqual(told[0].model, { node: 'Porch', model: 'large', answers: false });
    assert.match(told[0].text, /^Porch: Your model server turned away the last 3 questions for large, the first at \d\d:\d\d UTC\. Routers ask/);
    assert.deepEqual((await status()).turnsAway?.map((r) => [r.model, r.times]), [['large', 3]]);
    assert.deepEqual(rows.filter((r) => r.startsWith('model: ')), ['model: large answers nobody: your model server turns its questions away. orrery provider check shows what it says']);
    assert.equal(await ask('large'), 502);
    runs = true;
    assert.equal(await ask('large'), 200);
    assert.equal(await heard(2), 2);
    assert.deepEqual([told[1].text, told[1].model?.answers, (await status()).turnsAway], ['Porch: large answers again', true, undefined]);
    for (let i = 0; i < 100 && readNotice(join(dir, 'notice.json')) === null; i++) await new Promise((go) => setTimeout(go, 10));
    assert.equal(readNotice(join(dir, 'notice.json'))?.what, 'model');
    // What the server said can quote the question: it goes nowhere.
    assert.equal(JSON.stringify([log, told, rows]).includes('secret plan'), false);
  });
});

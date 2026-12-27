// A real node in front of a stand-in model server, and a router that sends its next question before it has paid for the
// one before: however many it sends at once on a channel, the node answers one of them and is owed for that one alone.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { encodeVoucher, signVoucher } from '../src/chain/voucher.ts';
import { signerOf } from '../src/keys.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { MOST_WAITING, OneEach } from '../src/provider/one-each.ts';

const closing: (() => void)[] = [];
after(() => { for (const c of closing) c(); });
const nap = (ms: number) => new Promise((go) => setTimeout(go, ms));

/** Answers after a while, and counts how many questions it has in front of it. */
async function modelServer(ms: number) {
  const seen = { asked: 0, now: 0, most: 0, left: 0 };
  const server = createServer((req, res) => {
    if (req.url !== '/v1/chat/completions') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'list', data: [{ id: 'm:8b' }] }));
    req.resume().on('end', async () => {
      seen.asked += 1;
      seen.most = Math.max(seen.most, ++seen.now);
      let over = false;
      res.on('close', () => { seen.now -= 1; if (!over) seen.left += 1; });
      await nap(ms);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 1, total_tokens: 101 } })}\n\n`);
      over = true;
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  closing.push(() => { server.closeAllConnections(); server.close(); });
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

type Books = { owed: bigint; usageHash: Buffer; unpaid: unknown[]; best?: { cumulative: bigint } };
async function nodeOver(base: string) {
  const node = new ProviderNode({
    name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET,
    authority: Keypair.generate().publicKey.toBase58(), dataDir: mkdtempSync(join(tmpdir(), 'orrery-one-')), upstream: { baseUrl: `${base}/v1`, cacheSalt: false }, keepLoaded: false,
    models: [{ id: 'm', upstreamModel: 'm:8b', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 1_000_000 } }], redeem: { everySecs: 3_600 },
  } as ProviderConfig);
  node.log = () => undefined;
  const server = await node.listen();
  closing.push(() => { void node.close(); server.closeAllConnections(); });
  const port = (server.address() as AddressInfo).port, ledger = (node as unknown as { ledger: Map<string, Books & Record<string, unknown>> }).ledger;
  await (node as unknown as { upstreamUp: () => Promise<unknown> }).upstreamUp();
  return (deposit = 1_000_000n) => {
    const session = Keypair.generate(), at = Keypair.generate().publicKey, channel = at.toBase58();
    ledger.set(channel, {
      channel: { payer: Keypair.generate().publicKey, provider: node.pda, sessionKey: session.publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 0n, closingAt: 0n },
      checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
    });
    const books = ledger.get(channel)!;
    return {
      books,
      /** Signs for everything the node says it is owed, as a router does after each answer. */
      pay: () => fetch(`http://127.0.0.1:${port}/orrery/voucher`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, voucher: encodeVoucher(signVoucher(signerOf(session), at, books.owed, books.usageHash)) }) }).then((r) => r.status),
      ask: async (signal?: AbortSignal) => {
        const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-orrery-channel': channel }, body: JSON.stringify({ model: 'm', stream: true, max_tokens: 10, messages: [{ role: 'user', content: 'hello' }] }) });
        const text = await r.text();
        return { status: r.status, answered: text.includes('Hello'), code: /"code":"([a-z_]+)"/.exec(text)?.[1] ?? '' };
      },
    };
  };
}

describe('questions sent at once on one channel', () => {
  it('get one answer, and the rest are told to pay for it first', async () => {
    const { base, seen } = await modelServer(150), wallet = (await nodeOver(base))();
    const got = await Promise.all(Array.from({ length: 5 }, () => wallet.ask()));
    assert.equal(got.filter((g) => g.answered).length, 1, 'one of them is answered');
    assert.deepEqual(got.filter((g) => !g.answered).map((g) => [g.status, g.code]), Array.from({ length: 4 }, () => [402, 'payment_required']));
    assert.deepEqual([seen.asked, wallet.books.owed, wallet.books.unpaid.length], [1, 21n, 1], 'the model read one, and one is owed');
  });

  it('go one after another when each is paid for, and those of another wallet are not kept waiting', async () => {
    const { base, seen } = await modelServer(60), open = await nodeOver(base), one = open(), other = open();
    for (let i = 0; i < 3; i++) {
      assert.equal((await one.ask()).answered, true);
      assert.equal(await one.pay(), 200);
    }
    assert.deepEqual([one.books.owed, one.books.best!.cumulative], [63n, 63n]);
    const both = await Promise.all([one.ask(), other.ask()]);
    assert.ok(both.every((g) => g.answered));
    assert.equal(seen.most, 2, 'two wallets at once');
  });

  it('do not wait for one whose router has gone before its first word', async () => {
    const { base, seen } = await modelServer(400), wallet = (await nodeOver(base))(), gone = new AbortController();
    const first = wallet.ask(gone.signal).catch(() => 'left');
    await nap(80);
    const next = wallet.ask();
    await nap(20);
    gone.abort();
    assert.equal(await first, 'left');
    assert.equal((await next).answered, true);
    assert.deepEqual([seen.asked, seen.left, wallet.books.owed], [2, 1, 21n]);
  });

  it('wait in a short line, for so long', async () => {
    const one = new OneEach(40), first = (await one.take('a'))!;
    assert.equal(typeof await one.take('b'), 'function', 'another channel has its own');
    const line = Array.from({ length: MOST_WAITING }, () => one.take('a'));
    assert.equal(await one.take('a'), null, 'enough are waiting');
    first();
    first();
    const second = (await line[0])!;
    assert.equal(typeof second, 'function', 'ending twice lets one in');
    assert.deepEqual(await Promise.all(line.slice(1)), [null, null, null], 'the others waited long enough');
    second();
    // One whose router has gone while it waited gives its turn to the next.
    const third = (await one.take('a'))!, left = one.take('a', () => true), after = one.take('a');
    third();
    assert.equal(await left, null);
    (await after)!();
    assert.equal((one as unknown as { open: Map<string, unknown> }).open.has('a'), false);
  });
});

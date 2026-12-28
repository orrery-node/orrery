// What a node writes down for an answer, and what it goes on from when its own books are gone: a real node in front of a
// stand-in model server, asked and paid as a router does it.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { ACCOUNT, programId } from '../src/chain/program.ts';
import { encodeVoucher, signVoucher } from '../src/chain/voucher.ts';
import { signerOf } from '../src/keys.ts';
import { estimateInputTokens } from '../src/pricing.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';

const closing: (() => void)[] = [];
after(() => { for (const c of closing) c(); });
type Usage = { prompt_tokens?: number; completion_tokens?: number } | null;
type Books = { owed: bigint; unpaid: unknown[]; best?: { cumulative: bigint } };

/** Answers with these words, and says this of what it counted. */
async function modelServer(how: { words: string; usage: Usage }) {
  const server = createServer((req, res) => {
    if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"object":"list","data":[{"id":"m:8b"}]}');
    req.resume().on('end', () => {
      if (req.url === '/v1/embeddings') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ embedding: [1, 2] }], usage: how.usage }));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const say = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      say({ choices: [{ index: 0, delta: { role: 'assistant', content: how.words } }] });
      say({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
      if (how.usage) say({ choices: [], usage: how.usage });
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  closing.push(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
}

const authority = Keypair.generate().publicKey.toBase58(), session = Keypair.generate(), channel = Keypair.generate().publicKey, payer = Keypair.generate().publicKey;
const config = (baseUrl: string, dataDir: string) => ({
  name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET, authority, dataDir, upstream: { baseUrl }, keepLoaded: false,
  models: [{ id: 'm', upstreamModel: 'm:8b', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 2_000_000 } }, { id: 'e', kind: 'embeddings', upstreamModel: 'e', context: 8_192, maxOutput: 0, price: { input: 1_000_000, output: 0 } }], redeem: { everySecs: 3_600 },
}) as unknown as ProviderConfig;
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const onChain = (provider: PublicKey, redeemed: bigint) => Buffer.concat([Buffer.from(ACCOUNT.Channel), payer.toBuffer(), provider.toBuffer(), session.publicKey.toBuffer(), new PublicKey(USDC_MAINNET).toBuffer(), u64(1n), u64(1_000_000n), u64(redeemed), Buffer.alloc(32), u64(1n), u64(0n)]);
const signed = (units: bigint) => encodeVoucher(signVoucher(signerOf(session), channel, units, Buffer.alloc(32, 7)));

/** `chain`: a node that has not seen the channel, and reads it on chain through this. */
async function nodeOver(baseUrl: string, books: Partial<Books> = {}, redeemed = 0n, chain?: (account: { owner: PublicKey; data: Buffer }) => Promise<unknown>) {
  const node = new ProviderNode(config(baseUrl, mkdtempSync(join(tmpdir(), 'orrery-books-')))), said: string[] = [];
  node.log = (l: string) => void said.push(l);
  const server = await node.listen();
  closing.push(() => { void node.close(); server.closeAllConnections(); });
  const ledger = (node as unknown as { ledger: Map<string, Books> }).ledger, at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  if (chain) (node as unknown as { conn: { getAccountInfo(): Promise<unknown> } }).conn.getAccountInfo = () => chain({ owner: programId(), data: onChain(node.pda, redeemed) });
  else ledger.set(channel.toBase58(), {
    channel: { payer, provider: node.pda, sessionKey: session.publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed, usageHash: Buffer.alloc(32), openedAt: 1n, closingAt: 0n },
    checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed, ...books,
  } as unknown as Books);
  const body = { model: 'm', max_tokens: 100, messages: [{ role: 'user', content: 'Which cat ate the zebra cake, and does it know that we know?' }] };
  const send = async (path: string, b: unknown, voucher?: string) => {
    const r = await fetch(`${at}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel.toBase58(), ...(voucher ? { 'x-orrery-voucher': voucher } : {}) }, body: JSON.stringify(b) });
    return { status: r.status, text: await r.text() };
  };
  return { said, body, books: () => ledger.get(channel.toBase58())!, ask: (voucher?: string) => send('/v1/chat/completions', body, voucher), embed: () => send('/v1/embeddings', { model: 'e', input: 'zebra cake, one slice' }) };
}
const COUNTED = { prompt_tokens: 200, completion_tokens: 10 }, ONE = 200n + 20n;

describe('a node whose own books are gone', () => {
  it('goes on counting from what the router shows it has signed, and works for nobody\u2019s past payments', async () => {
    const n = await nodeOver(await modelServer({ words: 'Hello', usage: COUNTED }), {}, 31_668n);
    assert.equal((await n.ask(signed(32_943n))).status, 200);
    assert.equal(n.books().owed, 32_943n + ONE);
    assert.deepEqual(n.said.filter((l) => /counting goes on/.test(l)), ['a router showed what it has signed to this node so far, $0.032943, which is more than its books here say: counting goes on from there']);
    const unpaid = await n.ask();
    assert.equal(unpaid.status, 402);
    const { error } = JSON.parse(unpaid.text) as { error: { owed: string; paid: string; unpaid: { cost: string; owedAfter: string }[] } };
    assert.deepEqual([error.owed, error.paid, error.unpaid.map((u) => [u.cost, u.owedAfter])], ['33163', '32943', [['220', '33163']]]);
    assert.equal((await n.ask(signed(33_163n))).status, 200, 'signed for, the next one is answered');
    assert.equal(n.said.filter((l) => /counting goes on/.test(l)).length, 1);
  });

  it('or are an older copy: what stood open in it was signed for since', async () => {
    const n = await nodeOver(await modelServer({ words: 'Hello', usage: COUNTED }), { owed: 5_000n, unpaid: [{ requestId: 'old', model: 'm', inputTokens: 1, outputTokens: 1, cost: 40n, owedAfter: 5_000n }] });
    assert.equal((await n.ask(signed(9_000n))).status, 200);
    assert.deepEqual([n.books().owed, n.books().unpaid.length], [9_000n + ONE, 1]);
  });

  it('takes a payment for exactly what it is owed as it always did', async () => {
    const n = await nodeOver(await modelServer({ words: 'Hello', usage: COUNTED }));
    for (const paid of [undefined, signed(ONE), signed(2n * ONE)]) assert.equal((await n.ask(paid)).status, 200);
    assert.deepEqual([n.books().owed, n.books().best!.cumulative, n.said.some((l) => /counting goes on/.test(l))], [3n * ONE, 2n * ONE, false]);
  });

  it('and one that started again with books behind what was signed puts them right as it reads them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-books-')), pda = new ProviderNode(config('http://127.0.0.1:1/v1', mkdtempSync(join(tmpdir(), 'orrery-books-')))).pda;
    const row = (owed: string, best: bigint) => ({ [channel.toBase58()]: { owed, best: signed(best), usageHash: Buffer.alloc(32).toString('hex'), redeemed: '31668', since: 5, channel: onChain(pda, 31_668n).toString('base64'), unpaid: [] } });
    const read = (owed: string, best: bigint) => {
      writeFileSync(join(dir, 'ledger.json'), JSON.stringify(row(owed, best)));
      const node = new ProviderNode(config('http://127.0.0.1:1/v1', dir));
      return [(node as unknown as { ledger: Map<string, Books> }).ledger.get(channel.toBase58())!.owed, (JSON.parse(readFileSync(join(dir, 'ledger.json'), 'utf8')) as Record<string, { owed: string }>)[channel.toBase58()].owed];
    };
    assert.deepEqual(read('1275', 32_943n), [32_943n, '32943']);
    assert.deepEqual(read('40000', 32_943n), [40_000n, '40000'], 'what is still open stays open');
  });
});

describe('two questions at once on a channel a node has not seen', () => {
  it('are counted in the same books: the second waits for the first to be paid', async () => {
    let reads = 0, asked = () => {}, answered = () => {};
    const both = new Promise<void>((go) => { asked = go; }), first = new Promise<void>((go) => { answered = go; });
    // Both questions are looking the channel up before either is told, and the second is told when the first is answered.
    const n = await nodeOver(await modelServer({ words: 'Hello', usage: COUNTED }), {}, 0n, async (account) => {
      if (++reads === 2) asked();
      await (reads === 1 ? both : first);
      return account;
    });
    const one = n.ask().then((r) => { answered(); return r; }), two = n.ask(), got = [(await one).status, (await two).status];
    assert.equal(reads, 2);
    assert.deepEqual([got, n.books().owed, n.books().unpaid.length], [[200, 402], ONE, 1], 'the first answer is still in the books');
    assert.equal((await n.ask(signed(ONE))).status, 200);
    assert.deepEqual([n.books().owed, n.books().best!.cumulative], [2n * ONE, ONE]);
  });
});

describe('an answer whose model server counted nothing', () => {
  const none = { prompt_tokens: 0, completion_tokens: 0 };

  it('is billed by its length when it had words in it, as one from a server that never counts is', async () => {
    const words = 'The grey one did, and it knows.', n = await nodeOver(await modelServer({ words, usage: none })), never = await nodeOver(await modelServer({ words, usage: null }));
    const want = BigInt(estimateInputTokens(n.body)) + 2n * BigInt(Math.ceil(words.length / 4));
    assert.equal((await n.ask()).status, 200);
    await never.ask();
    assert.ok(want > 20n);
    assert.deepEqual([n.books().owed, never.books().owed], [want, want]);
    assert.equal(n.said.filter((l) => /counted no tokens for an answer of m that had words in it; it is billed by its length/.test(l)).length, 1);
  });

  it('or left one of the two out: that one is worked out, and the other is what it says', async () => {
    const n = await nodeOver(await modelServer({ words: 'Hello', usage: { prompt_tokens: 0, completion_tokens: 10 } }));
    await n.ask();
    assert.equal(n.books().owed, BigInt(estimateInputTokens(n.body)) + 20n);
  });

  it('costs nothing when nothing was said either', async () => {
    const n = await nodeOver(await modelServer({ words: '', usage: none }));
    assert.equal((await n.ask()).status, 200);
    assert.deepEqual([n.books().owed, n.said.some((l) => /counted no tokens/.test(l))], [0n, false]);
  });

  it('and so are vectors', async () => {
    const n = await nodeOver(await modelServer({ words: '', usage: none })), r = await n.embed();
    assert.equal(r.status, 200, r.text);
    assert.ok(n.books().owed > 0n);
  });
});

// A node that is told to stop: the answers it is giving end as they would have, each is signed for, and nothing new is
// taken. The node runs as it does, over real sockets on this computer, with its channel written into its ledger.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { encodeVoucher, signVoucher } from '../src/chain/voucher.ts';
import { signerOf } from '../src/keys.ts';
import { plist, turnOn } from '../src/provider/always.ts';
import { composeFile } from '../src/provider/compose.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { Slots } from '../src/provider/slots.ts';
import { finishingLine, SIGN_MS, STOP_MS, stoppedLine, STOPPING } from '../src/provider/stop.ts';
import { away } from '../src/router/patience.ts';

const closing: (() => void)[] = [];
after(() => closing.forEach((c) => c()));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (what: () => boolean, ms = 4_000) => {
  for (const t = Date.now(); !what() && Date.now() - t < ms; ) await sleep(10);
  assert.ok(what(), 'did not happen in time');
};
const listen = async (s: Server) => {
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  closing.push(() => { s.close(); s.closeAllConnections(); });
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};

/** A model server that says one word, waits, and says the rest. */
const slowModel = (ms: number) => listen(createServer((req, res) => {
  req.resume();
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const say = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  say({ choices: [{ delta: { content: 'first' } }] });
  setTimeout(() => {
    say({ choices: [{ delta: { content: ' last' } }] });
    say({ choices: [], usage: { prompt_tokens: 1_000, completion_tokens: 1_000 } });
    res.end('data: [DONE]\n\n');
  }, ms);
}));

type Inside = { ledger: Map<string, { owed: bigint; best?: { cumulative: bigint } }>; paying: boolean };
async function running(modelMs: number, over: Partial<ProviderConfig> = {}) {
  const node = new ProviderNode({
    name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET,
    authority: Keypair.generate().publicKey.toBase58(), dataDir: mkdtempSync(join(tmpdir(), 'orrery-stop-')), upstream: { baseUrl: `${await slowModel(modelMs)}/v1` },
    models: [{ id: 'm', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 1_000_000 } }], redeem: { everySecs: 3_600 }, ...over,
  } as ProviderConfig);
  node.log = () => undefined;
  const server = await node.listen();
  closing.push(() => { void node.close(); server.closeAllConnections(); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, inside = node as unknown as Inside;
  const channel = () => {
    const session = Keypair.generate(), address = Keypair.generate().publicKey.toBase58(), key = Keypair.generate().publicKey;
    inside.ledger.set(address, {
      channel: { payer: key, provider: node.pda, sessionKey: session.publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 0n, closingAt: 0n },
      checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
    } as never);
    return {
      address,
      ask: () => fetch(`${url}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': address }, body: JSON.stringify({ model: 'm', max_tokens: 1_000, messages: [{ role: 'user', content: 'hi' }] }) }),
      // What a router does right behind an answer: signs for everything this channel owes.
      sign: () => fetch(`${url}/orrery/voucher`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: address, voucher: encodeVoucher(signVoucher(signerOf(session), new PublicKey(address), inside.ledger.get(address)!.owed, Buffer.alloc(32))) }) }),
      owed: () => inside.ledger.get(address)!.owed,
      signed: () => inside.ledger.get(address)!.best?.cumulative ?? 0n,
    };
  };
  return { node, url, inside, channel };
}

describe('a node that is told to stop', () => {
  it('finishes the answer it is giving, waits for its signature, and goes', async () => {
    const n = await running(400), c = n.channel();
    const r = await c.ask();
    await until(() => n.node.toFinish() === 1);
    const t = Date.now(), drained = n.node.drain().then((left) => ({ left, ms: Date.now() - t }));
    const text = await r.text();
    assert.ok(text.includes('first') && text.includes('last') && text.includes('[DONE]'), 'the whole answer came');
    await sleep(200);
    assert.equal(c.signed(), 0n);
    const before = c.owed();
    assert.ok(before > 0n);
    let gone = false;
    void drained.then(() => (gone = true));
    await sleep(60);
    assert.equal(gone, false, 'it waits for the signature');
    assert.equal((await c.sign()).status, 200);
    const { left, ms } = await drained;
    assert.deepEqual(left, { answers: 0, unsigned: 0 });
    assert.equal(c.signed(), before);
    assert.equal(n.node.toPayOut(), before);
    assert.ok(ms < SIGN_MS, `it went as soon as it was signed for, after ${ms} ms`);
  });

  it('takes nothing new meanwhile, and says so in a way every router tries elsewhere and comes back for', async () => {
    const n = await running(300), c = n.channel(), other = n.channel();
    const r = await c.ask();
    const drained = n.node.drain();
    const refused = await other.ask();
    assert.equal(refused.status, 503);
    assert.deepEqual(await refused.json(), { error: { code: 'stopping', message: STOPPING } });
    assert.equal((await fetch(`${n.url}/orrery/book`, { method: 'POST', body: '{}' })).status, 503);
    assert.equal(other.owed(), 0n, 'nothing is owed for it');
    // What is not work is answered as before: a router still reads where its channel stands.
    assert.equal((await fetch(`${n.url}/orrery/channel?address=${c.address}`)).status, 200);
    // The words a release before this one makes of it: a node that is away for a moment, not one that refused.
    assert.ok(away(new Error('provider answered 503 (stopping)')));
    await r.text();
    await c.sign();
    assert.deepEqual(await drained, { answers: 0, unsigned: 0 });
  });

  it('goes at once when it has nothing open', async () => {
    const n = await running(1), t = Date.now();
    assert.equal(n.node.toFinish(), 0);
    assert.deepEqual(await n.node.drain(), { answers: 0, unsigned: 0 });
    assert.ok(Date.now() - t < 100);
  });

  it('does not wait for ever: an answer that is still going is counted, and a signature that never comes is too', async () => {
    const n = await running(1_200), c = n.channel(), r = await c.ask();
    assert.deepEqual(await n.node.drain(150), { answers: 1, unsigned: 0 });
    await r.text();
    const m = await running(10), d = m.channel();
    await (await d.ask()).text();
    const t = Date.now(), left = await m.node.drain();
    assert.deepEqual(left, { answers: 0, unsigned: 1 });
    assert.ok(Date.now() - t >= SIGN_MS - 300 && Date.now() - t < SIGN_MS + 1_500);
    assert.ok(SIGN_MS < STOP_MS && STOP_MS < 20_000, 'within the time a computer gives a program to end');
  });

  it('turns away a request that waits for a slot now, not when its wait runs out, and finishes the one that has it', async () => {
    const n = await running(500, { slots: 1 }), a = n.channel(), b = n.channel();
    const first = await a.ask(), t = Date.now(), second = b.ask();
    await until(() => n.node.status().slots?.waiting === 1);
    assert.equal(n.node.toFinish(), 1, 'the one that waits is not one to finish');
    const drained = n.node.drain(), told = await second;
    assert.equal(told.status, 503);
    assert.equal(((await told.json()) as { error: { code: string } }).error.code, 'stopping');
    assert.ok(Date.now() - t < 450);
    assert.ok((await first.text()).includes('last'));
    await a.sign();
    assert.deepEqual(await drained, { answers: 0, unsigned: 0 });
  });

  it('lets a payout that is on its way land first, for a few seconds at most', async () => {
    const n = await running(1);
    n.inside.paying = true;
    setTimeout(() => (n.inside.paying = false), 200);
    const t = Date.now();
    await n.node.drain();
    assert.ok(Date.now() - t >= 180 && Date.now() - t < 1_000);
  });

  it('takes work again when the same node listens again', async () => {
    const n = await running(1), c = n.channel();
    await n.node.drain();
    assert.equal((await c.ask()).status, 503);
    (n.node as unknown as { server: Server }).server.closeAllConnections();
    await n.node.close();
    const again = await n.node.listen();
    const r = await fetch(`http://127.0.0.1:${(again.address() as AddressInfo).port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': c.address }, body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }) });
    assert.equal(r.status, 200);
    await r.text();
  });
});

describe('what an operator reads when a node stops', () => {
  it('says how many answers it finishes first, and what is left at the end', () => {
    assert.equal(finishingLine(1), 'stopping: 1 answer to finish first, for up to 18 s. Nothing new is taken. Press Ctrl-C again to stop at once');
    assert.match(finishingLine(3), /^stopping: 3 answers to finish first/);
    assert.equal(stoppedLine({ answers: 0, unsigned: 0 }, 0n, 'x'), 'stopped.');
    assert.equal(stoppedLine({ answers: 0, unsigned: 0 }, 4_200n, 'orrery provider redeem --config p.json'),
      'stopped. $0.004200 is signed to this node and not paid out yet: that happens when it is on again, or now with orrery provider redeem --config p.json');
    assert.equal(stoppedLine({ answers: 1, unsigned: 2 }, 0n, 'x'),
      'stopped, with 1 answer cut off, still going after the time to finish and 2 answers not signed for yet (a router signs for it before this node answers it again).');
  });
});

describe('what runs a node gives it the time to finish', () => {
  const o = { command: ['/x/node', '/x/cli.js', 'join'], env: { PATH: '/bin' }, log: '/x/node.log' };
  it('a Mac waits 30 seconds before it ends the node, and a new one is not started while the last one is going', () => {
    if (process.platform === 'darwin') assert.equal(JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], { input: plist(o), encoding: 'utf8' })).ExitTimeOut, 30);
    assert.match(plist(o), /<key>ExitTimeOut<\/key>\s*<integer>30<\/integer>/);
    assert.ok((turnOn('launchd', '/x/f', 501).at(-1)!.tries ?? 0) * 1_000 > STOP_MS);
  });

  it('a container does too', () => {
    assert.match(composeFile({ cfg: { upstream: { baseUrl: 'http://10.0.0.2:8000/v1' } }, configPath: '/s/provider.json', home: '/s', port: 7171, pkg: 'orrery-node@1.0.0' } as never), /\n {4}stop_grace_period: 30s\n/);
  });

  it('nothing is started in its place, and it is not called off, before the last one has let go of its port', () => {
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    const room = cli.slice(cli.indexOf('async function makeRoom'), cli.indexOf('async function handOver'));
    assert.ok(room.indexOf('await alwaysOff(') < room.indexOf('await gone(config)'));
    const hand = cli.slice(cli.indexOf('async function handOver'), cli.indexOf('async function joinNetwork'));
    assert.ok(hand.indexOf('await node.drain()') > 0 && hand.indexOf('await node.drain()') < hand.indexOf('await alwaysOn('));
  });
});

describe('the queue for a slot', () => {
  it('empties at once, and the slots that are taken stay taken', async () => {
    const s = new Slots(1, 5_000), first = await s.take(0), waits = [s.take(0), s.take(500)], t = Date.now();
    s.turnAway();
    assert.deepEqual(await Promise.all(waits), [null, null]);
    assert.ok(Date.now() - t < 100);
    assert.equal(s.state.busy, 1);
    assert.equal(s.state.waiting, 0);
    first!.give();
    assert.equal(s.state.busy, 0);
  });
});

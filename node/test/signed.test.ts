// An answer signed by the node that gave it: the words, the question and the time, checked by whoever gets the file later.
import assert from 'node:assert/strict';
import { createPublicKey, verify as edVerify } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { askedFor, hashesOf, holds, linesOf, readSigned, type Signed, type Verify } from '../src/signed.ts';

const closing: (() => void)[] = [];
after(() => { for (const c of closing) c(); });
const check: Verify = (key, message, sig) => edVerify(null, message, createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key]), format: 'der', type: 'spki' }), sig);

/** A node in front of a model server that says these pieces. */
async function node(pieces: Record<string, unknown>[], over: Partial<ProviderConfig> = {}) {
  const server = createServer((req, res) => {
    if (req.url !== '/v1/chat/completions') return void res.writeHead(req.url === '/v1/models' ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'list', data: [{ id: 'm:8b' }] }));
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d)).on('end', () => {
      seen.push(JSON.parse(Buffer.concat(parts).toString()));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      pieces.forEach((delta, i) => res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: i === pieces.length - 1 ? 'stop' : null }] })}\n\n`));
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 9, completion_tokens: 2, total_tokens: 11 } })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  }), seen: Record<string, unknown>[] = [];
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  closing.push(() => { server.closeAllConnections(); server.close(); });
  const n = new ProviderNode({
    name: 'Porch', listen: 0, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:1', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET,
    authority: Keypair.generate().publicKey.toBase58(), dataDir: mkdtempSync(join(tmpdir(), 'orrery-signed-')), upstream: { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` }, keepLoaded: false,
    models: [{ id: 'm', upstreamModel: 'm:8b', context: 8_192, maxOutput: 1_024, price: { input: 1_000_000, output: 1_000_000 } }], redeem: { everySecs: 3_600 }, ...over,
  } as ProviderConfig);
  n.log = () => undefined;
  const at = await n.listen(), channel = Keypair.generate().publicKey.toBase58();
  closing.push(() => { void n.close(); at.closeAllConnections(); });
  const ledger = (n as unknown as { ledger: Map<string, Record<string, unknown>> }).ledger;
  ledger.set(channel, {
    channel: { payer: Keypair.generate().publicKey, provider: n.pda, sessionKey: Keypair.generate().publicKey, mint: new PublicKey(USDC_MAINNET), id: 1n, deposit: 1_000_000n, redeemed: 0n, usageHash: Buffer.alloc(32), openedAt: 0n, closingAt: 0n },
    checkedAt: Date.now() + 60_000, owed: 0n, usageHash: Buffer.alloc(32), unpaid: [], redeemed: 0n,
  });
  return {
    key: n.node.publicKey.toBuffer().toString('hex'), seen,
    async ask(body: Record<string, unknown>) {
      const r = await fetch(`http://127.0.0.1:${(at.address() as AddressInfo).port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel }, body: JSON.stringify({ model: 'm', max_tokens: 10, stream: true, ...body }) });
      assert.equal(r.status, 200);
      const text = await r.text();
      // Paid, as a router pays after each answer.
      Object.assign(ledger.get(channel)!, { owed: 0n, unpaid: [] });
      const frames = text.split('event: orrery')[0]!.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)) as { model?: string; choices: { delta: { content?: string } }[]; signed?: unknown });
      return { words: frames.flatMap((f) => f.choices.map((c) => c.delta.content ?? '')).join(''), signed: frames.filter((f) => f.signed !== undefined), last: frames.at(-1)! };
    },
  };
}

const messages = [{ role: 'user', content: 'What is a lien?' }, { role: 'assistant', content: 'A claim.' }, { role: 'user', content: 'On what?' }];

describe('an answer signed by the node that gave it', () => {
  it('comes after the last word, fits the words, the question and the node, and nothing else', async () => {
    const n = await node([{ role: 'assistant', content: '' }, { content: 'On property' }, { content: ', until it is paid.\n' }]);
    const from = Math.floor(Date.now() / 1000), got = await n.ask({ messages, signed: true }), s = readSigned(got.last.signed)!;
    assert.deepEqual([got.words, got.signed.length, got.last.choices, got.last.model], ['On property, until it is paid.\n', 1, [], 'm']);
    assert.ok(s && s.key === n.key && s.at >= from && s.at <= Date.now() / 1000 + 1);
    assert.ok(await holds(s, 'm', got.words, check));
    assert.deepEqual({ asked: s.asked, last: s.last }, await hashesOf(messages));
    assert.ok(await askedFor(s, 'On what?'));
    assert.ok(!(await askedFor(s, 'What is a lien?')));
    // One word, the model, the time or the question changed: it does not hold.
    assert.ok(!(await holds(s, 'm', got.words.replace('until', 'even if'), check)));
    assert.ok(!(await holds(s, 'm2', got.words, check)));
    for (const other of [{ at: s.at - 60 }, { last: s.asked }, { asked: s.last }, { key: Keypair.generate().publicKey.toBuffer().toString('hex') }]) assert.ok(!(await holds({ ...s, ...other }, 'm', got.words, check)));
    // The word that asks for it is for the node alone.
    assert.ok(n.seen.every((b) => !('signed' in b)));
  });

  it('is there only when it was asked for, and not where the owner turned it off', async () => {
    const words = [{ content: 'Yes.' }], n = await node(words), off = await node(words, { signAnswers: false });
    assert.deepEqual([(await n.ask({ messages })).signed.length, (await n.ask({ messages, signed: 'yes' })).signed.length, (await n.ask({ messages, signed: true })).signed.length], [0, 0, 1]);
    const got = await off.ask({ messages, signed: true });
    assert.deepEqual([got.words, got.signed.length], ['Yes.', 0]);
    assert.ok(off.seen.every((b) => !('signed' in b)));
  });

  it('covers the tools an answer has run, and is not given for nothing or for several answers in one', async () => {
    const tools = await node([{ content: 'Looking it up.' }, { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'read', arguments: '{}' } }] }]), none = await node([{ role: 'assistant', content: '' }, { content: ' \n' }]);
    const got = await tools.ask({ messages, signed: true }), s = readSigned(got.last.signed)!, run = [{ name: 'read', arguments: '{}' }];
    assert.deepEqual([got.signed.length, await holds(s, 'm', 'Looking it up.', check, run), await holds(s, 'm', 'Looking it up.', check)], [1, true, false]);
    assert.equal(s.asked, (await hashesOf(messages)).asked);
    assert.equal((await tools.ask({ messages, signed: true, n: 2 })).signed.length, 0);
    assert.equal((await none.ask({ messages, signed: true })).signed.length, 0);
  });

  it('still fits after a file or an editor changed how lines end', async () => {
    const kp = Keypair.generate(), n = await node([{ content: 'One.\r\nTwo.\n\n' }]), s = readSigned((await n.ask({ messages: [{ role: 'user', content: ' Count.\r\nPlease. ' }], signed: true })).last.signed)!;
    assert.ok(await holds(s, 'm', 'One.\nTwo.', check));
    assert.ok(await askedFor(s, 'Count.\nPlease.'));
    assert.ok(!(await holds(s, 'm', 'One.\n\nTwo.', check)));
    assert.ok(!(await holds({ ...s, key: kp.publicKey.toBuffer().toString('hex') }, 'm', 'One.\nTwo.', check)));
  });

  it('is six lines that anybody can write down again', async () => {
    const s: Pick<Signed, 'at' | 'asked' | 'last'> = { at: 1_798_570_000, ...(await hashesOf([{ role: 'user', content: 'Hi' }])) };
    const lines = Buffer.from(await linesOf('m', s, 'Hello')).toString().split('\n');
    assert.deepEqual(lines.slice(0, 3), ['orrery/answer/1', 'm', '1798570000']);
    assert.equal(lines.length, 6);
    // SHA-256 of "Hi" and of "Hello".
    assert.deepEqual(lines.slice(4), ['3639efcd08abb273b1619e82e78c29a7df02c1051b1820e99fc395dcaa3326b8', '185f8db32271fe25f561a6fc938b2e264306ec304eda518007d1764826381969']);
  });

  it('is read only when every part of it is there', () => {
    const s = { at: 1, asked: 'a'.repeat(64), last: 'b'.repeat(64), key: 'c'.repeat(64), sig: 'd'.repeat(128) };
    assert.deepEqual(readSigned({ ...s, more: 1 }), s);
    for (const bad of [null, 7, 'x', {}, { ...s, at: 0 }, { ...s, at: 1.5 }, { ...s, asked: 'a' }, { ...s, last: 'B'.repeat(64) }, { ...s, key: 'z'.repeat(64) }, { ...s, sig: 'd'.repeat(64) }]) assert.equal(readSigned(bad), null);
  });

  it('is checked alike by the page and the command', () => {
    assert.equal(readFileSync('src/signed.ts', 'utf8'), readFileSync('../web/src/lib/signed.ts', 'utf8'));
  });
});

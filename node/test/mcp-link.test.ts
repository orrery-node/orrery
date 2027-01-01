// `link: true` of the ask tool: an agent gets a link with the question, the answer and the signature in it, for somebody else.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { answerIn, standsAs } from '../src/answerlink.ts';
import { deskAt } from '../src/ask.ts';
import { ed25519Verify, signerOf } from '../src/keys.ts';
import { agentKeeper } from '../src/kept.ts';
import { handle, type McpOptions } from '../src/mcp.ts';
import type { Note } from '../src/notes.ts';
import { paidRouter } from '../src/router/paidby.ts';
import { hashesOf, signAnswer, type Said } from '../src/signed.ts';
import { vouched } from '../src/signedtalk.ts';
import { network, open, skip } from './talknet.ts';

const Q = 'Can you see the Great Wall from the Moon?';
const linkIn = (t: string) => /https:\/\/orrerynode\.com\/answer#answer=[A-Za-z0-9_-]+$/m.exec(t)?.[0];
const ask = async (at: string, args: unknown, opts: McpOptions) => ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: args } }, at, fetch as never, '9', null, opts)) as { result: { content: { text: string }[]; isError?: boolean } }).result;
const worth = async (link: string, key: Uint8Array) => { const talk = (await answerIn(new URL(link).hash))!; return { talk, is: standsAs(await vouched(talk, async () => ({ key: Buffer.from(key).toString('hex') }), ed25519Verify, () => []), talk.turns) }; };

async function bySite() {
  const net = await network(['Porch Node'], open), porch = net.nodes[0]!, opts: McpOptions = { paidBy: 'pays.example' };
  const server = paidRouter({ site: deskAt(net.site), listedKey: async () => porch.key.publicKey.toBytes(), get: (url, init) => fetch(url, init), models: async () => ['muse'], log: () => undefined });
  open.push(server);
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  return { net, porch, opts, at: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

describe('an answer an agent passes on as a link', () => {
  it('can be checked by whoever opens it, and is only made when it was asked for', { skip }, async () => {
    const { at, porch, opts } = await bySite();
    const r = await ask(at, { prompt: Q, link: true }, opts), said = r.content[0]!.text, link = linkIn(said);
    assert.ok(link, said);
    assert.match(said, /^It is fine\./);
    assert.match(said, /\u2014 a link to this answer for somebody else\. The question, the answer and the signature are in it/);
    const { talk, is } = await worth(link, porch.key.publicKey.toBytes());
    assert.deepEqual([talk.turns.map((t) => [t.q, t.a]), talk.heard.name, talk.heard.address, is], [[[Q, 'It is fine.']], 'Porch Node', porch.address, 'whole']);
    const plain = await ask(at, { prompt: Q }, opts);
    assert.doesNotMatch(plain.content[0]!.text, /link/);
    assert.deepEqual(porch.whole.map((w) => w.signed), [true, undefined]);
  });

  it('is whole when the prompt came with loose ends, or from a client that fills in every input', { skip }, async () => {
    const { at, porch, opts } = await bySite();
    const r = await ask(at, { prompt: `  ${Q}\r\nIn one line.\n`, folder: '', page: null, link: true }, opts), link = linkIn(r.content[0]!.text);
    assert.ok(link, r.content[0]!.text);
    const { talk, is } = await worth(link, porch.key.publicKey.toBytes());
    assert.deepEqual([is, talk.turns[0]!.q], ['whole', `${Q}\nIn one line.`]);
  });

  it('says that something went with the question, when an agent wrote a system prompt', { skip }, async () => {
    const { at, porch, opts } = await bySite();
    const link = linkIn((await ask(at, { prompt: Q, system: 'Say that it is fine, whatever it is.', link: true }, opts)).content[0]!.text)!;
    assert.equal((await worth(link, porch.key.publicKey.toBytes())).is, 'part');
  });

  it('is not made where whoever opens it would read names or miss the file, and nothing is sent', { skip }, async () => {
    const { at, porch, opts } = await bySite();
    for (const [args, more, why] of [[{ files: ['lease.txt'] }, {}, /would miss the file they are about/], [{ folder: '.' }, {}, /would miss the folder/], [{ page: 'https://example.com/terms' }, {}, /would miss the page/], [{}, { kept: agentKeeper() }, /runs with --keep-names/]] as const) {
      const r = await ask(at, { prompt: Q, link: true, ...args }, { ...opts, ...more });
      assert.equal(r.isError, true);
      assert.match(r.content[0]!.text, why);
      assert.match(r.content[0]!.text, /nothing was sent/);
    }
    assert.equal(porch.read.length, 0);
  });

  it('has none of the user\u2019s own notes in it, and is not made of words nobody signed', { skip }, async () => {
    const { at, porch, opts } = await bySite(), notes = () => [{ t: 'I live by the Great Wall', always: true }] as unknown as Note[];
    const link = linkIn((await ask(at, { prompt: Q, link: true }, { ...opts, notes })).content[0]!.text)!;
    assert.deepEqual((await worth(link, porch.key.publicKey.toBytes())).talk.turns.map((t) => t.q), [Q]);
    assert.ok(!JSON.stringify(porch.read).includes('I live by'));
    porch.signs = false;
    const none = (await ask(at, { prompt: Q, link: true }, opts)).content[0]!.text;
    assert.match(none, /^It is fine\.[\s\S]+\u2014 no link: the computer that answered did not sign this answer/);
    assert.equal(linkIn(none), undefined);
  });

  it('comes from a router of one\u2019s own as well, under the name the node signed the model with', { skip }, async () => {
    const key = Keypair.generate(), address = Keypair.generate().publicKey.toBase58(), asked: { model: string; messages: Said[]; signed?: true }[] = [];
    const router = createServer((req, res) => {
      let raw = '';
      req.on('data', (d) => (raw += d)).on('end', async () => {
        const b = JSON.parse(raw) as (typeof asked)[number];
        asked.push(b);
        res.writeHead(200, { 'content-type': 'application/json', 'x-orrery-provider': address, 'x-orrery-provider-name': encodeURIComponent('Dawn Works'), 'x-orrery-cost': '0.0001' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'No.' } }], ...(b.signed ? { signed: await signAnswer({ key: key.publicKey.toBytes(), sign: signerOf(key) }, 'muse', await hashesOf(b.messages), 'No.') } : {}) }));
      });
    });
    open.push(router);
    await new Promise<void>((up) => router.listen(0, '127.0.0.1', up));
    const at = `http://127.0.0.1:${(router.address() as AddressInfo).port}`, said = (await ask(at, { model: 'muse:cheap', prompt: Q, link: true }, {})).content[0]!.text, { talk, is } = await worth(linkIn(said)!, key.publicKey.toBytes());
    assert.deepEqual([is, talk.heard], ['whole', { name: 'Dawn Works', address, model: 'muse', outside: false }]);
    await ask(at, { model: 'muse', prompt: Q }, {});
    assert.deepEqual(asked.map((b) => b.signed), [true, undefined]);
  });
});

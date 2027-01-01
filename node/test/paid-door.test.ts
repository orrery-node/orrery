// orrerynode.com pays for five questions and then names a price: the next one is handed, sealed as it is, to a paid desk
// (web/src/lib/paiddesk.ts). The site must not change what is sold or who is paid, must not say it is free of charge when it
// cannot know, and must not show the address of the server behind it.
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { chargedIn, Purse, termsIn, toHeader } from '../src/x402.ts';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDesk, serveDesk, slipIn, startDesk } from '../src/desk/desk.ts';
import { keyLine, keysAt, newKey, signedFor } from '../src/desk/key.ts';
import { Prepaid } from '../src/desk/prepaid.ts';
import { forSale, handOver, inAdvance, keysNow, LIST_CHARS, paidDesk, paymentIn, priceFor, priceNow, sellKey } from '../../web/src/lib/paiddesk.ts';

const SITE = 'https://orrerynode.com/api/try', BOX = { to: 'node', model: 'muse', epk: 'e', box: 'b' }, MINT = Keypair.generate().publicKey, SELLER = Keypair.generate().publicKey.toBase58();
const TERMS = { scheme: 'exact', network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', amount: '20000', asset: MINT.toBase58(), payTo: SELLER, maxTimeoutSeconds: 60, extra: { feePayer: SELLER, recentBlockhash: Keypair.generate().publicKey.toBase58() } };
const COSTS = 'An answer here costs $0.02 in USDC on Solana, paid with x402.';

describe('a site that names a price once its free questions are used', () => {
  let desk: Server, at: URL, mode: 'sells' | 'broken' | 'silent' = 'sells';
  const heard: { payment: string | null; from: string | null; body: unknown }[] = [];
  const textOf = async (req: IncomingMessage) => { let s = ''; for await (const c of req) s += c; return s; };
  before(async () => {
    desk = createServer(async (req, res) => {
      if (req.method === 'GET') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ online: mode === 'sells', charge: '0.02' }));
      const payment = (req.headers['payment-signature'] as string | undefined) ?? null;
      heard.push({ payment, from: (req.headers['x-forwarded-for'] as string | undefined) ?? null, body: JSON.parse(await textOf(req)) });
      if (mode === 'broken') return void res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"something inside"}');
      if (!payment) return void res.writeHead(402, { 'content-type': 'application/json', 'payment-required': toHeader({ x402Version: 2, error: COSTS, resource: { url: `http://${req.headers.host}/api/try`, description: 'One answer', mimeType: 'application/x-ndjson' }, accepts: [TERMS] }) }).end(JSON.stringify({ error: COSTS }));
      if (mode === 'silent') return void res.writeHead(502, { 'content-type': 'application/json' }).end('{"error":"No answer came. Nothing was charged."}');
      res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'payment-response': toHeader({ success: true, transaction: 'T'.repeat(88), amount: '20000' }) });
      res.write('{"t":"box","d":"AAAA"}\n');
      setTimeout(() => res.end('{"t":"paid"}\n'), 60);
    }).listen(0, '127.0.0.1');
    await new Promise((up) => desk.once('listening', up));
    at = paidDesk(`http://127.0.0.1:${(desk.address() as AddressInfo).port}`)!;
  });
  after(() => { desk.closeAllConnections(); desk.close(); });

  it('sells nothing until it is told where the desk is', () => {
    for (const said of [undefined, '', 'desk', 'ftp://desk', 'javascript:1']) assert.equal(paidDesk(said), null);
    assert.equal(paidDesk('http://orrery-desk:7400')!.href, 'http://orrery-desk:7400/api/try');
  });

  it('says why, what an answer costs, and names itself as the place to pay', async () => {
    const r = (await handOver(at, BOX, { payment: null, visitor: '203.0.113.7', at: SITE, first: 'Five questions per ten minutes from one address.' }))!;
    assert.equal(r.status, 402);
    assert.deepEqual(await r.json(), { error: `Five questions per ten minutes from one address. ${COSTS}` });
    const tag = JSON.parse(Buffer.from(r.headers.get('payment-required')!, 'base64').toString()) as { resource: { url: string; description: string }; accepts: unknown[] };
    assert.deepEqual([tag.resource.url, tag.resource.description, tag.accepts], [SITE, 'One answer', [TERMS]]);
    assert.ok(![...r.headers.values()].some((v) => Buffer.from(v, 'base64').toString().includes('127.0.0.1')));
    assert.deepEqual(heard.at(-1), { payment: null, from: '203.0.113.7', body: { sealed: BOX } });
  });

  it('gives terms a wallet can sign, for the desk and nobody else', async () => {
    const r = (await handOver(at, BOX, { payment: null, visitor: 'x', at: SITE }))!, header = r.headers.get('payment-required');
    const terms = termsIn(header, { mint: MINT, most: 20_000n });
    assert.ok(typeof terms !== 'string', String(terms));
    assert.equal(terms.payTo, SELLER);
    const signed = await new Purse({ wallet: Keypair.generate(), mint: MINT, most: 20_000n, blockhash: async () => { throw new Error('the price names a block'); } }).forOne().sign(header!, SITE);
    const paid = (await handOver(at, BOX, { payment: signed, visitor: 'x', at: SITE }))!;
    assert.equal(paid.status, 200);
    assert.equal(heard.at(-1)!.payment, signed);
    assert.equal(chargedIn(paid.headers.get('payment-response'))!.transaction, 'T'.repeat(88));
  });

  it('hands the answer on as it comes', async () => {
    const r = (await handOver(at, BOX, { payment: 'p', visitor: 'x', at: SITE }))!, read = r.body!.getReader();
    assert.equal(r.headers.get('content-type'), 'application/x-ndjson; charset=utf-8');
    assert.equal(new TextDecoder().decode((await read.read()).value), '{"t":"box","d":"AAAA"}\n');
    assert.equal(new TextDecoder().decode((await read.read()).value), '{"t":"paid"}\n');
  });

  it('says what the desk said when no answer came', async () => {
    mode = 'silent';
    const r = (await handOver(at, BOX, { payment: 'p', visitor: 'x', at: SITE }))!;
    mode = 'sells';
    assert.deepEqual([r.status, await r.json()], [502, { error: 'No answer came. Nothing was charged.' }]);
  });

  it('names no price when the desk has none, and never says a payment on its way was not made', async () => {
    mode = 'broken';
    assert.equal(await handOver(at, BOX, { payment: null, visitor: 'x', at: SITE }), null);
    mode = 'sells';
    const gone = async () => { throw new Error('closed'); };
    assert.equal(await handOver(at, BOX, { payment: null, visitor: 'x', at: SITE }, gone), null);
    const r = (await handOver(at, BOX, { payment: 'p', visitor: 'x', at: SITE }, gone))!, said = ((await r.json()) as { error: string }).error;
    assert.equal(r.status, 502);
    assert.match(said, /Look at your wallet before you pay again/);
    assert.doesNotMatch(said, /nothing was charged/i);
  });

  it('names the price to a request with nothing in it, and to no other', async () => {
    const who = { payment: null, visitor: 'x', at: SITE };
    for (const body of [null, {}]) {
      const r = (await priceFor(at, body, who))!, tag = JSON.parse(Buffer.from(r.headers.get('payment-required')!, 'base64').toString()) as { resource: { url: string } };
      assert.deepEqual([r.status, tag.resource.url, heard.at(-1)!.body], [402, SITE, {}]);
    }
    const before = heard.length;
    assert.deepEqual([await priceFor(at, { prompt: '' }, who), await priceFor(at, { sealed: 1 }, who), await priceFor(null, null, who), heard.length], [null, null, null, before]);
  });

  it('asks the desk for its price once a minute', async () => {
    let asked = 0;
    const get = async (u: URL, i: RequestInit) => { asked += 1; return fetch(u, i); };
    assert.equal(await priceNow(at, get, 1_000_000), '0.02');
    assert.equal(await priceNow(at, get, 1_059_000), '0.02');
    assert.equal(asked, 1);
    mode = 'broken';
    assert.equal(await priceNow(at, get, 1_061_000), null);
    mode = 'sells';
    assert.equal(asked, 2);
  });

  it('hands a question that was paid for in advance over with what it brought, and nothing else of the kind', async () => {
    const pass = { i: 'aaaa', o: 'bbbb', paid: true }, r = (await handOver(at, BOX, { payment: null, visitor: '203.0.113.7', at: SITE, pass, more: true }))!;
    assert.deepEqual(heard.at(-1), { payment: null, from: '203.0.113.7', body: { sealed: BOX, pass, more: true } });
    // The stand-in wants a payment all the same, and whoever asked is told what it said.
    assert.equal(r.status, 402);
    await handOver(at, BOX, { payment: null, visitor: 'x', at: SITE, pass: { i: 'aaaa', o: 'bbbb' } });
    assert.deepEqual(heard.at(-1)!.body, { sealed: BOX }, 'a pass of today for holders is not for the desk');
    for (const not of [null, undefined, 'paid', { paid: 'true' }, { paid: 1 }]) assert.equal(inAdvance(not), false);
    mode = 'broken';
    assert.equal((await handOver(at, BOX, { payment: null, visitor: 'x', at: SITE, pass }))!.status, 500);
    mode = 'sells';
    const gone = (await handOver(at, BOX, { payment: null, visitor: 'x', at: SITE, pass }, async () => { throw new Error('closed'); }))!;
    assert.deepEqual([gone.status, ((await gone.json()) as { error: string }).error], [503, 'The desk that takes keys could not be reached. Ask again in a minute: an answer that never came can still be asked for.']);
  });

  it('is a desk that reads the list of nodes as often as its owner says', async () => {
    assert.equal(slipIn(['--charge', '0.02', '--refresh', '900']), null);
    for (const refresh of [5, 0.5, 90_000, Number.NaN]) await assert.rejects(startDesk({ wallet: Keypair.generate(), home: '/nowhere', rpc: 'http://127.0.0.1:1', refresh }), /--refresh is seconds between two readings of the list of nodes, from 10 to 86400/);
  });

  it('sells a key at its own address, has the desk behind sign its list, and hears nothing it could know the key by', async () => {
    const charge = {
      amount: 20_000n, seller: SELLER, take: (h: string) => (h === 'paid' ? { payer: Keypair.generate().publicKey, units: 1_000_000n } : 'the payment is not for this'), free: () => undefined, trouble: async () => null, fate: async () => null,
      settle: async (_p: unknown, before?: (tx: string) => void) => { before?.('T'.repeat(88)); return { signature: 'T'.repeat(88) }; },
      tag: async (url: string, error: string) => ({ x402Version: 2, error, resource: { url, description: 'A key', mimeType: 'application/json' }, accepts: [TERMS] }),
      receipt: () => toHeader({ success: true, transaction: 'T'.repeat(88), amount: '1000000' }),
    } as never, prepaid = new Prepaid({ secret: new Uint8Array(32).fill(9), dir: mkdtempSync(join(tmpdir(), 'orrery-door-')), log: () => undefined, charge });
    const real = createDesk({ registry: { usable: () => [{ wire: 'x', manifest: { models: ['gpt-oss-120b', '<b>'].map((id) => ({ id, price: { input: 1, output: 1 } })) } }] }, log: () => undefined, channels: { todaySpent: () => 0n }, perAnswer: 10_000n, perDay: 1n } as never, { origins: [], models: [], perVisitor: 5, charge, prepaid });
    const server = serveDesk(real, { behindProxy: true, log: () => undefined }).listen(0, '127.0.0.1');
    after(() => { server.closeAllConnections(); server.close(); });
    await new Promise((up) => server.once('listening', up));
    const behind = paidDesk(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)!, bodies: string[] = [], tags: (string | null)[] = [], url = 'https://orrerynode.com/api/key';
    // The site, as its route does it.
    const get = async (u: string, i: { method: string; headers: Record<string, string>; body?: string }) => {
      assert.equal(u, url);
      if (i.method === 'GET') return Response.json(await keysNow(behind, fetch, 5_000_000));
      bodies.push(i.body!);
      const r = await sellKey(behind, JSON.parse(i.body!) as object, { payment: i.headers['payment-signature'] ?? null, visitor: '203.0.113.7', at: url });
      tags.push(r.headers.get('payment-required'));
      return r;
    };
    const site = new URL(SITE), key = newKey(site.host, 50), said = (await keysAt(site, get as never))!;
    assert.deepEqual([said.charge, said.packs[0]], ['0.02', { answers: 50, usd: '1.00' }]);
    assert.deepEqual(((await keysNow(behind, fetch, 5_000_000)) as { models?: string[] }).models, ['gpt-oss-120b'], 'the page that sells keys names what they can be used with');
    await assert.rejects(signedFor(key, site, said, get as never), /orrerynode\.com has not been paid for this key/);
    const first = await signedFor(key, site, said, get as never, { sign: async () => 'paid', signed: () => true, landed: () => undefined } as never), again = await signedFor(key, site, said, get as never);
    assert.deepEqual([first.passes.length, first.charged!.transaction, again.charged], [50, 'T'.repeat(88), null]);
    assert.deepEqual(again.passes, first.passes);
    const tag = JSON.parse(Buffer.from(tags.find(Boolean)!, 'base64').toString()) as { resource: { url: string } };
    assert.equal(tag.resource.url, url);
    assert.ok(!Buffer.from(tags.find(Boolean)!, 'base64').toString().includes('127.0.0.1'));
    for (const b of bodies) for (const p of first.passes) assert.ok(!b.includes(p.i) && !b.includes(p.o) && !b.includes(keyLine(key).split('-')[2]));
    const long = newKey(site.host, 1_000), { listOf } = await import('../src/desk/key.ts');
    assert.ok(JSON.stringify({ answers: 1_000, list: (await listOf(long)).map((x) => Buffer.from(x.element).toString('base64')) }).length < LIST_CHARS);
    server.closeAllConnections();
    server.close();
    const no = await sellKey(behind, {}, { payment: 'paid', visitor: 'x', at: url }, async () => { throw new Error('closed'); });
    assert.deepEqual([no.status, /same key again .* nothing more is charged/.test(((await no.json()) as { error: string }).error)], [503, true]);
    assert.equal(await keysNow(behind, async () => new Response('{}', { status: 404 }), 6_000_000), null);
  });

  it('says on the page of its limits which keys there are', async () => {
    const get = async () => Response.json({ online: true, charge: '0.02', keys: [{ answers: 50, usd: '1.00' }, { answers: 'many', usd: '1' }, { answers: 250, usd: '<b>' }] });
    assert.deepEqual((await forSale(at, get, 9_000_000)).keys, [{ answers: 50, usd: '1.00' }]);
    assert.deepEqual((await forSale(at, async () => Response.json({ online: false, charge: '0.02', keys: [{ answers: 50, usd: '1.00' }] }), 9_061_000)).keys, []);
    // What a picture takes of a key, for /draw and /key: the fewest there is, and nothing from a desk whose keys don't draw.
    const takes = async (pictures: unknown, now: number) => (await forSale(at, async () => Response.json({ online: true, charge: '0.02', keys: [{ answers: 50, usd: '1.00' }], pictures }), now)).picture;
    assert.deepEqual([await takes([{ model: 'krea-2-turbo', answers: 3 }, { model: 'sdxl-1.0', answers: 1 }], 9_200_000), await takes(undefined, 9_300_000), await takes([{ answers: -1 }, { answers: '2' }, null], 9_400_000)], [1, null, null]);
  });

  it('reads the payment where the standard puts it', () => {
    assert.equal(paymentIn(new Headers({ 'PAYMENT-SIGNATURE': 'x' })), 'x');
    assert.equal(paymentIn(new Headers()), null);
  });
});

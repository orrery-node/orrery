// orrerynode.com pays for five questions and then names a price: the next one is handed, sealed as it is, to a paid desk
// (web/src/lib/paiddesk.ts). The site must not change what is sold or who is paid, must not say it is free of charge when it
// cannot know, and must not show the address of the server behind it.
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { chargedIn, Purse, termsIn, toHeader } from '../src/x402.ts';
import { slipIn, startDesk } from '../src/desk/desk.ts';
import { handOver, paidDesk, paymentIn, priceNow } from '../../web/src/lib/paiddesk.ts';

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

  it('is a desk that reads the list of nodes as often as its owner says', async () => {
    assert.equal(slipIn(['--charge', '0.02', '--refresh', '900']), null);
    for (const refresh of [5, 0.5, 90_000, Number.NaN]) await assert.rejects(startDesk({ wallet: Keypair.generate(), home: '/nowhere', rpc: 'http://127.0.0.1:1', refresh }), /--refresh is seconds between two readings of the list of nodes, from 10 to 86400/);
  });

  it('reads the payment where the standard puts it', () => {
    assert.equal(paymentIn(new Headers({ 'PAYMENT-SIGNATURE': 'x' })), 'x');
    assert.equal(paymentIn(new Headers()), null);
  });
});

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { parseReceipt, receiptHeader, receiptSentence, type Receipt } from '../src/privacy.ts';
import { fetchNode, setLanNodes, setNodeProxy } from '../src/proxy.ts';
import { traveled, traveledLine, type LoggedTrip } from '../src/spend.ts';
import { handle } from '../src/mcp.ts';

const wire: Receipt = { seal: 'wire', payment: 'inside', sent: 1024, withheld: ['user', 'metadata'], path: 'proxy', paced: 100 };

describe('the privacy receipt on every answer', () => {
  it('goes into one header and comes back out the same', () => {
    assert.equal(receiptHeader(wire), 'seal=wire; payment=inside; sent=1024; withheld=user,metadata; path=proxy; paced=100');
    assert.deepEqual(parseReceipt(receiptHeader(wire)), wire);
    const bare: Receipt = { seal: 'plain', payment: 'headers', sent: 2048, withheld: [], path: 'direct', paced: 0 };
    assert.equal(receiptHeader(bare), 'seal=plain; payment=headers; sent=2048; withheld=none; path=direct; paced=0');
    assert.deepEqual(parseReceipt(receiptHeader(bare)), bare);
  });

  it('is not read from a header that says something it cannot', () => {
    for (const h of [null, '', 'seal=open; payment=inside; sent=1024; withheld=none; path=direct; paced=0', 'seal=wire; payment=inside; sent=-1; withheld=none; path=direct; paced=0',
      'seal=wire; payment=inside; sent=1024; path=direct; paced=0', 'seal=wire; payment=maybe; sent=1024; withheld=none; path=direct; paced=0', 'seal=wire; payment=inside; sent=1024; withheld=none; path=tor; paced=0',
      'seal=wire; payment=inside; sent=1.5; withheld=none; path=direct; paced=0']) {
      assert.equal(parseReceipt(h), null, String(h));
    }
  });

  it('reads as one line of what the node and anything in between could see', () => {
    assert.equal(receiptSentence(wire), 'sealed to the node’s own key, payment inside the seal · padded to 1 KiB, so its length shows the size class and not the prompt · dropped user, metadata · through your proxy, so the node saw the proxy’s address, not yours · the answer came back one frame every 100 ms · this router logged the token counts and the price, never the prompt or the answer');
    const enclave = receiptSentence({ seal: 'enclave', payment: 'inside', sent: 4096, withheld: [], path: 'direct', paced: 0 }, 'AMD SEV-SNP');
    assert.match(enclave, /^sealed to an enclave this computer verified \(AMD SEV-SNP\), payment inside the seal · padded to 4 KiB/);
    assert.match(enclave, / · no client IDs to drop · straight from this computer, so the node saw your address · the answer came back a chunk per frame · /);
    const plain = receiptSentence({ seal: 'plain', payment: 'headers', sent: 1024, withheld: [], path: 'relay', paced: 0 });
    assert.match(plain, /^as plain JSON inside TLS, which the node’s host can read · /);
    assert.match(plain, / · through a peer’s relay, so the node saw the relay’s address, not yours · this router logged/);
    assert.match(receiptSentence({ ...wire, path: 'lan' }), / · to a node on this network, at its address here · /);
  });
});

describe('fetchNode says which way a request went', () => {
  let server: Server;
  let url = '';
  after(() => { setLanNodes([]); setNodeProxy(null); server?.close(); });

  it('straight, or to a node on this network', async () => {
    server = createServer((_q, res) => res.end('ok'));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const ways: string[] = [];
    setNodeProxy(null);
    assert.equal(await (await fetchNode(`${url}/v1/x`, { onPath: (p) => ways.push(p) })).text(), 'ok');
    setLanNodes([url]);
    assert.equal(await (await fetchNode(`${url}/v1/x`, { onPath: (p) => ways.push(p) })).text(), 'ok');
    assert.deepEqual(ways, ['direct', 'lan']);
  });
});

describe('orrery spend says how a window of answers traveled', () => {
  const now = 1_800_000_000_000;
  const t = (x: Partial<LoggedTrip>): LoggedTrip => ({ at: now - 60_000, model: 'm', provider: 'P', providerName: 'P', inputTokens: 1, outputTokens: 1, cost: '0.000001', ...x });

  it('adds up the seal, the payment and the way of each answer the log kept them for', () => {
    const trips = [
      t({ seal: 'enclave', sealed: true, inside: true, path: 'proxy' }),
      t({ seal: 'wire', wire: true, inside: true, path: 'proxy', withheld: ['user'] }),
      t({ seal: 'wire', wire: true, path: 'relay' }),
      t({ seal: 'plain', path: 'direct' }),
      t({ seal: 'wire', wire: true, inside: true, path: 'lan' }),
    ];
    const got = traveled(trips, 86_400_000, now);
    assert.deepEqual(got, { answers: 5, known: 5, enclave: 1, wire: 3, plain: 1, inside: 3, away: 3, lan: 1, direct: 1, withheld: 1 } as typeof got);
    assert.equal(traveledLine(got), 'How these 5 answers traveled: 4 sealed (1 to an enclave, 3 to the node’s own key), 3 with the payment inside the seal, 1 plain JSON inside TLS · 3 through your proxy or a peer’s relay, 1 to nodes on this network, 1 straight from this computer · client IDs dropped from 1 · the log holds token counts and prices, never a prompt or an answer.');
  });

  it('says how many answers were logged before routers kept it, and nothing when none was', () => {
    const mixed = traveled([t({ seal: 'wire', wire: true, inside: true, path: 'direct' }), t({}), t({})], 86_400_000, now);
    assert.match(traveledLine(mixed), /^How 1 of these 3 answers \(the rest were logged before routers kept this\) traveled: 1 sealed \(1 to the node’s own key\), 1 with the payment inside the seal · 1 straight from this computer · none carried client IDs · /);
    assert.equal(traveledLine(traveled([t({}), t({ at: now - 2 * 86_400_000, seal: 'wire', path: 'direct' })], 86_400_000, now)), '');
  });
});

describe('orrery mcp reads the receipt into the line under an answer', () => {
  it('names the size it was padded to, the IDs dropped and the way it went', async () => {
    const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'm', prompt: 'hi' } } }, 'http://r', async () => ({
      ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Hello.' } }] }),
      headers: { get: (n: string) => ({ 'x-orrery-provider': '76UdbaSy69', 'x-orrery-cost': '0.000020', 'x-orrery-wire': '1', 'x-orrery-payment': 'inside', 'x-orrery-privacy': receiptHeader(wire) } as Record<string, string>)[n.toLowerCase()] ?? null },
    }), '0')) as { result: { content: { text: string }[] } };
    assert.match(out.result.content[0].text, /\n— traveled sealed to the node’s own key, payment inside the seal · padded to 1 KiB, so its length shows the size class and not the prompt · dropped user, metadata · through your proxy, so the node saw the proxy’s address, not yours · the answer came back one frame every 100 ms · this router logged the token counts and the price, never the prompt or the answer$/);
  });
});

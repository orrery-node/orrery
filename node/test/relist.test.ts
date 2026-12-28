// New prices that wait for a wallet: the node sells by the list Solana names, offers the new one, and switches once the
// listing names it. The node's side runs over real sockets on this computer; the site's side is the code of the page.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { USDC_MAINNET } from '../src/brand.ts';
import { ins, pda } from '../src/chain/program.ts';
import { listingLine, listingState } from '../src/provider/check.ts';
import { ProviderNode, type ProviderConfig } from '../src/provider/node.ts';
import { keepList, keptList, NEXT_LIST_PATH, Relist, standing, waitingLines, withList } from '../src/provider/relist.ts';
import { doorPasses } from '../src/wire-door.ts';
import { changes, relistReply, relistTx, waiting } from '../../web/src/lib/relist.ts';

const closing: (() => void)[] = [];
after(() => closing.forEach((c) => c()));

const owner = Keypair.generate();
const model = (id: string, input: number, output: number) => ({ id, context: 8_192, maxOutput: 1_024, price: { input, output } });
const config = (over: Partial<ProviderConfig> = {}): ProviderConfig => ({
  name: 'Cold Vale', listen: 0, host: '127.0.0.1', publicUrl: 'https://vale.example.org', rpcUrl: 'http://127.0.0.1:1', settleMint: USDC_MAINNET,
  authority: owner.publicKey.toBase58(), dataDir: mkdtempSync(join(tmpdir(), 'orrery-relist-')), upstream: { baseUrl: 'http://127.0.0.1:1/v1' },
  models: [model('old-8b', 100_000, 200_000), model('kept-8b', 50_000, 60_000)], redeem: { everySecs: 3_600 }, ...over,
} as ProviderConfig);
const listing = (n: ProviderNode, over: Record<string, unknown> = {}) => ({ active: true, manifestHash: n.manifestHash, endpoint: n.cfg.publicUrl, nodeKey: n.node.publicKey, ...over });
const hex = (n: ProviderNode) => n.manifestHash.toString('hex');
const make = (c: ProviderConfig) => new ProviderNode(c);

/** A node that has run as listed once, and provider.json edited since. */
function edited(over: Partial<ProviderConfig> = { models: [model('new-70b', 300_000, 900_000), model('kept-8b', 50_000, 70_000)] }) {
  const was = config({ holder: { tiers: [{ share: 10, off: 2_000 }] } }), before = make(was);
  keepList(before.dir, hex(before), was);
  const now = { ...was, ...over } as ProviderConfig;
  return { was, before, now, fresh: make(now) };
}

describe('a node started with prices its wallet has not signed', () => {
  it('sells by the list Solana names, and by nothing else of the old settings', () => {
    const { before, fresh } = edited({ models: [model('new-70b', 300_000, 900_000)], holder: undefined, upstream: { baseUrl: 'http://127.0.0.1:2/v1' } });
    const old = standing(fresh, listing(before), make);
    assert.ok(old);
    assert.equal(hex(old), hex(before));
    assert.deepEqual(old.cfg.models.map((m) => m.id), ['old-8b', 'kept-8b']);
    assert.deepEqual(old.cfg.holder?.tiers, [{ share: 10, off: 2_000 }], 'the holder terms on the list stand too');
    assert.equal(old.cfg.upstream.baseUrl, 'http://127.0.0.1:2/v1', 'what is not on the list is as provider.json says now');
  });

  it('runs as provider.json says when there is nothing to stand by', () => {
    const { before, fresh, was } = edited();
    const other = make(config());
    assert.equal(standing(fresh, null, make), null, 'not listed');
    assert.equal(standing(fresh, listing(fresh), make), null, 'the new list is the one on Solana');
    assert.equal(standing(fresh, listing(other, { nodeKey: fresh.node.publicKey }), make), null, 'Solana names a list this node never kept');
    assert.equal(standing(fresh, listing(before, { active: false }), make), null, 'closed');
    assert.equal(standing(fresh, listing(before, { endpoint: 'https://elsewhere.example.org' }), make), null, 'listed at another address');
    assert.equal(standing(fresh, listing(before, { nodeKey: other.node.publicKey }), make), null, 'listed with another key');
    writeFileSync(`${fresh.dir}/listed.json`, JSON.stringify({ hash: hex(before), parts: { ...withList(was, keptList(fresh.dir)!), models: [model('old-8b', 1, 1)] } }));
    assert.equal(standing(fresh, listing(before), make), null, 'what was kept no longer makes the list its hash names');
    writeFileSync(`${fresh.dir}/listed.json`, '{ not json');
    assert.equal(standing(fresh, listing(before), make), null, 'a file that cannot be read');
  });

  it('keeps the listed prices in a file only its owner reads, with no key in it', () => {
    const was = config({ upstream: { baseUrl: 'http://127.0.0.1:1/v1', apiKey: 'sk-secret' } }), n = make(was);
    keepList(n.dir, hex(n), was);
    assert.equal(statSync(`${n.dir}/listed.json`).mode & 0o077, 0);
    assert.doesNotMatch(readFileSync(`${n.dir}/listed.json`, 'utf8'), /sk-secret|upstream|wallet|authority/);
    assert.equal(keptList(n.dir)?.hash, hex(n));
  });

  it('offers the new list beside the one it sells by, and looks again whenever it is asked for it', async () => {
    const { before, fresh } = edited();
    const old = standing(fresh, listing(before), make)!;
    old.log = () => undefined;
    old.next = { hash: hex(fresh), bytes: fresh.manifestBytes };
    let asked = 0;
    old.nextAsked = () => { asked += 1; };
    const server = await old.listen();
    closing.push(() => { void old.close(); server.closeAllConnections(); });
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const now = await fetch(`${at}/v1/manifest`), next = await fetch(`${at}${NEXT_LIST_PATH}`);
    assert.equal(now.headers.get('x-orrery-manifest-sha256'), hex(before));
    assert.equal(next.headers.get('x-orrery-manifest-sha256'), hex(fresh));
    assert.deepEqual(((await next.json()) as { models: { id: string }[] }).models.map((m) => m.id), ['new-70b', 'kept-8b']);
    assert.equal(asked, 1);
    assert.equal((old.status() as { nextHash?: string }).nextHash, hex(fresh));
    old.next = null;
    assert.equal((await fetch(`${at}${NEXT_LIST_PATH}`)).status, 404, 'nothing waits');
    assert.equal(asked, 1);
    assert.ok(doorPasses('GET', NEXT_LIST_PATH) && !doorPasses('GET', NEXT_LIST_PATH, false) && !doorPasses('POST', NEXT_LIST_PATH), 'read through a carrier once listed');
  });

  it('hands its port over with nothing left open', async () => {
    const free = createServer();
    await new Promise<void>((r) => free.listen(0, '127.0.0.1', r));
    const port = (free.address() as AddressInfo).port;
    await new Promise((r) => free.close(r));
    const cfg = config({ listen: port }), first = make(cfg);
    first.log = () => undefined;
    await first.listen();
    await (await fetch(`http://127.0.0.1:${port}/v1/manifest`)).arrayBuffer();
    const t0 = Date.now();
    await first.handOver();
    assert.ok(Date.now() - t0 < 2_000, 'a connection kept alive does not hold it up');
    const second = make({ ...cfg, name: 'Cold Vale II' });
    second.log = () => undefined;
    const server = await second.listen();
    closing.push(() => { void second.close(); server.closeAllConnections(); });
    assert.equal(((await (await fetch(`http://127.0.0.1:${port}/v1/manifest`)).json()) as { name: string }).name, 'Cold Vale II');
  });
});

describe('looking for the signature', () => {
  it('hands over once, however many ask, and not before the listing names the new list', async () => {
    let named = 'a', reads = 0, went = 0, now = 0;
    const r = new Relist({ want: 'b', named: async () => { reads += 1; return named; }, go: async () => { went += 1; }, restMs: 100, now: () => now });
    now = 1_000;
    assert.equal(await r.look(), false);
    assert.equal(await r.look(), false);
    assert.equal(reads, 1, 'asked again at once, it does not read the chain again');
    named = 'b';
    now = 2_000;
    assert.deepEqual(await Promise.all([r.look(), r.look(), r.look()]), [true, true, true]);
    now = 3_000;
    assert.equal(await r.look(), true);
    assert.deepEqual([reads, went], [2, 1]);
  });

  it('stays as it is when Solana does not answer', async () => {
    let went = 0;
    const r = new Relist({ want: 'b', named: async () => { throw new Error('no answer'); }, go: async () => { went += 1; }, now: () => 9_000 });
    assert.equal(await r.look(), false);
    assert.equal(went, 0);
  });
});

describe('what the operator reads', () => {
  it('says where to sign, and names the site only for a node everyone sees', () => {
    const on = waitingLines({ config: 'provider.json', page: 'https://orrerynode.com/address/x' }).join('\n');
    assert.match(on, /sells by the list on Solana/);
    assert.match(on, /orrerynode\.com\/address\/x/);
    assert.match(on, /orrery provider register --config provider\.json/);
    assert.doesNotMatch(waitingLines({ config: 'provider.json', page: null }).join('\n'), /https?:/);
  });

  it('tells new prices that wait from new prices nobody loaded', () => {
    const A = Buffer.alloc(32, 1), B = Buffer.alloc(32, 2), chain = { active: true, manifestHash: A, endpoint: 'https://vale.example.org' };
    const at = { manifestHash: B, runningHash: A, publicUrl: chain.endpoint };
    assert.equal(listingState(chain, { ...at, nextHash: B }), 'prices_waiting');
    assert.equal(listingState(chain, { ...at, nextHash: Buffer.alloc(32, 3) }), 'prices_pending', 'edited again since the node started');
    assert.equal(listingState(chain, at), 'prices_pending');
    assert.match(listingLine('prices_waiting', { config: 'p.json', page: 'https://orrerynode.com/address/x' }), /switches by itself .*orrerynode\.com\/address\/x, or orrery provider register --config p\.json/);
  });
});

describe('the page the wallet signs on', () => {
  const { before, fresh } = edited();
  const owned = { authority: owner.publicKey.toBase58(), nodeKey: before.node.publicKey.toBase58() }, node = pda.provider(owner.publicKey).toBase58();
  const now = before.manifestBytes.toString('utf8'), next = fresh.manifestBytes.toString('utf8');
  const blockhash = Keypair.generate().publicKey.toBase58();

  it('shows what is new, what costs something else and what leaves', () => {
    const r = waiting({ owned, now, next });
    assert.equal(r.status, 200);
    assert.equal(r.body.hash, hex(fresh));
    assert.deepEqual(r.body.rows, [
      { id: 'new-70b', was: null, now: { input: 300_000, output: 900_000 } },
      { id: 'kept-8b', was: { input: 50_000, output: 60_000 }, now: { input: 50_000, output: 70_000 } },
      { id: 'old-8b', was: { input: 100_000, output: 200_000 }, now: null },
    ]);
    assert.deepEqual(changes([model('a', 1, 2)], [model('a', 1, 2)]), { rows: [], same: 1 });
  });

  it('gives the owner one transaction that names the new list and nothing else', () => {
    const r = relistReply({ owned, now, next, node, wallet: owned.authority, hash: hex(fresh), blockhash });
    assert.equal(r.status, 200);
    const tx = Transaction.from(Buffer.from(r.body.transaction as string, 'base64'));
    assert.equal(tx.instructions.length, 1);
    assert.equal(tx.feePayer?.toBase58(), owned.authority);
    assert.deepEqual(tx.instructions[0].data, ins.updateProvider(owner.publicKey, { manifestHash: fresh.manifestHash }).data);
    assert.deepEqual(tx.signatures.map((s) => s.publicKey.toBase58()), [owned.authority]);
  });

  it('gives nobody else one, nor one for a list the page did not show', () => {
    const ask = (over: object) => relistReply({ owned, now, next, node, wallet: owned.authority, hash: hex(fresh), blockhash, ...over });
    assert.equal(ask({ wallet: Keypair.generate().publicKey.toBase58() }).status, 403);
    assert.equal(ask({ hash: hex(before) }).status, 409);
    assert.equal(ask({ next: null }).status, 404);
    // Its owner's page asks on every visit, and nothing new is no error there.
    const read = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
    assert.match(read('app/api/relist/route.ts'), /return r\.status === 404 \? new Response\(null, \{ status: 204,/);
    assert.match(read('components/NewList.tsx'), /if \(\(await look\(\)\) === 204\) setStage\('live'\);/);
    assert.equal(ask({ next: '{}' }).status, 502);
    assert.equal(ask({ next: next.replace(owned.nodeKey, Keypair.generate().publicKey.toBase58()) }).status, 502, 'a list of another node');
    assert.equal(ask({ node: Keypair.generate().publicKey.toBase58() }).status, 400);
    assert.throws(() => relistTx({ wallet: owned.authority, node, hash: 'zz', blockhash }), /not the hash/);
    assert.ok(new PublicKey(node));
  });
});

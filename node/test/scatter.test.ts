import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import { runBatch } from '../src/batch.ts';
import { scattering } from '../src/scattering.ts';
import { paperOf } from '../src/translating.ts';
import { HAD_HALF, jobName, mostOf, oneOwnerLine, ownersOf, readScatter, SCATTER_HEADER, scatterHeader, Scattered, scatteredLine, within, type Job } from '../src/router/scatter.ts';
import { Router } from '../src/router/server.ts';

const open: Server[] = [], at = mkdtempSync(join(tmpdir(), 'orrery-scatter-'));
after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } rmSync(at, { recursive: true, force: true }); });
const serve = async (on: Parameters<typeof createServer>[1]): Promise<string> => {
  const s = createServer(on!);
  open.push(s);
  await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};

const job = (name: string, which?: number, pieces = 20): Job => ({ name, pieces, ...(which ? { which } : {}) }), by = (x: string): string => x, A = { owner: 'A', name: 'A' };
describe('a job nobody is to have all of', () => {
  it('goes piece by piece to whoever was sent the least of it', () => {
    const s = new Scattered(), nodes = ['A', 'B', 'C'], got: string[] = [];
    for (const bytes of [900, 400, 500, 100, 300, 200, 700, 100]) {
      const to = s.order(job('job-one-1'), bytes, nodes, by)[0]!;
      got.push(to);
      s.sent(job('job-one-1'), { owner: to, name: `Node ${to}` }, bytes);
    }
    assert.deepEqual(got, ['A', 'B', 'C', 'B', 'B', 'C', 'C', 'B'], 'the one with 900 at once waits until the others have as much');
    const went = s.went('job-one-1')!;
    assert.deepEqual([went.pieces, went.owners.length, went.owners[0]!.names, went.owners[0]!.pieces], [8, 3, ['Node C'], 3]);
    assert.equal(Math.round(went.owners.reduce((n, o) => n + o.share, 0)), 1);
    assert.deepEqual(s.order(job('another-job'), 5, nodes, by), nodes, 'each job is counted by itself, and among equals the order of the route stays');
    assert.equal(s.went('another-job'), null);
  });
  it('counts a piece when it leaves, also one whose node never answers', () => {
    const s = new Scattered();
    s.sent(job('job-one-1'), A, 100);
    assert.deepEqual(s.order(job('job-one-1'), 100, ['A', 'B'], by), ['B', 'A']);
  });
  it('takes a piece that is asked about again back to where it was read, which tells nobody more', () => {
    const s = new Scattered();
    s.sent(job('job-one-1', 1), A, 100);
    s.sent(job('job-one-1', 2), { owner: 'B', name: 'B' }, 30);
    assert.deepEqual(s.order(job('job-one-1', 1), 100, ['B', 'A'], by), ['A', 'B'], 'the whole of it again');
    assert.deepEqual(s.order(job('job-one-1', 1), 20, ['B', 'A'], by), ['B', 'A'], 'a little of it, and B would still have less');
    assert.deepEqual(s.order(job('job-one-1', 3), 100, ['A', 'B'], by), ['B', 'A']);
    s.sent(job('job-one-1', 1), A, 100);
    assert.deepEqual(s.went('job-one-1'), { pieces: 2, owners: [{ names: ['A'], pieces: 1, share: 0.769 }, { names: ['B'], pieces: 1, share: 0.231 }] });
    s.sent(job('job-one-1', 2), A, 30);
    assert.deepEqual(s.went('job-one-1')!.owners.map((o) => o.share), [1, 0.231], 'a piece two of them were sent is one piece of the job, and the one who has both has all of it');
  });
  it('gives nobody more than half of the pieces, and one of them again to whoever has it', () => {
    assert.deepEqual([1, 2, 3, 4, 9, 10].map(mostOf), [1, 1, 2, 2, 5, 5]);
    const s = new Scattered(), four = (which?: number) => job('job-one-1', which, 4);
    assert.equal(s.takes(four(1), 'A'), true);
    s.sent(four(1), A, 10);
    s.sent(four(2), A, 10);
    assert.deepEqual([s.takes(four(3), 'A'), s.takes(four(2), 'A'), s.takes(four(), 'A'), s.takes(four(3), 'B')], [false, true, false, true]);
  });
  it('forgets a job an hour after its last piece', () => {
    let now = 0;
    const s = new Scattered(() => now);
    s.sent(job('job-one-1'), A, 1);
    now = 3_500_000;
    s.sent(job('job-one-1'), A, 1);
    now += 3_500_000;
    s.sent(job('job-two-2'), A, 1);
    assert.equal(s.went('job-one-1')!.pieces, 2);
    now += 200_000;
    s.sent(job('job-two-2'), A, 1);
    assert.equal(s.went('job-one-1'), null);
    for (let i = 0; i < 600; i++) s.sent(job(`many-jobs-${i}`), A, 1);
    assert.equal(s.went('many-jobs-0'), null, 'and the oldest when there are too many');
    assert.equal(s.went('many-jobs-599')!.pieces, 1);
  });
  it('takes two nodes of one wallet, or at one address on the internet, for one owner', () => {
    const of = (...n: [string, string, string][]) => ownersOf(n.map(([address, wallet, endpoint]) => ({ address, wallet, endpoint })));
    const two = of(['n1', 'w1', 'https://a.example'], ['n2', 'w1', 'https://b.example'], ['n3', 'w2', 'https://c.example:8443'], ['n4', 'w3', 'http://c.example:9000'], ['n5', 'w4', 'https://d.example']);
    assert.equal(two.get('n1'), two.get('n2'));
    assert.equal(two.get('n3'), two.get('n4'));
    assert.equal(new Set(two.values()).size, 3);
    const chain = of(['n1', 'w1', 'https://a.example'], ['n2', 'w2', 'https://a.example'], ['n3', 'w2', 'https://b.example'], ['n4', 'w3', 'https://b.example']);
    assert.equal(new Set(chain.values()).size, 1, 'a wallet at two addresses ties the two together');
    assert.equal(new Set(of(['n1', 'w1', 'http://127.0.0.1:1'], ['n2', 'w2', 'http://127.0.0.1:2']).values()).size, 2, 'this computer itself is no address on the internet');
  });
  it('asks nobody who takes more than three times the lowest price', () => {
    const at = (expected: bigint, id = 'm') => ({ expected, offer: { id } });
    assert.deepEqual(within([at(10n), at(30n), at(31n)]), [at(10n), at(30n)]);
    assert.deepEqual(within([]), []);
    assert.equal(within([at(0n), at(0n)]).length, 2);
    assert.deepEqual(within([at(10n), at(500n, 'big'), at(1501n, 'big')]), [at(10n), at(500n, 'big')], 'a large model costs more than a small one, and whoever named both knows');
  });
  it('is named in a header with how many pieces it has', () => {
    const name = jobName();
    assert.match(name, /^[A-Za-z0-9_-]{16}$/);
    assert.notEqual(name, jobName());
    assert.deepEqual(readScatter(scatterHeader(name, 12, 3)[SCATTER_HEADER]), { name, pieces: 12, which: 3 });
    assert.deepEqual(readScatter('my-contract-1/12'), { name: 'my-contract-1', pieces: 12 });
    assert.equal(readScatter(undefined), null);
    for (const bad of ['', 'short/2', 'my-contract-1', 'my-contract-1/0', 'my contract 1/3', 'my-contract-1/3/4', 'my-contract-1/3/0', 'my-contract-1/3/1/1', 'my-contract-1/1234567']) assert.equal(readScatter(bad), 'unreadable', bad);
  });
  it('says at the end who was sent the most', () => {
    assert.equal(scatteredLine({ pieces: 12, owners: [{ names: ['Porch Node'], pieces: 4, share: 0.341 }, { names: ['Attic'], pieces: 4, share: 0.33 }, { names: ['Barn'], pieces: 4, share: 0.329 }] }), 'to the computers of 3 owners. The most any one of them was sent is 34% of it: 4 of 12 pieces, to Porch Node');
    assert.equal(scatteredLine({ pieces: 2, owners: [{ names: ['Porch Node', 'Attic'], pieces: 2, share: 1 }] }), 'all of it went to Porch Node and Attic');
    assert.equal(oneOwnerLine(['porch-8b'], ['Porch Node'], 0, ['a', 'b', 'c', 'd', 'e']), 'only Porch Node serves porch-8b, who would get every piece of it, so nothing was sent. Other owners serve a, b, c or d: name one of them beside it, as in porch-8b,a, or leave the scattering out');
    assert.match(oneOwnerLine(['m', 'n'], ['A', 'B', 'A'], 1, []), /^the 2 nodes that serve m or n belong to one owner at less than 3 times the lowest price, who would get every piece of it, so nothing was sent\. Nobody else serves a model for this right now, or leave/);
  });
});

describe('a command with --scatter', () => {
  it('sends nothing through a router that is too old to know the word, nor what goes in one piece', async () => {
    const old = await serve((_q, r) => r.writeHead(404, { 'content-type': 'application/json' }).end('{"error":{"message":"not found"}}'));
    await assert.rejects(scattering(old, 3, 'lease.txt'), /^Error: this router is older than --scatter and would send every piece to one node, so nothing was sent\. Start it again from this version$/);
    await assert.rejects(scattering('http://127.0.0.1:1', 3, 'lease.txt'), /nothing was sent/);
    await assert.rejects(scattering(old, 1, 'lease.txt'), /^Error: lease\.txt goes in one piece, and whoever answers reads all of it, so nothing was sent\. Leave --scatter out to send it like that$/);
  });
  it('cuts a short paper smaller than it would have been, and never a paragraph', () => {
    const text = Array.from({ length: 9 }, (_, i) => `${i + 1}. The tenant shall feed owl number ${i + 1} before midnight, and again after it.`).join('\n\n');
    assert.equal(paperOf('a', text).parts.length, 1);
    const cut = paperOf('a', text, [], 4);
    assert.ok(cut.parts.length >= 4, String(cut.parts.length));
    assert.deepEqual(cut.parts.flat(), cut.paragraphs.map((_, i) => i));
    assert.equal(paperOf('a', 'One paragraph, and no more than that.', [], 4).parts.length, 1);
    const long = Array.from({ length: 60 }, (_, i) => `${i + 1}. ${'The tenant shall feed the owls of the observatory. '.repeat(4)}`).join('\n\n');
    assert.deepEqual(paperOf('a', long, [], 4).parts, paperOf('a', long).parts, 'a long one is in parts enough');
  });
  it('puts one name on every request of a batch, and says how it went', async () => {
    const seen: IncomingHttpHeaders[] = [], asked: string[] = [];
    const router = await serve((q, r) => {
      if (q.method === 'GET') {
        asked.push(q.url!);
        return void (seen.length ? r.writeHead(200).end(JSON.stringify({ pieces: 3, owners: [{ names: ['Porch Node'], pieces: 2, share: 0.66 }, { names: ['Attic'], pieces: 1, share: 0.34 }] })) : r.writeHead(404).end('{"error":{"type":"no_such_job"}}'));
      }
      seen.push(q.headers);
      q.resume().on('end', () => r.writeHead(200, { 'content-type': 'application/json', 'x-orrery-cost': '0.000100' }).end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'yes' } }] })));
    });
    const file = join(at, 'r.jsonl'), rows: [string, string][] = [];
    writeFileSync(file, ['a', 'b', 'c'].map((id) => JSON.stringify({ custom_id: id, method: 'POST', url: '/v1/chat/completions', body: { model: 'm', messages: [{ role: 'user', content: id }] } })).join('\n'));
    await runBatch({ file, out: join(at, 'r.out.jsonl'), router, atOnce: 1, scatter: true }, { row: (l, t) => void rows.push([l, t]), line() {} });
    const on = seen.map((h) => readScatter(h[SCATTER_HEADER]) as Job);
    assert.deepEqual(on, [1, 2, 3].map((which) => ({ name: on[0]!.name, pieces: 3, which })));
    assert.deepEqual(asked, Array(2).fill(`/orrery/scattered?job=${on[0]!.name}`));
    assert.deepEqual(rows.find(([l]) => l === 'scattered'), ['scattered', 'to the computers of 2 owners. The most any one of them was sent is 66% of it: 2 of 3 pieces, to Porch Node']);
  });
});

describe('the router, asked for a piece of such a job', () => {
  const offer = { id: 'm', context: 8_000, maxOutput: 100, price: { input: 100_000n, output: 200_000n } };
  const node = (name: string, wallet = Keypair.generate().publicKey, times = 1n, id = 'm', settled = 0n) => ({
    address: Keypair.generate().publicKey.toBase58(), problem: null, checkedAt: Date.now(), tee: null, manifest: { name, models: [{ ...offer, id }] },
    offer: { ...offer, id, price: { input: 100_000n * times, output: 200_000n * times } },
    account: { authority: wallet, endpoint: `https://${name.toLowerCase()}.example`, bonded: 0n, settled, redeems: settled ? 10n : 0n, registeredAt: 0n, teeMeasurement: new Uint8Array(32), teeKey: new Uint8Array(32) },
  });
  /** A router with these nodes, whose sending is replaced by writing down who was asked. */
  const routerWith = async (nodes: ReturnType<typeof node>[], fails: (name: string) => boolean = () => false, more: object = {}) => {
    const went: string[] = [], ids: string[] = [], entries = new Map(nodes.map((n) => [n.address, n]));
    const r = new Router({ port: 0, route: 'price', minReputation: 0, keep: 'none', registry: { entries, refreshedAt: Date.now(), noteRequest: () => undefined, offers: (m: string) => nodes.filter((n) => n.offer.id === m).map((entry) => ({ entry, offer: entry.offer })), offering: () => nodes }, channels: { overBudget: () => false, list: () => [], owner: () => null, channelTo: () => null, has: () => false }, conn: {}, refreshSecs: 60, log: () => {}, ...more } as unknown as ConstructorParameters<typeof Router>[0]) as unknown as Record<string, unknown>;
    r.inLane = async (_a: string, run: (door: string) => Promise<void>) => run('');
    r.forward = async (c: { entry: { manifest: { name: string } }; offer: { id: string } }, _b: unknown, _s: boolean, res: { writeHead(n: number): { end(s: string): void } }) => {
      went.push(c.entry.manifest.name);
      ids.push(c.offer.id);
      if (fails(c.entry.manifest.name)) throw new Error('the line broke');
      res.writeHead(200).end('{}');
    };
    const url = await serve((q, s) => void (r.handle as (q: unknown, s: unknown) => Promise<void>).call(r, q, s));
    const ask = (job: string | null, more: Record<string, string> = {}, model = 'm') => fetch(`${url}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', ...(job ? { [SCATTER_HEADER]: job } : {}), ...more }, body: JSON.stringify({ model, max_tokens: 10, messages: [{ role: 'user', content: 'The tenant shall feed the owls.' }] }) });
    return { went, ids, ask, url };
  };
  it('gives every owner the same share, where it would have asked one node for all of it', async () => {
    const one = await routerWith([node('Attic'), node('Barn'), node('Cellar')]);
    for (let i = 0; i < 6; i++) { const a = await one.ask(null); assert.equal(a.status, 200, await a.text()); }
    assert.equal(new Set(one.went).size, 1, one.went.join());
    one.went.length = 0;
    const all = await Promise.all(Array.from({ length: 9 }, (_, i) => one.ask(`my-contract-1/9/${i + 1}`)));
    assert.deepEqual(all.map((r) => r.status), Array(9).fill(200));
    for (const n of ['Attic', 'Barn', 'Cellar']) assert.equal(one.went.filter((w) => w === n).length, 3, n);
    const said = await (await fetch(`${one.url}/orrery/scattered?job=my-contract-1`)).json() as { owners: { share: number }[]; pieces: number };
    assert.deepEqual([said.pieces, said.owners.map((o) => o.share)], [9, [0.333, 0.333, 0.333]]);
    const none = await fetch(`${one.url}/orrery/scattered?job=another-job`);
    assert.deepEqual([none.status, ((await none.json()) as { error: { type: string } }).error.type], [404, 'no_such_job']);
  });
  it('sends nothing when one owner would get all of it', async () => {
    const mine = Keypair.generate().publicKey, same = await routerWith([node('Attic', mine), node('Barn', mine)]), far = await routerWith([node('Attic'), node('Gold', undefined, 9n)]);
    for (const [r, why] of [[same, /^the 2 nodes that serve m belong to one owner, who would get every piece/], [far, /^only Attic serves m at less than 3 times the lowest price, who would get every piece/]] as const) {
      const a = await r.ask('my-contract-1/2'), said = (await a.json()) as { error: { message: string; code?: string; type?: string } };
      assert.equal(a.status, 409);
      assert.match(said.error.message, why);
      assert.deepEqual(r.went, []);
    }
    assert.equal((await same.ask('my-contract-1/1')).status, 200, 'what is one piece anyway goes');
  });
  it('takes several models for one job, because a model may have one owner', async () => {
    const r = await routerWith([node('Attic'), node('Barn', undefined, 50n, 'n'), node('Cellar', undefined, 1n, 'o')]);
    const alone = (await (await r.ask('my-contract-1/4/1')).json()) as { error: { message: string } };
    assert.match(alone.error.message, /^only Attic serves m, who would get every piece of it, so nothing was sent\. Other owners serve n or o: name one of them beside it, as in m,n, or leave the scattering out$/);
    for (let i = 1; i <= 4; i++) assert.equal((await r.ask(`my-contract-1/4/${i}`, {}, i % 2 ? 'm,n' : 'm|n')).status, 200);
    assert.deepEqual([r.went.filter((w) => w === 'Attic').length, r.went.filter((w) => w === 'Barn').length, r.went.includes('Cellar')], [2, 2, false]);
    assert.deepEqual(r.went.map((w, i) => `${w} ${r.ids[i]}`).sort(), ['Attic m', 'Attic m', 'Barn n', 'Barn n'], 'each is asked for the model it has');
    const mixed = await r.ask('my-contract-2/4/1', {}, 'm,n:private');
    assert.deepEqual([mixed.status, /put the same word behind each of them, or behind none/.test(await mixed.text())], [400, true]);
    assert.equal((await r.ask('my-contract-2/4/1', {}, 'm:private,n:private')).status >= 400, true, 'neither runs in an enclave here');
    assert.equal(r.went.length, 4);
    r.went.length = 0;
    for (let i = 0; i < 2; i++) assert.equal((await r.ask(null, {}, 'm|n')).status, 200);
    assert.deepEqual(r.went, ['Attic', 'Attic'], 'without the header the second model is for when the first has nobody');
  });
  it('gives a new node its share beside one that has answered for weeks', async () => {
    const r = await routerWith([node('Attic', undefined, 1n, 'm', 900_000_000n), node('Barn')], undefined, { route: 'auto', minReputation: 0.2 });
    for (let i = 1; i <= 4; i++) assert.equal((await r.ask(`my-contract-1/4/${i}`)).status, 200);
    assert.deepEqual([r.went.filter((w) => w === 'Attic').length, r.went.filter((w) => w === 'Barn').length], [2, 2]);
  });
  it('counts a node that was sent a piece and never answered, and refuses a header it cannot read', async () => {
    const r = await routerWith([node('Attic'), node('Barn'), node('Cellar')], (n) => n === 'Attic');
    for (let i = 0; i < 4; i++) await r.ask('my-contract-1/4');
    const said = await (await fetch(`${r.url}/orrery/scattered?job=my-contract-1`)).json() as { owners: { names: string[]; pieces: number }[] };
    assert.ok(said.owners.some((o) => o.names[0] === 'Attic' && o.pieces >= 1));
    // Attic is away. Of ten pieces the other two take five each at most; of four that only one of them would take, half stays here.
    const two = await routerWith([node('Attic'), node('Barn')], (n) => n === 'Attic'), got: number[] = [];
    for (let i = 1; i <= 4; i++) got.push((await two.ask(`my-contract-2/4/${i}`, { 'x-orrery-patience': '0' })).status);
    assert.deepEqual(got, [200, 200, 502, 502], 'Barn has half of it, and nobody else answers');
    assert.equal(two.went.filter((w) => w === 'Barn').length, 2);
    assert.match(((await (await two.ask('my-contract-2/4/4', { 'x-orrery-patience': '0' })).json()) as { error: { message: string } }).error.message, new RegExp(`Barn: ${HAD_HALF}`));
    assert.equal((await two.ask('my-contract-2/4/1')).status, 200, 'a piece Barn has already it may read again');
    // The cheap ones are resting after a failure, and the dear one that is awake is no reason to send it there.
    const dear = await routerWith([node('Attic'), node('Barn'), node('Gold', undefined, 9n)], (n) => n !== 'Gold');
    assert.equal((await dear.ask('my-contract-3/4/1', { 'x-orrery-patience': '0' })).status, 502);
    const waits = await dear.ask('my-contract-3/4/2', { 'x-orrery-patience': '0' });
    assert.deepEqual([waits.status, waits.headers.get('retry-after'), dear.went.includes('Gold')], [503, '3', false]);
    const n = r.went.length;
    for (const [job, more] of [['x/2', {}], ['my-contract-1/4', { 'x-orrery-provider': 'abc' }]] as const) assert.equal((await r.ask(job, more)).status, 400);
    assert.equal(r.went.length, n);
  });
});

it('is written down where the options are', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /--scatter/);
  assert.match(readme, /x-orrery-scatter/i);
});

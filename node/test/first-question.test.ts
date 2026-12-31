import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { addressIn, AGAIN_MS, firstAsk, MISSED_MS, NOT_AN_ADDRESS, REREAD_MS, REREADS_A_DAY, whatItSaw, type Asked, type Listing, type World } from '../../web/src/lib/firstask.ts';
import { forgetGone, newcomersToAsk, OWN_OUT, someoneNew } from '../../web/src/lib/newcomers.ts';
import { busySaid, nodeFullSaid } from '../src/router/server.ts';

// A node that has just been listed is asked its first question when its operator presses for it on /run, instead of
// waiting for the site to read the list of nodes again and then for the demo's next round.
const now = Date.UTC(2026, 11, 23, 9, 0, 0);
const key = (c: string) => c.repeat(43);
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const chat = { id: 'small', price: { input: 100_000, output: 400_000 } };
const listing = (c: string, over: Partial<Listing> = {}, account: Partial<Listing['account']> = {}): Listing => ({
  address: key(c), account: { registeredAt: BigInt(Math.floor(now / 1000) - 60), authority: { toBase58: () => key(c.toLowerCase()) }, active: true, ...account }, manifest: { name: `Node ${c}`, models: [chat] }, ...over,
});
const answered: Asked = { ok: true, answer: 'Because it is there.', ms: 1_240, paid: '0.000041' };

/** A server that knows `known`, on a chain that also holds `chain`. */
function site(known: Listing[], chain: Listing[] = [], over: Partial<World> = {}) {
  const log = { looks: 0, reads: 0, asked: [] as { address: string; model: string }[] };
  let have = known;
  const press = firstAsk({
    listings: () => have,
    onChain: async (a) => { log.looks += 1; return [...known, ...chain].some((l) => l.address === a || l.account.authority.toBase58() === a); },
    reread: async () => { log.reads += 1; await new Promise((r) => setTimeout(r, 5)); have = [...known, ...chain]; },
    ask: async (n) => { log.asked.push(n); return answered; },
    inPool: () => false,
    team: [],
    ...over,
  });
  return { press, log };
}

describe('a just-listed node is asked its first question on the spot', () => {
  it('reads the address out of a wallet, a listing or the link to its page, and nothing else', () => {
    assert.equal(addressIn(` ${key('A')} `), key('A'));
    assert.equal(addressIn(`https://orrerynode.com/address/${key('A')}?x=1#top`), key('A'));
    assert.equal(addressIn(`${key('A')}/`), key('A'));
    for (const bad of ['', 'gpu.example.com', 'https://gpu.example.com', '0OIl'.repeat(10), key('A').slice(0, 20), `${key('A')}${key('A')}`]) assert.equal(addressIn(bad), null, bad);
  });

  it('asks a node this server knows without reading Solana, by its listing or its wallet, and says what came of it', async () => {
    for (const typed of [key('A'), key('a')]) {
      const { press, log } = site([listing('B'), listing('A')]);
      const said = await press(typed, now);
      assert.deepEqual(said, { ok: true, node: key('A'), answer: 'Because it is there.', paid: '0.000041', text: 'Node A answered in 1.2 seconds and was paid $0.000041. The demo goes to new nodes first, through their first week.' });
      assert.deepEqual(log, { looks: 0, reads: 0, asked: [{ address: key('A'), model: 'small' }] });
    }
  });

  it('says the node is in the week\u2019s pool only while an answer counts for it, and promises no first week to an older one', async () => {
    const old = listing('A', {}, { registeredAt: BigInt(Math.floor(now / 1000) - 19 * 86_400) });
    assert.match((await site([old], [], { inPool: (a) => a === key('A') }).press(key('A'), now)).text, /paid \$0\.000041\. It is in this week\u2019s pool as long as it still answers on the last day\.$/);
    assert.equal((await site([old], [], { ask: async () => ({ ...answered, answer: '', paid: null }) as Asked }).press(key('A'), now)).text, 'Node A answered in 1.2 seconds.');
  });

  it('finds a node it does not know with one cheap read, and only then reads the list', async () => {
    const { press, log } = site([listing('B')], [listing('A')]);
    const nobody = await press(key('C'), now);
    assert.equal(nobody.ok, false);
    assert.match(nobody.text, /^Solana has no node under this address yet/);
    assert.deepEqual([log.looks, log.reads], [1, 0]);
    assert.equal((await press(key('A'), now)).ok, true);
    assert.deepEqual([log.looks, log.reads, log.asked.length], [2, 1, 1]);
  });

  it('reads the list at most every two minutes, says when it can again, and lets presses at the same moment share a reading', async () => {
    const chain = [listing('A'), listing('D')];
    const { press, log } = site([], chain);
    const both = await Promise.all([press(key('A'), now), press(key('D'), now)]);
    assert.deepEqual([both.map((s) => s.ok), log.reads], [[true, true], 1]);
    const late = site([], [listing('A')], {});
    await late.press(key('A'), now);
    const blind = site([], [listing('A')], { reread: async () => undefined });
    assert.match((await blind.press(key('A'), now)).text, /does not have it yet\. Press again in two minutes\.$/);
    assert.match((await blind.press(key('A'), now + 30_000)).text, /reads the list of nodes again in 90 seconds: press then\.$/);
    assert.equal(blind.log.looks, 1, 'a node found on Solana once is not looked up again');
  });

  it('stops reading the list after its share for the day, and starts again the next', async () => {
    let reads = 0;
    const { press } = site([], [listing('A')], { reread: async () => { reads += 1; } });
    for (let i = 0; i < REREADS_A_DAY; i++) await press(key('A'), now + i * REREAD_MS);
    const spent = await press(key('A'), now + REREADS_A_DAY * REREAD_MS);
    assert.equal(reads, REREADS_A_DAY);
    assert.match(spent.text, /asks your node on its next round, within two hours\.$/);
    await press(key('A'), now + 86_400_000);
    assert.equal(reads, REREADS_A_DAY + 1);
  });

  it('asks one node once in ten minutes, and does not count a day the demo had nothing left to pay with', async () => {
    const { press, log } = site([listing('A')]);
    await press(key('A'), now);
    assert.match((await press(key('a'), now + 5_000)).text, /asked from here a moment ago\. It can be asked again in 10 minutes\.$/);
    assert.match((await press(key('A'), now + 4 * 60_000)).text, /asked from here 4 minutes ago\. It can be asked again in 6 minutes\.$/);
    assert.equal(log.asked.length, 1);
    assert.equal((await press(key('A'), now + AGAIN_MS)).ok, true);
    let n = 0;
    const broke = site([listing('A')], [], { ask: async () => (n++ ? answered : { ok: false, why: 'budget' }) });
    assert.match((await broke.press(key('A'), now)).text, /spent what it may today/);
    assert.equal((await broke.press(key('A'), now + 1_000)).ok, true);
  });

  it('says what stands in the way, and asks nothing', async () => {
    const cases: [Listing, RegExp, Partial<World>?][] = [
      [listing('A', { unansweredAt: now }), /not answering the network\u2019s health checks/],
      [listing('A', { unansweredAt: now, upstream: 'down' }), /its model server does not/],
      [listing('A', {}, { active: false }), /switched off/],
      [listing('A', { manifest: null }), /its price list did not load from here/],
      [listing('A', { manifest: { name: 'A', models: [{ ...chat, price: { input: 0, output: 9_000_000 } }] } }), /costs under \$4 per million tokens/],
      [listing('A', { manifest: { name: 'A', models: [{ ...chat, holdersOnly: true }, { ...chat, kind: 'image' }] } }), /a chat model that is open to everyone/],
      [listing('A'), /one of our own nodes/, { team: [key('A')] }],
    ];
    for (const [l, says, over] of cases) {
      const { press, log } = site([l], [], over);
      const said = await press(key('A'), now);
      assert.equal(said.ok, false);
      assert.match(said.text, says);
      assert.equal(log.asked.length, 0);
    }
    assert.deepEqual(await site([]).press('gpu.example.com', now), { ok: false, text: NOT_AN_ADDRESS });
  });

  it('reads the list again for a node whose price list had not loaded, and asks it once it has', async () => {
    let up = false;
    const l = listing('A', { manifest: null });
    const { press, log } = site([], [], { listings: () => [up ? listing('A') : l], reread: async () => { up = true; } });
    assert.equal((await press(key('A'), now)).ok, true);
    assert.equal(log.asked.length, 1);
  });

  it('tells a node that was silent for a minute from one that refused', async () => {
    const told = async (why: 'silent' | 'refused') => (await site([listing('A')], [], { ask: async () => ({ ok: false, why }) }).press(key('A'), now)).text;
    assert.match(await told('silent'), /^The demo asked small on your node and heard nothing for a minute\./);
    assert.match(await told('refused'), /^The demo asked small on your node and got no answer\./);
  });

  it('lets a node that missed its question be asked again a minute later, and says what the router saw', async () => {
    let n = 0;
    const { press, log } = site([listing('A')], [], { ask: async () => (n++ ? answered : { ok: false, why: 'refused', said: 'HTTP 503: model is loading' }) });
    const missed = await press(key('A'), now);
    assert.equal(missed.text, 'The demo asked small on your node and got no answer. What our router saw: HTTP 503: model is loading. The node\u2019s log has more. Nothing was charged, and you can press again in a minute.');
    assert.match((await press(key('A'), now + 20_000)).text, /asked from here a moment ago\. It can be asked again in 40 seconds\.$/);
    assert.equal(log.asked.length, 0, 'the stand-in counts its own');
    assert.equal(n, 1);
    assert.equal((await press(key('A'), now + MISSED_MS)).ok, true);
    assert.match((await press(key('A'), now + 2 * MISSED_MS)).text, /can be asked again in 9 minutes\.$/, 'after an answer it waits the ten minutes');
  });

  it('says that it goes on asking for a model that may still be starting, and nothing of pressing again', async () => {
    const said = 'your node took the question, but its model server turned it away, as one does while a model is still loading';
    const { press } = site([listing('A')], [], { ask: async () => ({ ok: false, why: 'refused', said, byModel: true, again: true }) });
    assert.equal((await press(key('A'), now)).text, `The demo asked small on your node and got no answer. What our router saw: ${said}. The node\u2019s log has more. Nothing was charged. A model that is still starting has two more minutes: the demo goes on asking for it, and pays for the answer when it comes.`);
    assert.match(src('lib/demo.ts'), /if \(r\.ok \|\| !isComing\(r\)\) return d\.notNow\.heard\(n, r\), r;\n      void askOwn\(d, n, r\);\n      return \{ \.\.\.r, again: true \};/, 'whoever pressed does not wait for it');
  });

  it('keeps the reason a node gave and drops its name, its address and what a router says to itself', () => {
    const saw = (message: string, code = 'all_failed') => whatItSaw({ code, message });
    assert.equal(saw('all providers failed: Porch: Mac: HTTP 500: model runner has stopped'), 'Mac: HTTP 500: model runner has stopped');
    assert.equal(saw('all providers failed: Porch Node: connect ECONNREFUSED 203.0.113.9:443'), 'connect ECONNREFUSED');
    assert.equal(saw('all providers failed: Porch Node: fetch https://gpu.example.com/v1/chat failed'), 'fetch failed');
    assert.equal(saw('all providers failed: Porch Node: one; Other: two; and the payer'), 'one');
    assert.equal(saw('all providers failed: Porch Node: provider answered 502 (upstream_error)'), 'your node took the question, but its model server turned it away, as one does while a model is still loading');
    assert.equal(saw(`all providers failed: Porch Node: ${nodeFullSaid(0, null, busySaid('server'))}`), 'your node took the question, but its model server turned it away: it had no room for one more, as while a model is still loading');
    assert.equal(saw(`all providers failed: Porch Node: ${nodeFullSaid(0, null, busySaid('loading'))}`), 'your node took the question, but its model was still being read into memory');
    assert.equal(saw('all providers failed: Porch Node: provider answered 500 (internal)'), 'your node took the question and then failed, as one does when its model server is off');
    assert.equal(saw('all providers failed: Porch Node: provider answered 502'), 'provider answered 502');
    assert.equal(saw(`all providers failed: Porch Node: ${'long '.repeat(80)}`)!.length <= 160, true);
    assert.equal(saw('no provider within the price', 'no_provider'), null);
    assert.equal(whatItSaw(undefined), null);
  });
});

describe('the demo\u2019s own question', () => {
  it('goes to that node alone, held to the cost of a visitor\u2019s, and comes back with its words and what it was paid', async () => {
    const { ownQuestion } = (await import(`../../web/src/lib/${'demo'}.ts`)) as { ownQuestion: (d: unknown, n: { address: string; model: string }, port: number, q?: unknown) => Promise<Asked> };
    const got: { headers: IncomingHttpHeaders; body: { model: string; max_tokens: number } }[] = [];
    const trips: { provider: string; at: number; cost: string; billed?: string }[] = [{ provider: key('A'), at: 1, cost: '0.5' }];
    let answer: [number, unknown] = [200, { choices: [{ message: { content: ' Because it is there. ' } }] }];
    const router = createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c)).on('end', () => {
        got.push({ headers: req.headers, body: JSON.parse(b) });
        if (answer[0] === 200) trips.push({ provider: key('A'), at: Date.now(), cost: '0.000041' }, { provider: key('B'), at: Date.now(), cost: '0.9' });
        res.writeHead(answer[0], { 'content-type': 'application/json' }).end(JSON.stringify(answer[1]));
      });
    });
    await new Promise<void>((r) => router.listen(0, '127.0.0.1', r));
    const port = (router.address() as { port: number }).port;
    const said: string[] = [], log = console.log;
    console.log = (l: string) => said.push(l);
    try {
      const seen = new Map([[key('A'), { cooldownUntil: 0 }]]);
      const q = () => ownQuestion({ router: { trips, stats: { all: () => seen } } }, { address: key('A'), model: 'small' }, port);
      const first = await q();
      assert.ok(first.ok);
      assert.deepEqual([first.answer, first.paid], ['Because it is there.', '0.000041']);
      assert.deepEqual([got[0].headers['x-orrery-provider'], got[0].headers['x-orrery-max-cost'], got[0].headers['x-orrery-patience'], got[0].body.model, got[0].body.max_tokens], [key('A'), '0.001', '0', 'small', OWN_OUT]);
      answer = [429, { error: { code: 'budget', message: 'daily spending cap reached' } }];
      assert.deepEqual(await q(), { ok: false, why: 'budget' });
      answer = [502, { error: { message: 'no' } }];
      assert.deepEqual(await q(), { ok: false, why: 'refused' });
      assert.equal(said.length, 2);
      answer = [502, { error: { code: 'all_failed', message: 'all providers failed: Node A: HTTP 500: out of memory' } }];
      assert.deepEqual(await q(), { ok: false, why: 'refused', said: 'HTTP 500: out of memory' });
      assert.match(said[2], /did not answer \(502: HTTP 500: out of memory\)$/);
      // Its model server turning one model away is told apart, and the node is not rested for it: it may have others.
      const resting = Date.now() + 9_000;
      seen.get(key('A'))!.cooldownUntil = resting;
      answer = [502, { error: { code: 'all_failed', message: 'all providers failed: Node A: provider answered 502 (upstream_error)' } }];
      assert.deepEqual({ ...(await q()), said: '' }, { ok: false, why: 'refused', said: '', byModel: true });
      assert.equal(seen.get(key('A'))!.cooldownUntil, resting);
      answer = [502, { error: { code: 'all_failed', message: 'all providers failed: Node A: provider answered 400 (context_length_exceeded)' } }];
      assert.equal(((await q()) as { byModel?: boolean }).byModel, true, 'so is a prompt longer than it serves');
      assert.equal(seen.get(key('A'))!.cooldownUntil, resting);
      answer = [400, { error: { code: 'context_length_exceeded', message: 'This model\u2019s maximum context length is 2048 tokens.' } }];
      assert.equal(((await q()) as { byModel?: boolean }).byModel, true, 'and one our own router held back, as the node lists less than that');
      // While it is being woken the log says so, and once it answers it is in line again, whatever rest it had earned before.
      answer = [502, { error: { code: 'all_failed', message: 'all providers failed: Node A: timeout after 26480ms' } }];
      const wake = () => ownQuestion({ router: { trips, stats: { all: () => seen } } }, { address: key('A'), model: 'small' }, port, { say: 'Hi', words: 1, wake: true });
      assert.deepEqual(await wake(), { ok: false, why: 'refused', said: 'timeout after 26480ms' });
      assert.match(said.at(-1)!, /is not ready yet \(502: timeout after 26480ms\)$/);
      assert.equal(seen.get(key('A'))!.cooldownUntil, resting);
      answer = [200, { choices: [{ message: { content: 'Hello' } }] }];
      assert.equal((await wake()).ok, true);
      assert.equal(seen.get(key('A'))!.cooldownUntil, 0);
      // A long one of its own may cost what a file on the page may.
      await ownQuestion({ router: { trips, stats: { all: () => seen } } }, { address: key('A'), model: 'small' }, port, { say: 'long', words: 1_000, long: true });
      assert.deepEqual([got.at(-1)!.headers['x-orrery-max-cost'], got.at(-1)!.headers['x-orrery-provider'], got.at(-1)!.body.max_tokens], ['0.01', key('A'), 1_000]);
      answer = [502, { error: { code: 'all_failed', message: 'all providers failed: Node A: provider answered 503 (busy): its model server had no room for one more' } }];
      assert.equal('byModel' in (await q()), false, 'a busy one is no reason to leave a model out');
    } finally {
      console.log = log;
      await new Promise((r) => router.close(r));
    }
  });

  it('goes round while one node is still starting its model: the others are asked and paid meanwhile, and that one as soon as it is there', async () => {
    const { greet, askOwn } = (await import(`../../web/src/lib/${'demo'}.ts`)) as { greet: (d: unknown, met: Set<string>, port: number) => Promise<number>; askOwn: (d: unknown, n: { address: string; model: string }, first: undefined, port: number) => Promise<Asked> };
    const { Coming } = await import('../../web/src/lib/wake.ts'), { NotNow } = await import('../../web/src/lib/notnow.ts');
    const order: string[] = [], trips: { provider: string; at: number; cost: string }[] = [], letters = new Map(['A', 'B', 'C'].map((l) => [key(l), l]));
    const loading = 'all providers failed: X: provider answered 502 (upstream_error)';
    let starts = 3;
    const router = createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c)).on('end', () => {
        const at = String(req.headers['x-orrery-provider']), { model } = JSON.parse(b) as { model: string }, l = letters.get(at);
        order.push(`${l} ${model}`);
        const no = (l === 'A' && starts-- > 0) || (l === 'C' && model === 'small');
        if (!no) trips.push({ provider: at, at: Date.now(), cost: '0.00001' });
        res.writeHead(no ? 502 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(no ? { error: { code: 'all_failed', message: l === 'C' ? loading.replace('502 (upstream_error)', '400 (context_length_exceeded)') : loading } } : { choices: [{ message: { content: 'Yes.' } }] }));
      });
    });
    await new Promise<void>((r) => router.listen(0, '127.0.0.1', r));
    const port = (router.address() as { port: number }).port, said: string[] = [], log = console.log, price = { input: 1, output: 1 };
    console.log = (l: string) => said.push(l);
    try {
      let clock = 0, go: (() => void)[] = [];
      const coming = new Coming({ now: () => clock, pause: (ms) => new Promise<void>((r) => { clock += ms; go.push(r); }) });
      const nodes = [...letters].map(([address, l]) => ({ address, account: { registeredAt: BigInt(Math.floor(Date.now() / 1000) - 3_600) }, manifest: { name: l, models: [{ id: 'small', price }, ...(l === 'C' ? [{ id: 'other', price: { input: 1, output: 2 } }] : [])] } }));
      const d = { router: { trips, stats: { all: () => new Map() } }, registry: { usable: () => nodes }, coming, notNow: null as unknown };
      const desk = new NotNow((n) => askOwn(d, n, undefined, port));
      d.notNow = desk;
      const met = new Set<string>(), round = greet(d, met, port);
      while (order.length < 4) await new Promise((r) => setTimeout(r, 5));
      assert.deepEqual([order, met.size], [['A small', 'B small', 'C small', 'C other'], 3]);
      assert.deepEqual([coming.of(key('A')), desk.off(key('A'), 'small'), desk.off(key('C'), 'small')], [true, false, true], 'one is on its way, and one has a model that does not run');
      const twice = askOwn(d, { address: key('A'), model: 'small' }, undefined, port);
      for (let i = 0; i < 400 && coming.of(key('A')); i++) { for (const r of go.splice(0)) r(); await new Promise((r) => setTimeout(r, 5)); }
      assert.equal(await round, 3);
      assert.equal((await twice).ok, true);
      assert.deepEqual(order.slice(4), ['A small', 'A small', 'A small'], 'asked for by two at once, it is one question');
      assert.deepEqual([desk.off(key('A'), 'small'), trips.filter((t) => t.provider === key('A')).length], [false, 1], 'and paid for once');
      assert.equal(said.filter((l) => /did not answer/.test(l)).length, 2, 'what was seen is written down once for each model');
      assert.match(said.at(-1)!, /round: 3 of 3 nodes answered$/);
    } finally {
      console.log = log;
      await new Promise((r) => router.close(r));
    }
  });

  it('reaches a node the hourly reading has just found within the minute, once, and not again before the next round', () => {
    const due = (trips: { provider: string; at: number }[]) => newcomersToAsk([listing('A'), listing('B')], trips, now, now - 60_000);
    assert.equal(someoneNew(due([]), new Set()), true);
    assert.equal(someoneNew(due([]), new Set([key('A')])), true);
    assert.equal(someoneNew(due([]), new Set([key('A'), key('B')])), false);
    assert.equal(someoneNew(due([{ provider: key('A'), at: now }, { provider: key('B'), at: now }]), new Set()), false);
    const met = new Set([key('A'), key('B'), key('C')]), here = (k: string, more = {}) => ({ address: key(k), account: { registeredAt: 1n }, ...more });
    forgetGone(met, [here('A'), here('B', { unansweredAt: now })]);
    assert.deepEqual([...met], [key('A')], 'one that is gone, or does not answer, is asked again once it is back');
    assert.match(src('lib/demo.ts'), /forgetGone\(met, d\.registry\.usable\(\)\); if \(someoneNew\(due\(d\), met\)\) void greet\(d, met\); \}, 60_000\)/);
  });
});

describe('/run', () => {
  it('has the box beside the first week, and the site answers it from the demo\u2019s one router', () => {
    const page = src('app/run/page.tsx');
    assert.ok(page.indexOf('<FirstAsk />') > page.indexOf('id="first"'));
    assert.match(src('components/FirstAsk.tsx'), /api="\/api\/first"/);
    assert.match(src('app/api/first/route.ts'), /await d\.first\(typed, Date\.now\(\)\)/);
  });
});

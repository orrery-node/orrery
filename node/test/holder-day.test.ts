import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { holderCheckAnswer, readHolderCheck } from '../src/router/holdercheck.ts';
import { blind } from '../../web/src/lib/blindpass.ts';
import { HolderDay, PASS_APP, TIERS, WALLETS_A_DAY, type Check, type SentPass } from '../../web/src/lib/holderday.ts';
import { PASS_APP_SAYS, PassBook, takePasses, type Kept, type Open } from '../../web/src/lib/holderpass.ts';

// A holder of $OREY asks privately every day and the site pays. The wallet is read by the router's own holder check, and
// what the browser gets for it is a stack of passes that say "a holder" and nothing more.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const SECRET = new Uint8Array(32).fill(9), NOON = Date.parse('2026-12-25T12:00:00Z'), SUPPLY = 1_000_000_000n;
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');

/** The router's own check over wallets that hold what they are given here, and how often a wallet was read. */
function chain(holds: Map<string, bigint>, now: () => number) {
  const reads: string[] = [];
  const check: Check = async (body) => {
    const read = readHolderCheck(body as unknown as Record<string, unknown>, now());
    if ('status' in read) return { status: read.status, body: { error: { message: read.message } } };
    reads.push(body.wallet);
    return { status: 200, body: holderCheckAnswer(read.check, { mint: 'OREY', balance: holds.get(body.wallet) ?? 0n, supply: SUPPLY }) };
  };
  return { check, reads };
}

function setup(cap = 1_000_000n) {
  const clock = { ms: NOON }, now = () => clock.ms, holds = new Map<string, bigint>(), day = new HolderDay(SECRET, cap, now), { check, reads } = chain(holds, now);
  const wire: string[] = [];
  const post = async (body: unknown) => {
    wire.push(JSON.stringify(body));
    const told = await day.give((body as { proof?: unknown }).proof, (body as { list?: unknown }).list, check);
    wire.push(JSON.stringify(told));
    return told;
  };
  const holder = (tokens: bigint) => {
    const w = Keypair.generate();
    holds.set(w.publicKey.toBase58(), tokens);
    return w;
  };
  const take = (w: Keypair, named = day.state() as Open) => takePasses(w.publicKey.toBase58(), async (m) => signerOf(w)(m), named, post, clock.ms);
  return { clock, day, check, reads, wire, post, holder, take };
}
const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('a holder\u2019s questions for the day', () => {
  it('are as many as the wallet holds for, and none below the first step', async () => {
    const s = setup();
    for (const [tokens, asks] of [[20_000_000n, 100], [10_000_000n, 100], [9_999_999n, 50], [1_000_000n, 50], [100_000n, 20]] as const) {
      const got = await s.take(s.holder(tokens));
      assert.ok('passes' in got);
      assert.deepEqual([got.asks, got.passes.length, got.day], [asks, asks, '2026-12-25']);
    }
    assert.deepEqual(await s.take(s.holder(99_999n)), { asks: 0, share: '0.0099%' });
    assert.deepEqual(TIERS.map((t) => t.bp), [100, 10, 1], 'the largest step is tried first');
  });

  it('each pass one question, once, and only that day', async () => {
    const s = setup(), got = await s.take(s.holder(100_000n)) as Kept, [one, two] = got.passes;
    assert.equal(s.day.take(one), 'taken');
    assert.equal(s.day.take(one), 'used');
    s.day.back(one);
    assert.equal(s.day.take(one), 'taken', 'a question nobody answered gives its pass back');
    for (const bad of [null, 'x', {}, { i: two.i, o: one.o }, { i: one.i }, { ...two, o: `${two.o.slice(0, -4)}AAA=` }, { i: b64(new Uint8Array(32)), o: b64(new Uint8Array(64)) }]) assert.equal(s.day.take(bad), 'not today\u2019s');
    s.clock.ms += 86_400_000;
    assert.equal(s.day.take(two), 'not today\u2019s');
    const again = new HolderDay(SECRET, 1n, () => NOON);
    assert.equal(again.take(two), 'taken', 'a site that starts again in the middle of the day still knows its own passes');
  });

  it('a wallet has them once a day, and an answer that got lost can be asked for again', async () => {
    const s = setup(), w = s.holder(100_000n);
    assert.ok('passes' in await s.take(w));
    await assert.rejects(s.take(w), /has had its questions for today/);
    s.clock.ms += 86_400_000;
    assert.ok('passes' in await s.take(w));
    const proof = JSON.parse(s.wire.at(-2)!) as { proof: unknown; list: string[] };
    assert.deepEqual(await s.day.give(proof.proof, proof.list, s.check), JSON.parse(s.wire.at(-1)!), 'the same list gets the same answer');
    assert.equal((await s.day.give(proof.proof, [b64(blind().element)], s.check)).status, 409, 'another list gets nothing');
  });

  it('nobody signs for more than the wallet has, for another app, or for something else', async () => {
    const s = setup(), w = s.holder(100_000n), wallet = w.publicKey.toBase58(), sign = (says: string) => Buffer.from(signerOf(w)(new TextEncoder().encode(says))).toString('base64url');
    const proof = { wallet, app: PASS_APP, at: NOON, signature: sign(PASS_APP_SAYS(NOON)) }, some = (n: number) => Array.from({ length: n }, () => b64(blind().element));
    assert.equal((await s.day.give(proof, some(21), s.check)).status, 400);
    for (const list of [[], 'x', [1], ['AAAA'], [b64(new Uint8Array(32))], [b64(new Uint8Array(32).fill(255))]]) assert.equal((await s.day.give(proof, list, s.check)).status, 400);
    assert.equal((await s.day.give({ ...proof, app: 'notes-app', signature: sign(`orrery-holder-check|notes-app|${NOON}`) }, undefined, s.check)).status, 400);
    assert.equal((await s.day.give({ ...proof, signature: sign(PASS_APP_SAYS(NOON + 1)) }, undefined, s.check)).status, 401);
    assert.equal((await s.day.give({ ...proof, at: NOON - 180_000, signature: sign(PASS_APP_SAYS(NOON - 180_000)) }, undefined, s.check)).status, 401);
    for (const bad of [null, 'x', {}, { wallet: 4 }]) assert.equal((await s.day.give(bad, undefined, s.check)).status, 400);
    assert.equal((await s.day.give(proof, undefined, async () => ({ status: 503, body: {} }))).status, 503);
    assert.equal((await s.day.give(proof, some(20), s.check)).status, 200, 'and after all of that the wallet still has its twenty');
  });

  it('stops reading new wallets at a number a day', async () => {
    const s = setup();
    const yes: Check = async () => ({ status: 200, body: { holder: false, share: '0%' } });
    for (let i = 0; i < WALLETS_A_DAY; i++) assert.equal((await s.day.give({ wallet: `w${i}`, app: PASS_APP, at: 1, signature: 'x' }, undefined, yes)).status, 200);
    assert.equal((await s.day.give({ wallet: 'one more', app: PASS_APP, at: 1, signature: 'x' }, undefined, yes)).status, 429);
    assert.equal((await s.day.give({ wallet: 'w3', app: PASS_APP, at: 1, signature: 'x' }, undefined, yes)).status, 200);
  });

  it('leaves nothing on a pass that the site saw when it signed for a wallet', async () => {
    const s = setup(), a = await s.take(s.holder(100_000n)) as Kept, b = await s.take(s.holder(100_000n)) as Kept, saw = s.wire.join('\n');
    for (const p of [...a.passes, ...b.passes]) for (const part of [p.i, p.o]) assert.ok(!saw.includes(part) && !saw.includes(part.slice(0, 20)));
    assert.equal(new Set([...a.passes, ...b.passes].map((p) => p.i)).size, 40);
  });

  it('are thrown away when the site signs one visitor\u2019s with a key it did not show everybody', async () => {
    const s = setup(), named = new HolderDay(new Uint8Array(32).fill(1), 1n, () => NOON).state() as Open;
    await assert.rejects(s.take(s.holder(100_000n), named), /not signed with the key this page names/);
  });

  it('have a purse of their own', () => {
    const s = setup(30n), p = s.day.purse();
    assert.deepEqual([p.spent(), p.cap, s.day.state().left], [0n, 30n, true]);
    p.paid(30n);
    assert.deepEqual([p.spent(), s.day.spent(), s.day.state().left], [30n, 30n, false]);
    s.clock.ms += 86_400_000;
    assert.deepEqual([p.spent(), s.day.state().left], [0n, true]);
  });
});

describe('the passes in a browser', () => {
  const answers = (told: number[]) => {
    const sent: Record<string, unknown>[] = [];
    return { sent, get: async (_: string, init: { body: string }) => { sent.push(JSON.parse(init.body) as Record<string, unknown>); return new Response('{}', { status: told.shift() ?? 200 }); } };
  };
  const ask = { method: 'POST', headers: {}, body: JSON.stringify({ sealed: { to: 'node' } }) }, list = { ...ask, body: JSON.stringify({ to: null }) };
  const three = (): Kept => ({ day: '2026-12-25', asks: 20, passes: ['a', 'b', 'c'].map((i): SentPass => ({ i, o: `${i}!` })) });

  it('go beside a sealed question and nothing else, and are spent when an answer came', async () => {
    const book = new PassBook(store(), () => NOON), n = answers([]), through = book.through(n.get);
    book.keep(three());
    await through('/api/try', list);
    assert.deepEqual(n.sent.at(-1), { to: null }, 'asking which nodes are up says nothing of a pass');
    await through('/api/try', ask);
    assert.deepEqual(n.sent.at(-1), { sealed: { to: 'node' }, pass: { i: 'a', o: 'a!' } });
    assert.equal(book.held()?.passes.length, 3, 'nobody has answered yet');
    await through('/api/try', ask);
    assert.deepEqual((n.sent.at(-1)!.pass as SentPass).i, 'a', 'the next node is asked with the same one');
    book.answered();
    book.answered();
    assert.deepEqual(book.held()?.passes.map((p) => p.i), ['b', 'c']);
  });

  it('that the site knows are left out, and with none the question goes as anybody\u2019s does', async () => {
    const book = new PassBook(store(), () => NOON), n = answers([409, 409, 409, 200]);
    book.keep(three());
    const r = await book.through(n.get)('/api/try', ask);
    assert.equal(r.status, 200);
    assert.deepEqual(n.sent.map((b) => (b.pass as SentPass | undefined)?.i ?? null), ['a', 'b', 'c', null]);
    assert.deepEqual(book.held()?.passes, []);
  });

  it('last until midnight UTC, and as long as the page where a browser stores nothing', async () => {
    let ms = NOON;
    const kept = store(), book = new PassBook(kept, () => ms), full = new PassBook({ getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => undefined }, () => ms);
    book.keep(three());
    full.keep(three());
    assert.equal(new PassBook(kept, () => ms).held()?.passes.length, 3);
    assert.equal(full.held()?.passes.length, 3);
    const n = answers([409, 409, 409]);
    await full.through(n.get)('/api/try', ask);
    assert.equal(n.sent.length, 4, 'and it does not go round for ever');
    ms = Date.parse('2026-12-26T00:00:01Z');
    assert.equal(book.held(), null);
    kept.setItem('orrery.holder-pass/1', '{broken');
    assert.equal(book.held(), null);
  });
});

describe('the site', () => {
  it('opens this only where it is told what it may spend, and says so to nobody\u2019s surprise', () => {
    const pool = src('lib/holderpool.ts');
    assert.match(pool, /unitsOf\(process\.env\.HOLDER_DAY_USD\)/);
    assert.match(pool, /cap && walletKey \? new HolderDay\(/);
    assert.match(src('app/api/pass/route.ts'), /holders\(demoWalletKey\(\)\)\?\.state\(\) \?\? \{ open: false \}/);
    assert.match(src('components/HolderAsk.tsx'), /if \(!open\) return null;/);
  });

  it('never writes down a wallet that asked', () => {
    for (const f of ['lib/holderday.ts', 'lib/holderpool.ts', 'app/api/pass/route.ts']) assert.doesNotMatch(src(f), /console\.|writeFile|appendFile/, f);
  });

  it('counts a holder\u2019s question against the holders\u2019 purse and not against the address', () => {
    const route = src('app/api/try/route.ts'), branch = route.slice(route.indexOf('async function sealed('), route.indexOf('const cooling = '));
    assert.match(branch, /cost = pass !== undefined \|\| voice \|\| drawn \? 0 : /, 'a holder\u2019s question costs the address none of its five');
    assert.match(branch, /: !cost \? null : allow\(ip, cost\);/, 'and what costs nothing is not counted');
    assert.match(branch, /together = pass === undefined && /, 'nor does it join a set of the address\u2019s own');
    assert.match(branch, /purse: pass === undefined \? purse : club!\.purse\(\)/);
    assert.match(branch, /all = box \? onPages\.purse\(programs\.purse\(everybody\)\) : drawn \? pictures\.purse\(everybody\) : voice \? spoken\.purse\(everybody, ip\) : page\(req\) \? everybody : programs\.purse\(everybody\),/, 'a page asks from what everybody shares, a program from its part of that, a box on another website from its part of the programs\u2019, and a picture from the part pictures have');
    assert.match(branch, /todaySpent\(\) - \(club\?\.spent\(\) \?\? 0n\)/, 'and what holders were answered for does not use up what everybody shares');
    assert.match(branch, /else club\?\.back\(pass\);/);
    assert.ok(branch.indexOf('past.get(held)') > 0 && branch.indexOf('past.get(held)') < branch.indexOf('club?.take(pass)'));
  });

  it('is told on the first page only while the site has an amount to pay, with the numbers it gives', () => {
    const home = src('app/page.tsx'), from = home.indexOf('unitsOf(process.env.HOLDER_DAY_USD) > 0n && ('), line = home.slice(from, home.indexOf('Ask yours', from));
    assert.ok(from > home.indexOf('<HolderLadder />'));
    assert.match(line, /Hold \{TIERS\[2\]\.bp \/ 100\}% and this site pays for \{TIERS\[2\]\.asks\} private questions of yours a day\. Hold \{TIERS\[0\]\.bp \/ 100\}% and it pays for \{TIERS\[0\]\.asks\}\./);
    assert.match(line, /href="\/try#holders"/);
    assert.deepEqual([TIERS[2], TIERS[0]], [{ bp: 1, asks: 20 }, { bp: 100, asks: 100 }]);
    assert.equal(src('components/HolderAsk.tsx').match(/id="holders" ref=\{come\}/g)?.length, 2);
  });

  it('says what it can still see', () => {
    const says = src('components/HolderAsk.tsx');
    assert.match(says, /What the site does see is your internet address/);
    assert.match(says, /The fewer holders ask on a day, the smaller the crowd you are in\./);
    assert.match(says, /Nothing moves, and nothing is staked\./);
    assert.doesNotMatch(says, /anonymous|untraceable|nobody can|guarantee/i);
  });
});

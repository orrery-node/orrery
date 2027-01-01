import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { askSite, BOXES, byWords, forTerminal, deskAt, readLongest, type Get, type Longest } from '../src/ask.ts';
import { signerOf } from '../src/keys.ts';
import { costOf } from '../src/pricing.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';
import { BOX_CHARS, carry, charsOf, sealable, waitFor, type DeskEvent, type Till } from '../src/desk/carry.ts';
import { PayerProblem } from '../src/router/channels.ts';
import { said as onSite } from '../../web/src/lib/said.ts';
import { PROGRAM_ID } from '../src/brand.ts';
import { ACCOUNT } from '../src/chain/program.ts';
import { cameFrom, createDesk, originFrom, pythonFor, serveDesk, startDesk, usualAnswer, visitorOf, type DeskRules } from '../src/desk/desk.ts';
import { HolderDay } from '../src/desk/holders.ts';
import { holdingAt, passesFor } from '../src/desk/holding.ts';
import { inviteFor, memberBy } from '../src/desk/invites.ts';
import { KeyBook, keyLine, keysAt, KeyShelf, markOf, newKey, signedFor } from '../src/desk/key.ts';
import { Prepaid } from '../src/desk/prepaid.ts';
import { holdersAt, PassBook, takePasses, type Kept } from '../src/desk/pass.js';
import { fetchThrough } from '../src/sealed-fetch.ts';
import { paidRouter } from '../src/router/paidby.ts';
import { Stats } from '../src/router/policy.ts';
import { Charge, fromHeader, PAYMENT_HEADER, paymentOf, PRICE_HEADER, Purse, readPayment, signPayment, termsIn } from '../src/x402.ts';

/** What was sealed, less the word that says which of a wallet's askers this is: a random one, always there. */
const asWritten = (asked: object): object => {
  const { apart, ...rest } = asked as { apart?: unknown };
  assert.match(String(apart), /^[\w-]{12,18}$/);
  return rest;
};

// A website's own desk: visitors' browsers and terminals seal questions to nodes, the desk carries the boxes and pays. The
// nodes here are stand-ins on this computer that open and seal with a node's own code.
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
// Looked for with their spaces: a sealed box is 5,000 letters, and four in a row can spell a cat by chance.
const QUESTION = 'Which of my cats ate the zebra cake?', WORDS = ['The grey ', 'one, by ', 'the crumbs.'];
const PRICE = { input: 600_000, output: 2_000_000 };
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });
const listen = async (s: Server) => { servers.push(s); await new Promise<void>((up) => s.listen(0, '127.0.0.1', up)); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; };

const max = (a: bigint, b: bigint) => (a > b ? a : b);
type Asked = { model: string; max_tokens: number; messages: { role: string; content: string }[]; tools?: unknown[] };
type How = 'answers' | 'bills for more' | 'off' | 'stops early' | 'goes silent' | 'answers in the clear' | 'signs with another key' | 'cannot use tools' | 'only thinks';
async function node(name: string, o: { how?: How; models?: string[]; price?: typeof PRICE; tokensOut?: number; charge?: number; owner?: Keypair; context?: number; reads?: number; broken?: string; older?: boolean; second?: Keypair } = {}) {
  const key = Keypair.generate(), wire = { ...newEnclaveKey(), mlkem: o.older ? undefined : mlkemKey() }, address = Keypair.generate().publicKey.toBase58(), price = o.price ?? PRICE;
  const n = { name, address, kems: 0, reads: o.reads ?? 0, looked: 0, how: o.how ?? 'answers' as How, asked: [] as Asked[], owed: 0n, paid: 0n, open: [] as { requestId: string; model: string; inputTokens: number; outputTokens: number; cost: bigint; owedAfter: bigint }[] };
  const url = await listen(createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const json = (status: number, v: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    const path = new URL(req.url!, 'http://node').pathname;
    if (path === '/v1/wire') return json(200, { key: hex(wire.publicKey), sig: hex(signerOf(n.how === 'signs with another key' ? Keypair.generate() : key)(wireMessage(wire.publicKey))), ...(wire.mlkem ? { mlkem: wire.mlkem.ek.toString('base64'), mlkemSig: hex(signerOf(o.second ?? key)(mlkemMessage(wire.publicKey, wire.mlkem.ek))) } : {}) });
    if (path === '/orrery/channel') return json(200, { voucher: n.paid ? String(n.paid) : null, paid: String(n.paid), owed: String(n.owed) });
    if (path === '/orrery/voucher') { n.paid = max(n.paid, BigInt((JSON.parse(body) as { voucher: string }).voucher)); n.open = n.open.filter((u) => u.owedAfter > n.paid); return json(200, {}); }
    if (path === '/health') { n.looked += 1; return json(n.how === 'off' ? 502 : 200, { ok: true }); }
    const opened = openRequest(wire, JSON.parse(body) as SealedBox);
    if ((JSON.parse(body) as SealedBox).kem) n.kems += 1;
    if (req.headers['x-orrery-voucher']) { n.paid = max(n.paid, BigInt(String(req.headers['x-orrery-voucher']))); n.open = n.open.filter((u) => u.owedAfter > n.paid); }
    if (n.paid < n.owed) return json(402, { error: { code: 'payment_required', unpaid: n.open.map((u) => ({ ...u, cost: String(u.cost), owedAfter: String(u.owedAfter) })) } });
    if (n.how === 'off') return res.destroy();
    const asked = JSON.parse(opened.plaintext.toString('utf8')) as Asked;
    if (n.how === 'cannot use tools' && asked.tools) return json(502, { error: { code: 'tools_not_supported', message: 'this model cannot use tools on this node' } });
    if (asked.model === o.broken) return json(502, { error: { code: 'upstream_error', message: 'upstream answered 500' } });
    n.asked.push(asked);
    if (n.reads) await new Promise((go) => setTimeout(go, n.reads));
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    if (n.how === 'answers in the clear') return res.end('data: {"choices":[{"delta":{"content":"hello"}}]}\n\ndata: [DONE]\n\n');
    const box = (v: unknown) => encrypt(opened.key, padFrame(JSON.stringify(v))).toString('base64');
    res.write(`data: ${box({ choices: [{ delta: { role: 'assistant', content: n.how === 'only thinks' ? '\n' : WORDS[0] } }] })}\n\n`);
    if (n.how === 'stops early') return res.end();
    if (n.how === 'goes silent') return void setTimeout(() => res.end(), 900);
    const inputTokens = 20, outputTokens = o.tokensOut ?? 9, cost = o.charge !== undefined ? BigInt(o.charge) : costOf(price, inputTokens, outputTokens);
    for (let i = 0; i < (n.how === 'bills for more' ? 50 : 1); i++) {
      n.owed += cost;
      n.open.push({ requestId: `r${n.asked.length}-${i}`, model: asked.model, inputTokens, outputTokens, cost, owedAfter: n.owed });
    }
    const calls = [{ id: 'call_1', type: 'function', function: { name: 'cats', arguments: '{"color":' } }, { function: { arguments: '"grey"}' } }].map((c) => ({ choices: [{ delta: { tool_calls: [{ index: 0, ...c }] } }] }));
    const rest = n.how === 'only thinks' ? [{ choices: [{ delta: { reasoning_content: 'Which cat, then? ' } }] }, { choices: [{ delta: {}, finish_reason: 'length' }] }] : asked.tools && asked.messages.length === 1 ? [...calls, { choices: [{ delta: {}, finish_reason: 'tool_calls' }] }] : [...WORDS.slice(1).map((content) => ({ choices: [{ delta: { content } }] })), { choices: [{ delta: {}, finish_reason: 'stop' }] }];
    res.end(`data: ${box(rest)}\n\nevent: orrery\ndata: ${box({ cost: String(cost) })}\n\ndata: [DONE]\n\n`);
  }));
  const entry = {
    address, wire: new Uint8Array(wire.publicKey), account: { endpoint: url, nodeKey: key.publicKey, authority: (o.owner ?? Keypair.generate()).publicKey },
    manifest: { name, models: (o.models ?? ['muse']).map((id) => ({ id, price, ...(o.context ? { context: o.context } : {}) })) },
  };
  return Object.assign(n, { entry, key });
}
type Node = Awaited<ReturnType<typeof node>>;

const OWNER = Keypair.generate();
/** The books of the router under a desk, with every line it logged. */
function tillOf(nodes: Node[], o: { perAnswer?: bigint; perDay?: bigint; longest?: Longest } = {}) {
  const map = new Map<string, { channel: string; cumulative: bigint; voucher: string | null; deposit: bigint }>(), logged: string[] = [], marks: string[] = [], lanes = new Map<string, Promise<unknown>>(), rests = new Stats();
  const till = {
    router: {
      trips: [] as { provider: string }[],
      inLane: (a: string, fn: (door: string) => Promise<unknown>) => { const go = () => fn(a), p = (lanes.get(a) ?? Promise.resolve()).then(go, go); lanes.set(a, p.catch(() => undefined)); return p; },
      stats: {
        ok: (a: string, ms: number, m?: string) => (rests.ok(a, ms, m), void marks.push(`ok ${a}`)), fail: (a: string) => void marks.push(`fail ${a}`), get: () => ({ cooldownUntil: 0 }),
        turned: (a: string, m: string) => rests.turned(a, m), turnedUntil: (a: string, m: string) => rests.turnedUntil(a, m),
      },
    },
    channels: {
      ensure: async (a: string) => { if (!map.has(a)) map.set(a, { channel: `channel${map.size + 1}`, cumulative: 0n, voucher: null, deposit: 500_000n }); return map.get(a)!; },
      forget: (a: string) => void map.delete(a),
      settle: (a: string, r: { cost: bigint }) => { const c = map.get(a)!; c.cumulative += r.cost; c.voucher = String(c.cumulative); return c.voucher; },
      adopt: (a: string, v?: string | null) => { const c = map.get(a)!; if (!v || BigInt(v) <= c.cumulative) return false; c.cumulative = BigInt(v); c.voucher = v; return true; },
      todaySpent: () => [...map.values()].reduce((x, c) => x + c.cumulative, 0n),
      list: () => [...map].map(([provider, c]) => ({ provider, ...c })), remaining: (a: string) => { const c = map.get(a); return c ? c.deposit - c.cumulative : 0n; },
    },
    registry: { usable: () => nodes.map((n) => n.entry), entries: new Map(nodes.map((n) => [n.address, n.entry])), noteRequest: (a: string, ok: boolean) => void marks.push(`${ok ? 'heard' : 'missed'} ${a}`), refreshWire: async () => {} },
    own: (e: { account: { authority: { equals(k: unknown): boolean } } }) => e.account.authority.equals(OWNER.publicKey),
    perAnswer: o.perAnswer ?? 10_000n, perDay: o.perDay ?? 1_000_000n, ...(o.longest ? { longest: o.longest } : {}), log: (l: string) => void logged.push(l),
  };
  return { till: till as unknown as Till, map, logged, marks };
}
async function open(nodes: Node[], rules: Partial<DeskRules> & { perAnswer?: bigint; perDay?: bigint; longest?: Longest; behindProxy?: boolean; now?: () => number } = {}) {
  const books = tillOf(nodes, rules), held: string[] = [], inner = createDesk(books.till, { origins: [], models: [], perVisitor: 10, ...rules }, rules.now);
  const desk = { ...inner, handle: async (req: Request, from: string) => { held.push(await req.clone().text()); return inner.handle(req, from); } };
  return { ...books, held, offers: inner.offers, at: await listen(serveDesk(desk, { behindProxy: !!rules.behindProxy, log: (l) => void books.logged.push(l) })) };
}
type Talk = { node: string; model: string; turns: { q: string; a: string }[] };
type Reply = { answer: string; model: string; node: { name: string; address: string }; outside: boolean; cost: string | null; cut: boolean; dropped: number; conversation: Talk };
type Heard = { t: string; name?: string; outside?: boolean; d?: string };
/** What a web page runs, as the desk serves it. */
const { ask, said } = (await import(new URL('../src/desk/ask.js', import.meta.url).href)) as { ask(q: string, o?: { desk?: string; model?: string; instructions?: string; conversation?: Talk; on?: (e: Heard) => void; fetch?: typeof fetch }): Promise<Reply>; said: typeof onSite };
/** A desk with two nodes, of which the one it names first is off, and what each question it was sent said about another. */
async function firstOff() {
  const nodes = [await node('Attic Mac'), await node('Cellar Box')], d = await open(nodes);
  const named = (await (await fetch(`${d.at}/api/try`, { method: 'POST', body: '{"to":null}' })).json()) as { nodes: { address: string }[] };
  nodes.find((n) => n.address === named.nodes[0].address)!.how = 'off';
  return { ...d, nodes, more: () => d.held.map((h) => JSON.parse(h) as { sealed?: unknown; more?: unknown }).filter((b) => b.sealed).map((b) => b.more ?? null) };
}
const chain = (nodes: Node[]) => async (a: string) => nodes.find((n) => n.address === a)?.key.publicKey.toBytes() ?? null;
const post = (at: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${at}/api/try`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const until = async (done: () => boolean) => { for (let i = 0; i < 200 && !done(); i++) await new Promise((go) => setTimeout(go, 10)); assert.ok(done()); };

describe('a question asked on somebody\u2019s website', () => {
  it('is sealed by the page\u2019s own script, answered by a node, paid by the desk, and never held by it', async () => {
    const n = await node('Attic Mac'), d = await open([n]), events: Heard[] = [];
    const r = await ask(QUESTION, { desk: d.at, on: (e) => events.push(e) });
    assert.deepEqual({ ...r, conversation: 0 }, { answer: WORDS.join(''), model: 'muse', node: { name: 'Attic Mac', address: n.address }, outside: true, cost: '0.000030', cut: false, dropped: 0, conversation: 0 });
    assert.deepEqual(events[0], { t: 'asking', name: 'Attic Mac', model: 'muse', outside: true });
    assert.equal(events.filter((e) => e.t === 'text').map((e) => e.d).join(''), WORDS.join(''));
    assert.deepEqual(n.asked.map(asWritten), [{ model: 'muse', stream: true, max_tokens: 400, messages: [{ role: 'user', content: QUESTION }] }]);
    await until(() => n.paid === 30n);
    assert.deepEqual(d.marks, [`ok ${n.address}`, `heard ${n.address}`]);
    const all = [...d.held, ...d.logged].join('\n');
    assert.match(all, /"box":"/);
    assert.doesNotMatch(all, /zebra cake|my cats|the crumbs/i);
    assert.match(d.logged[0], /^Attic Mac answered with muse: 20\+9 tokens, \$0\.000030, first word in \d+ ms$/);
  });

  it('keeps a conversation with the one computer that heard it', async () => {
    const a = await node('Attic Mac'), b = await node('Barn PC'), d = await open([a, b]);
    const first = await ask(QUESTION, { desk: d.at }), [heard, other] = first.node.address === a.address ? [a, b] : [b, a];
    const then = await ask('And the tall one?', { desk: d.at, conversation: first.conversation });
    assert.equal(then.node.address, heard.address);
    assert.deepEqual(heard.asked[1].messages, [{ role: 'user', content: QUESTION }, { role: 'assistant', content: WORDS.join('') }, { role: 'user', content: 'And the tall one?' }]);
    assert.equal(then.conversation.turns.length, 2);
    assert.equal(other.asked.length, 0);
    const long = 'n'.repeat(3_000), kept = await ask(long, { desk: d.at, conversation: { ...then.conversation, turns: [{ q: 'm'.repeat(2_000), a: 'yes' }, { q: 'short', a: 'no' }] } });
    assert.equal(kept.dropped, 1);
    assert.deepEqual(kept.conversation.turns.map((t) => t.q), ['short', long]);
  });

  it('answers the way the site\u2019s owner says, in every turn, and keeps that when the oldest turns no longer fit', async () => {
    const n = await node('Attic Mac'), d = await open([n]), instructions = 'You help people who keep cats. Answer in two sentences.';
    const first = await ask(QUESTION, { desk: d.at, instructions });
    await ask('And then?', { desk: d.at, instructions, conversation: { ...first.conversation, turns: [{ q: 'm'.repeat(4_000), a: 'yes' }, ...first.conversation.turns] } });
    assert.deepEqual(n.asked.map((a) => a.messages[0]), [{ role: 'system', content: instructions }, { role: 'system', content: instructions }]);
    assert.deepEqual(n.asked[1].messages.slice(1).map((m) => m.role), ['user', 'assistant', 'user']);
    assert.doesNotMatch(d.held.join('\n'), /keep cats/);
  });

  it('shows an answer the way orrerynode.com does, and never as a link or a tag', () => {
    const answer = '### What to say\n\n1.  **Ask for a list:** in *writing*.\n* dust is `wear`\n    > "Dear landlord"\n\n***\n\n---\n2 * 3 * 4 <a href="https://example.com">x</a> [y](javascript:z)';
    for (const live of [false, true]) for (let i = 0; i <= answer.length; i++) assert.deepEqual(said(answer.slice(0, i), live), onSite(answer.slice(0, i), live));
    assert.deepEqual(said(answer), [
      { text: 'What to say', as: 'b' }, { text: '\n\n1.  ' }, { text: 'Ask for a list:', as: 'b' }, { text: ' in ' }, { text: 'writing', as: 'em' }, { text: '.\n\u2022 dust is ' }, { text: 'wear', as: 'code' },
      { text: '\n"Dear landlord"\n\n\n\n\n2 * 3 * 4 <a href="https://example.com">x</a> [y](javascript:z)' },
    ]);
  });

  it('goes to the next node when one does not answer, and to none whose key is not signed by it', async () => {
    const off = await node('Attic Mac', { how: 'off' }), forged = await node('Barn PC', { how: 'signs with another key' }), good = await node('Cellar Box');
    const d = await open([off, forged, good]);
    // Asked until each has been first once: the order among equals is by address.
    const r = await ask(QUESTION, { desk: d.at });
    assert.equal(r.node.name, 'Cellar Box');
    assert.equal(forged.asked.length, 0);
    const alone = await open([forged]);
    await assert.rejects(ask(QUESTION, { desk: alone.at }), /^Error: The key given for Barn PC is not signed by that computer, so nothing was sent to it\.$/);
    assert.ok(alone.held.every((x) => !x.includes('"box"')));
  });

  it('shows no answer that broke off or came in the clear, and pays for neither', async () => {
    for (const how of ['stops early', 'answers in the clear'] as const) {
      const n = await node('Attic Mac', { how }), d = await open([n]);
      await assert.rejects(ask(QUESTION, { desk: d.at }), how === 'stops early' ? /The answer broke off/ : /did not answer/);
      assert.deepEqual(d.marks, [`fail ${n.address}`, `missed ${n.address}`]);
      assert.equal(d.map.get(n.address)!.cumulative, 0n);
    }
  });

  it('refuses what one box cannot hold before anything is sent', async () => {
    const n = await node('Attic Mac'), d = await open([n]);
    await assert.rejects(ask('x'.repeat(70_000), { desk: d.at }), /too long to send from here/);
    await assert.rejects(ask('  ', { desk: d.at }), /Ask something first/);
    assert.deepEqual(d.held, []);
    // Between the two, the desk is asked whether it carries that size. It hears the size and nothing else.
    await assert.rejects(ask('x'.repeat(5_000), { desk: d.at }), /too long to send from here/);
    await assert.rejects(askSite({ site: deskAt(d.at), question: 'x'.repeat(5_000), listedKey: chain([n]), get: fetch }), /^Error: 127\.0\.0\.1:\d+ carries questions of up to 4,096 bytes, and this one is longer\. Your own router takes a question of any length$/);
    assert.deepEqual(d.held, ['{"to":null,"bytes":16384}', '{"to":null,"bytes":16384}']);
  });

  it('seals to a second key the way NIST does, in the page itself', async () => {
    const { encapsulate } = (await import(new URL('../src/desk/ask.js', import.meta.url).href)) as { encapsulate(ek: Uint8Array, chance: Uint8Array): { ct: Uint8Array; key: Uint8Array } };
    const nist = JSON.parse(readFileSync(new URL('./fixtures/mlkem768.json', import.meta.url), 'utf8')) as { encapsulate: { dk: string; m: string; ct: string; key: string }[]; isKey: { ek: string; ok: boolean }[] }, raw = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));
    for (const c of nist.encapsulate) {
      const { ct, key } = encapsulate(raw(c.dk).subarray(1152, 1152 + 1184), raw(c.m));
      assert.deepEqual([createHash('sha256').update(ct).digest('hex'), Buffer.from(key).toString('base64')], [c.ct, c.key]);
    }
    for (const k of nist.isKey) if (k.ok) encapsulate(raw(k.ek), new Uint8Array(32)); else assert.throws(() => encapsulate(raw(k.ek), new Uint8Array(32)), /not a key/);
    for (const [o, kems] of [[{}, 1], [{ older: true }, 0], [{ second: Keypair.generate() }, 0]] as const) {
      const n = await node('Attic Mac', o), d = await open([n]);
      assert.equal((await ask(QUESTION, { desk: d.at })).answer, WORDS.join(''));
      assert.equal(n.kems, kems);
    }
  });

  it('is asked the same way from a terminal: orrery ask --paid-by', async () => {
    const mine = await node('Shop Server', { owner: OWNER }), d = await open([mine]);
    const get = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => fetch(url, init);
    const r = await askSite({ site: deskAt(d.at), question: QUESTION, listedKey: chain([mine]), get });
    assert.equal(r.answer, WORDS.join(''));
    assert.deepEqual([r.onChain, r.outside, r.cost], [true, false, '0.000030'], 'a node of the desk\u2019s own wallet is said to be its own');
  });
  it('carries what was sealed to both keys of a node, and to an older node and from an older client the one there is', async () => {
    const get = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => fetch(url, init), { sealRequest } = await import('../src/seal.ts'), { boxed } = await import('../src/ask.ts');
    for (const older of [false, true]) {
      const mine = await node('Shop Server', { older }), d = await open([mine]);
      assert.equal((await askSite({ site: deskAt(d.at), question: QUESTION, listedKey: chain([mine]), get })).answer, WORDS.join(''));
      assert.equal(mine.kems, older ? 0 : 1, 'from a terminal');
      const sent = d.held.map((h) => JSON.parse(h) as { sealed?: { kem?: string } }).find((b) => b.sealed)!.sealed!;
      assert.equal(typeof sent.kem, older ? 'undefined' : 'string');
      // One box a desk refuses: the second part is there and is not one.
      if (!older) for (const kem of ['', 7, sent.kem!.slice(4), `${sent.kem}AAAA`, `!${sent.kem!.slice(1)}`]) assert.equal((await post(d.at, { sealed: { ...sent, kem } })).status, 400);
      const before = mine.kems, one = JSON.parse(sealRequest(Buffer.from(mine.entry.wire), boxed('muse', QUESTION).text, 'wire').body) as SealedBox;
      const r = await (await post(d.at, { sealed: { to: mine.address, model: 'muse', epk: one.epk, box: one.box } })).text();
      assert.match(r, /"t":"paid"/, 'an older client');
      assert.equal(mine.kems, before);
    }
  });

  it('hears from every asker whether there is another computer to go to, and waits less for a typed question when there is', async () => {
    const page = await firstOff(), r = await ask(QUESTION, { desk: page.at });
    assert.deepEqual(page.more(), [true, null]);
    await ask('And who pays for the power?', { desk: page.at, conversation: r.conversation });
    assert.deepEqual(page.more(), [true, null, null], 'a follow-up goes to one computer');
    const get = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => fetch(url, init);
    const typed = await firstOff();
    await askSite({ site: deskAt(typed.at), question: QUESTION, listedKey: chain(typed.nodes), get });
    assert.deepEqual(typed.more(), [true, null]);
    const tools = await firstOff(), at = await listen(paidRouter({ site: deskAt(tools.at), listedKey: chain(tools.nodes), get, models: async () => ['muse'], log: () => {} }));
    for (const _ of [1, 2]) assert.equal((await fetch(`${at}/v1/chat/completions`, { method: 'POST', body: JSON.stringify({ model: 'muse', messages: [{ role: 'user', content: QUESTION }] }) })).status, 200);
    assert.deepEqual(tools.more(), [true, null, null], 'a tool stays with the computer that answered it');
    const box = (bytes: number) => ({ box: 'A'.repeat(charsOf(bytes)) });
    assert.deepEqual([waitFor(box(4_096), true), waitFor(box(4_096), undefined), waitFor(box(4_096), 'yes'), waitFor(box(16_384), true), waitFor(box(65_536), true)], [{ mostMs: 25_000 }, {}, {}, {}, {}]);
    assert.match(readFileSync(new URL('../src/desk/desk.ts', import.meta.url), 'utf8'), /payment \? \{ mostMs: PAID_FIRST_MS \} : waitFor\(s, body\.more\)\)/);
  });
});

describe('a desk that takes longer questions', () => {
  const LONG: Longest = { question: 16_384, answer: 2_000 }, report = `Which of these is wrong? ${'The cellar flooded on a Tuesday. '.repeat(330)}`.trim();
  const get = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => fetch(url, init);
  const boxes = (held: string[]) => held.flatMap((h) => (h.startsWith('{"sealed"') ? [(JSON.parse(h) as { sealed: { box: string } }).sealed.box.length] : []));

  it('carries ten kilobytes in one box, from a page and from a terminal, and pays for an answer of more than 400 tokens', async () => {
    const n = await node('Attic Mac', { tokensOut: 1_900, context: 32_768 }), d = await open([n], { longest: LONG });
    const page = await ask(report, { desk: d.at }), term = await askSite({ site: deskAt(d.at), question: report, listedKey: chain([n]), get });
    assert.deepEqual([page.answer, term.answer, page.cost, term.cost, term.answerTokens, term.cut], [WORDS.join(''), WORDS.join(''), '0.003812', '0.003812', 2_000, false]);
    assert.deepEqual(n.asked.map((a) => [a.max_tokens, a.messages[0].content]), [[2_000, report], [2_000, report]]);
    assert.equal((await ask(QUESTION, { desk: d.at })).answer, WORDS.join(''), 'and nobody waits a day for a long answer that was paid for');
    assert.deepEqual(boxes(d.held), [charsOf(16_384), charsOf(16_384), charsOf(4_096)]);
    assert.doesNotMatch(d.held.join('\n'), /cellar|tuesday/i);
  });

  it('asks a computer that has room for all of it, whatever the desk would try first', async () => {
    const small = await node('Attic Mac', { context: 4_096, price: { input: 1, output: 1 } }), roomy = await node('Barn PC', { context: 32_768 }), d = await open([small, roomy], { longest: LONG });
    const eleven = 'n'.repeat(11_500);
    for (let i = 0; i < 3; i++) assert.equal((await ask(eleven, { desk: d.at })).node.name, 'Barn PC');
    assert.equal((await askSite({ site: deskAt(d.at), question: eleven, listedKey: chain([small, roomy]), get })).node.name, 'Barn PC');
    // Alone, the small one is not sent what its model server would cut the start off.
    const only = await open([small], { longest: LONG });
    await assert.rejects(askSite({ site: deskAt(only.at), question: eleven, listedKey: chain([small]), get }), /^Error: Attic Mac was not asked: muse there has room for about 3,696 tokens of question, and this one needs about 3,8\d\d$/);
    await assert.rejects(ask(eleven, { desk: only.at }), /too long to send from here/);
    assert.deepEqual([small.asked.length, boxes(only.held)], [0, []]);
  });

  it('keeps as much of a conversation as the computer that heard it has room for', async () => {
    const n = await node('Attic Mac', { context: 4_096 }), d = await open([n], { longest: LONG });
    const turns = [{ q: 'a'.repeat(6_000), a: 'one' }, { q: 'b'.repeat(6_000), a: 'two' }];
    const page = await ask('And now?', { desk: d.at, conversation: { node: n.address, model: 'muse', turns } });
    const term = await askSite({ site: deskAt(d.at), question: 'And now?', model: 'muse', past: { node: n.address, turns }, listedKey: chain([n]), get });
    assert.deepEqual([page.dropped, term.dropped, n.asked.map((a) => a.messages.length)], [1, 1, [3, 3]]);
  });

  it('is believed about three sizes only, so a size of its own does not tell it how long a question is', () => {
    const of = (longest: unknown) => readLongest({ longest });
    assert.deepEqual(BOXES, [4_096, 16_384, 65_536]);
    assert.deepEqual([of(LONG), of({ question: 5_000, answer: 900 }), of({ question: 1e9 }), of({ question: 9 }), of({ question: '65536', answer: '9' }), of(null), readLongest(null)], [
      LONG, { question: 4_096, answer: 900 }, { question: 65_536, answer: 400 }, { question: 4_096, answer: 400 }, { question: 4_096, answer: 400 }, { question: 4_096, answer: 400 }, { question: 4_096, answer: 400 }]);
    for (const answer of [0, -1, 1.5, NaN, 2_000_000]) assert.equal(of({ question: 4_096, answer }).answer, 400);
  });

  it('leaves out models whose longest answer could cost more, and still reads nothing longer than its largest box', async () => {
    const n = await node('Attic Mac', { price: { input: 600_000, output: 6_000_000 } }), box = (bytes: number) => ({ sealed: { to: n.address, model: 'muse', epk: `${'A'.repeat(43)}=`, box: 'A'.repeat(charsOf(bytes)) } });
    assert.equal((await open([n])).offers().nodes, 1);
    const d = await open([n], { longest: LONG });
    assert.equal(d.offers().nodes, 0);
    assert.deepEqual([(await post(d.at, box(65_536))).status, (await post(d.at, box(8_192))).status, (await post((await open([n])).at, box(16_384))).status], [413, 400, 413]);
    assert.equal((await open([n], { longest: LONG, perAnswer: 20_000n })).offers().nodes, 1);
  });

  it('says what the two options take', async () => {
    const start = (o: { longestQuestion?: number; longestAnswer?: number }) => startDesk({ wallet: Keypair.generate(), home: '/nowhere', rpc: 'http://127.0.0.1:9', ...o });
    for (const longestQuestion of [0, 5, 128, NaN]) await assert.rejects(start({ longestQuestion }), /^Error: --longest-question is 4, 16 or 64: the KB a sealed box comes in/);
    for (const longestAnswer of [0, 1.5, NaN]) await assert.rejects(start({ longestAnswer }), /^Error: --longest-answer is a whole number of tokens, 1 or more$/);
  });

  it('pays for a thousand tokens when its owner set no length, and for 400 where an answer may cost less than a cent', async () => {
    assert.deepEqual([usualAnswer(10_000n), usualAnswer(50_000n), usualAnswer(9_999n), usualAnswer(1_000n)], [1_000, 1_000, 400, 400]);
    // A model that spends the first 400 tokens thinking gets to its answer.
    const n = await node('Attic Mac', { tokensOut: 900 }), d = await open([n], { longest: { question: 4_096, answer: usualAnswer(10_000n) } });
    const page = await ask(QUESTION, { desk: d.at }), term = await askSite({ site: deskAt(d.at), question: QUESTION, listedKey: chain([n]), get });
    assert.deepEqual([page.answer, term.answer, term.cut, n.asked.map((a) => a.max_tokens)], [WORDS.join(''), WORDS.join(''), false, [1_000, 1_000]]);
  });
});

describe('what a desk pays for', () => {
  it('never signs for more than the listed price, and never past the most for one answer', async () => {
    const dear = await node('Attic Mac', { charge: 900_000 }), d = await open([dear]);
    assert.equal((await ask(QUESTION, { desk: d.at })).cost, '0.000030');
    assert.equal(d.map.get(dear.address)!.cumulative, 30n);
  });

  it('signs a node for two answers at the most when it bills for fifty', async () => {
    const n = await node('Attic Mac', { how: 'bills for more', tokensOut: 400 }), d = await open([n], { perAnswer: 2_000n });
    assert.equal((await ask(QUESTION, { desk: d.at })).answer, WORDS.join(''));
    assert.ok(d.map.get(n.address)!.cumulative <= 4_000n, String(d.map.get(n.address)!.cumulative));
  });

  it('goes on from what another desk with the same wallet has signed, so both can run while one takes over', async () => {
    const n = await node('Attic Mac'), old = await open([n]), next = await open([n]);
    for (const d of [old, next]) await d.till.channels.ensure(n.address, 1n);
    for (const d of [old, old, next, old, next, next]) assert.equal((await ask(QUESTION, { desk: d.at })).cost, '0.000030');
    await until(() => n.paid === 180n);
    assert.deepEqual([n.owed, n.open.length, next.map.get(n.address)!.cumulative], [180n, 0, 180n]);
    assert.doesNotMatch([...old.logged, ...next.logged].join('\n'), /turned a question away|could not say/);
  });

  it('leaves out models above the price of one answer, and those that are no chat', async () => {
    const n = await node('Attic Mac', { models: ['muse'] }), gold = await node('Bank Vault', { models: ['gold'], price: { input: 1_000_000, output: 90_000_000 } });
    (n.entry.manifest.models as { id: string; kind?: string; price: typeof PRICE }[]).push({ id: 'painter', kind: 'image', price: PRICE });
    const d = await open([n, gold]);
    assert.deepEqual(await (await fetch(`${d.at}/api/try`)).json(), { online: true, models: ['muse'], nodes: 1 });
    for (const to of ['gold', 'painter', 'nothing']) assert.equal((await post(d.at, { to })).status, 400, to);
    const some = await open([n, gold], { models: ['gold'], perAnswer: 100_000n });
    assert.deepEqual(await (await fetch(`${some.at}/api/try`)).json(), { online: true, models: ['gold'], nodes: 1 });
    await assert.rejects(ask(QUESTION, { desk: some.at, model: 'muse' }), /No node serves that model for this desk/);
    const box = { to: n.address, model: 'muse', epk: `${'A'.repeat(43)}=`, box: 'A'.repeat(BOX_CHARS) };
    assert.deepEqual([(await post(some.at, { sealed: box })).status, n.asked.length], [400, 0]);
  });

  it('stops at the most for a day, and says so', async () => {
    const n = await node('Attic Mac', { tokensOut: 400 }), d = await open([n], { perAnswer: 2_000n, perDay: 5_000n });
    let paid = 0;
    const said = await (async () => { for (;;) { try { await ask(QUESTION, { desk: d.at }); paid += 1; } catch (e) { return (e as Error).message; } } })();
    assert.match(said, /as many answers as it does in a day/);
    assert.deepEqual([paid, d.map.get(n.address)!.cumulative], [4, 3_248n]);
    assert.doesNotMatch(d.marks.join(), /fail/, 'which says nothing about the node');
  });

  it('pays the node in full when whoever asked has gone', async () => {
    const n = await node('Attic Mac'), d = await open([n]), gone = new AbortController();
    const r = await fetch(`${d.at}/api/try`, { method: 'POST', body: JSON.stringify({ sealed: { to: n.address, model: 'muse', ...(await sealedTo(n)) } }), signal: gone.signal });
    await r.body!.getReader().read();
    gone.abort();
    await until(() => n.paid === 30n);
  });

  it('asks a model last for a while once its node\u2019s model server turned it away, and that node with its other one', async () => {
    const attic = await node('Attic Mac', { models: ['broken', 'works'], broken: 'broken' }), alone = await open([attic]);
    await assert.rejects(ask(QUESTION, { desk: alone.at }), /did not take the question/);
    const second = await ask(QUESTION, { desk: alone.at });
    assert.deepEqual([second.model, second.node.name], ['works', 'Attic Mac']);
    assert.deepEqual(alone.marks.filter((m) => m.startsWith('fail')), [], 'nothing is held against the node');
    const barn = await node('Barn PC', { models: ['broken'] }), { till } = tillOf([attic, barn]), named = async () => (await sealable(till, { model: 'broken', models: [] })).map((n) => n.name);
    const was = await named();
    assert.equal(await carry(till, { to: attic.address, model: 'broken', ...(await sealedTo(attic, 'broken')) }, () => {}), 'refused');
    assert.deepEqual([was.sort(), await named()], [['Attic Mac', 'Barn PC'], ['Barn PC', 'Attic Mac']], 'it is still on the list, at the end');
  });

  it('names a computer that has not answered, to somebody who wants a second answer', async () => {
    const all = await Promise.all(['Attic Mac', 'Barn PC'].map((n) => node(n))), d = await open(all);
    const names = async (body: object) => ((await (await post(d.at, body)).json()) as { nodes: { address: string }[] }).nodes.map((n) => n.address).sort();
    const [attic, barn] = all.map((n) => n.address);
    assert.deepEqual(await names({ to: null }), [attic, barn].sort());
    assert.deepEqual(await names({ to: null, not: [attic] }), [barn]);
    assert.deepEqual(await names({ to: null, not: [attic, barn, 'nobody'] }), []);
    for (const not of [attic, 7, null, { 0: attic }]) assert.deepEqual(await names({ to: null, not }), [attic, barn].sort(), 'only a list leaves anybody out');
  });

  it('waits for a computer that reads a long question, says meanwhile that it is read, and stops waiting for one that was switched off', async () => {
    const slow = await node('Attic Mac', { reads: 480 }), { till } = tillOf([slow]), told: DeskEvent[] = [], often = { firstMs: 40, everyMs: 40 };
    assert.equal(await carry(till, { to: slow.address, model: 'muse', ...(await sealedTo(slow)) }, (e) => told.push(e), 5_000, often), 'answered');
    const kinds = told.map((e) => e.t), first = kinds.indexOf('node');
    assert.ok(first >= 2 && kinds.slice(0, first).every((t) => t === 'reading') && !kinds.slice(first).includes('reading'), kinds.join(' '));
    assert.equal(kinds.at(-1), 'paid');
    const gone = await node('Barn PC', { reads: 4_000 }), books = tillOf([gone]), t0 = Date.now();
    setTimeout(() => (gone.how = 'off'), 60);
    assert.equal(await carry(books.till, { to: gone.address, model: 'muse', ...(await sealedTo(gone)) }, () => {}, 5_000, often), 'missed');
    assert.ok(Date.now() - t0 < 2_000);
    assert.match(books.logged[0], /^Barn PC did not answer \(it was gone while it read the prompt, timeout after \d+ms\)$/);
  });

  it('counts the answers under way, so several at once do not go past the day', async () => {
    const a = await node('Attic Mac'), b = await node('Barn PC'), { till } = tillOf([a, b], { perAnswer: 2_000n, perDay: 3_000n });
    const one = async (n: Node) => carry(till, { to: n.address, model: 'muse', ...(await sealedTo(n)) }, () => {});
    assert.deepEqual((await Promise.all([one(a), one(b)])).sort(), ['answered', 'refused']);
    assert.equal(await one(a), 'answered', 'what was held is free again');
  });

  it('keeps to three nodes, and opens a channel with another only when those are away', async () => {
    const all = await Promise.all(['Attic Mac', 'Barn PC', 'Cellar Box', 'Den Tower', 'Eaves Mini'].map((n) => node(n))), d = await open(all, { perVisitor: 50 });
    for (let i = 0; i < 9; i++) await ask(QUESTION, { desk: d.at });
    assert.deepEqual(all.map((n) => n.asked.length).sort(), [0, 0, 3, 3, 3]);
    const [away] = all.filter((n) => !n.asked.length), three = all.filter((n) => n.asked.length);
    for (const n of three) (n.entry as { upstream?: string }).upstream = 'down';
    await ask(QUESTION, { desk: d.at });
    assert.equal(all.filter((n) => !three.includes(n)).reduce((x, n) => x + n.asked.length, 0), 1, away.name);
  });

  it('sends people who ask at once to different nodes', async () => {
    const all = await Promise.all(['Attic Mac', 'Barn PC', 'Cellar Box'].map((n) => node(n))), { till } = tillOf(all), sent: Promise<unknown>[] = [], went: string[] = [];
    for (let i = 0; i < 3; i++) {
      const [to] = await sealable(till, { model: null, models: [] });
      went.push(to.name);
      const n = all.find((x) => x.address === to.address)!;
      sent.push(carry(till, { to: n.address, model: 'muse', ...(await sealedTo(n)) }, () => {}));
    }
    await Promise.all(sent);
    assert.deepEqual(went.sort(), ['Attic Mac', 'Barn PC', 'Cellar Box']);
  });

  it('says so in its own log when its wallet cannot pay, and holds it against no node', async () => {
    const n = await node('Attic Mac'), d = await open([n]);
    d.till.channels.ensure = async () => { throw new PayerProblem('your wallet has $0.00 USDC'); };
    await assert.rejects(ask(QUESTION, { desk: d.at }), /^Error: This site cannot pay for answers right now\.$/);
    assert.deepEqual([d.marks, d.logged], [[], ['this desk cannot pay: your wallet has $0.00 USDC']]);
  });

  it('settles an answer whose bill could not be read before the next one', async () => {
    const n = await node('Attic Mac'), { till, logged, map } = tillOf([n]), said: DeskEvent[] = [];
    const real = till.channels.settle;
    let broken = 2;
    till.channels.settle = (a, r) => { if (broken-- > 0) throw new Error('disk full'); return real.call(till.channels, a, r); };
    const { epk, box } = await sealedTo(n);
    assert.equal(await carry(till, { to: n.address, model: 'muse', epk, box }, (e) => said.push(e)), 'answered');
    assert.equal((said.at(-1) as { cost: string | null }).cost, null);
    assert.match(logged[0], /could not say what it is owed \(disk full\); signed for before its next answer/);
    const next = await sealedTo(n);
    assert.equal(await carry(till, { to: n.address, model: 'muse', ...next }, (e) => said.push(e)), 'answered');
    assert.equal(map.get(n.address)!.cumulative, 60n);
  });
});

async function sealedTo(n: Node, model = 'muse'): Promise<{ epk: string; box: string }> {
  const { sealRequest } = await import('../src/seal.ts'), { boxed } = await import('../src/ask.ts');
  return JSON.parse(sealRequest(Buffer.from(n.entry.wire), boxed(model, QUESTION).text, 'wire').body) as { epk: string; box: string };
}

describe('who may ask a desk', () => {
  it('is a page at a website its owner named, its own page, and a terminal', async () => {
    const n = await node('Attic Mac'), d = await open([n], { origins: ['https://shop.example'] });
    const from = (origin: string) => post(d.at, { to: null }, { origin });
    const shop = await from('https://shop.example');
    assert.deepEqual([shop.status, shop.headers.get('access-control-allow-origin'), shop.headers.get('vary')], [200, 'https://shop.example', 'origin']);
    assert.equal((await from(d.at)).status, 200);
    assert.equal((await post(d.at, { to: null })).status, 200);
    for (const other of ['https://elsewhere.example', 'http://shop.example', 'https://shop.example.evil.example', 'null']) {
      const r = await from(other);
      assert.deepEqual([r.status, r.headers.get('access-control-allow-origin')], [403, null], other);
      assert.match(((await r.json()) as { error: string }).error, /^This desk does not take questions from pages at .*\. Its owner adds a website with --origin\.$/);
    }
    const ahead = await fetch(`${d.at}/api/try`, { method: 'OPTIONS', headers: { origin: 'https://shop.example', 'access-control-request-method': 'POST' } });
    assert.deepEqual([ahead.status, ahead.headers.get('access-control-allow-headers')], [204, 'content-type']);
    assert.equal((await fetch(`${d.at}/api/try`, { method: 'OPTIONS', headers: { origin: 'https://elsewhere.example' } })).status, 403);
  });

  it('asks so many questions an hour, counted for one visitor and not for all of them', async () => {
    let t = 1_000_000;
    const n = await node('Attic Mac'), d = await open([n], { perVisitor: 2, behindProxy: true, now: () => t });
    const say = async (visitor: string) => {
      const r = await post(d.at, { sealed: { to: n.address, model: 'muse', ...(await sealedTo(n)) } }, { 'x-forwarded-for': `6.6.6.6, ${visitor}` });
      return [r.status, await r.text()] as const;
    };
    assert.deepEqual([(await say('203.0.113.4'))[0], (await say('203.0.113.4'))[0]], [200, 200]);
    const third = await say('203.0.113.4');
    assert.deepEqual([third[0], JSON.parse(third[1])], [429, { error: 'This desk pays for 2 questions an hour from one visitor. Try again later.' }]);
    assert.equal((await say('203.0.113.5'))[0], 200);
    t += 3_600_000;
    assert.equal((await say('203.0.113.4'))[0], 200);
    assert.doesNotMatch(d.logged.join('\n'), /203\.0\.113|6\.6\.6/, 'no visitor\u2019s address is written anywhere');
  });

  it('is somebody its owner invited, when it names them: each counted by name, and nothing of a stranger\u2019s read', async () => {
    const n = await node('Attic Mac'), d = await open([n], { perVisitor: 1, member: memberBy(OWNER, ['ana', 'bo']) });
    const get = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => fetch(url, init);
    const says = (invite?: string) => askSite({ site: deskAt(d.at), question: QUESTION, listedKey: chain([n]), get, ...(invite ? { invite } : {}) });
    const ana = inviteFor(OWNER, 'ana'), bo = inviteFor(OWNER, 'bo');
    assert.equal((await says(ana)).answer, WORDS.join(''));
    // Both sit at one address, as people in one office do, so an address would have counted them as one.
    assert.equal((await says(bo)).answer, WORDS.join(''));
    await assert.rejects(says(ana), /This desk pays for 1 questions an hour from one person\. Try again later\./);
    const before = d.till.router.trips.length;
    await assert.rejects(says(), /This desk answers the people its owner invited\. Ask its owner for an invite, and add it once with --invite\./);
    await assert.rejects(says(inviteFor(OWNER, 'cy')), /This invite does not open this desk\. Ask its owner for a new one\./);
    for (const [method, authorization] of [['GET', ''], ['GET', `Basic ${ana}`], ['PUT', '']] as const) {
      const r = await fetch(`${d.at}/api/try`, { method, headers: { authorization } });
      assert.deepEqual([r.status, r.headers.get('www-authenticate')], [401, 'Bearer'], `${method} ${authorization}`);
      assert.doesNotMatch(await r.text(), /muse|Attic/, 'a stranger does not learn what it answers with');
    }
    assert.equal(d.till.router.trips.length, before, 'no node was asked for them');
    assert.deepEqual((await (await fetch(`${d.at}/api/try`, { headers: { authorization: `Bearer ${bo}` } })).json() as { models: string[] }).models, ['muse']);
    await post(d.at, { to: null }, { 'x-forwarded-for': '203.0.113.4', authorization: `Bearer ${bo}` });
    assert.doesNotMatch(d.logged.join('\n'), /\bana\b|\bbo\b|counted as one/, 'no name is written anywhere, and a proxy changes nothing here');
    const html = await (await fetch(d.at)).text();
    assert.match(html, /This desk answers the people its owner invited/);
    assert.doesNotMatch(html, /<orrery-ask>|ask\.js/, 'no box that could only refuse them');
  });

  it('does not count a question nobody answered, until there are too many', async () => {
    const n = await node('Attic Mac', { how: 'off' }), d = await open([n], { perVisitor: 1 }), sealed = { to: n.address, model: 'muse', ...(await sealedTo(n)) };
    for (let i = 0; i < 2; i++) assert.match(await (await post(d.at, { sealed })).text(), /Attic Mac did not answer/);
    const r = await post(d.at, { sealed });
    assert.deepEqual([r.status, await r.json()], [429, { error: 'Too many of your questions went unanswered. Try again in an hour.' }]);
  });

  it('waits a day after sealing a request for a longer answer than a page asks for', async () => {
    const n = await node('Attic Mac', { tokensOut: 2_000 }), d = await open([n]);
    assert.equal((await ask(QUESTION, { desk: d.at })).cost, '0.004012');
    await assert.rejects(ask(QUESTION, { desk: d.at }), /asked for longer answers than this desk pays for/);
  });

  it('is counted by address, a home on IPv6 as one', () => {
    assert.equal(visitorOf('::ffff:203.0.113.4'), '203.0.113.4');
    assert.equal(visitorOf('2001:db8:0:12:a:b:c:d'), visitorOf('2001:0db8:0000:0012::9'));
    assert.notEqual(visitorOf('2001:db8:0:12::1'), visitorOf('2001:db8:0:13::1'));
    assert.equal(visitorOf('::1'), '0:0:0:0::/64');
    assert.equal(visitorOf('fe80::1%en0'), 'fe80:0:0:0::/64');
    const req = (h: string) => ({ headers: { 'x-forwarded-for': h }, socket: { remoteAddress: '10.0.0.1' } }) as unknown as Parameters<typeof cameFrom>[0];
    assert.equal(cameFrom(req('1.1.1.1, 2.2.2.2'), true), '2.2.2.2');
    assert.equal(cameFrom(req('1.1.1.1, 2.2.2.2'), false), '10.0.0.1');
    assert.equal(cameFrom(req(''), true), '10.0.0.1');
  });

  it('says once that everybody looks like one visitor behind a proxy', async () => {
    const d = await open([await node('Attic Mac')]);
    for (let i = 0; i < 2; i++) await post(d.at, { to: null }, { 'x-forwarded-for': '203.0.113.4' });
    assert.deepEqual(d.logged, ['visitors come through a proxy, so they are all counted as one. Start the desk with --behind-proxy to count each of them']);
  });
});

describe('what a desk serves', () => {
  it('is one script any page may load, and a page to try it on', async () => {
    const d = await open([await node('Attic Mac')]);
    const js = await fetch(`${d.at}/ask.js`, { headers: { origin: 'https://anywhere.example' } });
    assert.deepEqual([js.status, js.headers.get('access-control-allow-origin'), js.headers.get('content-type')], [200, '*', 'text/javascript; charset=utf-8']);
    assert.equal(await js.text(), readFileSync(new URL('../src/desk/ask.js', import.meta.url), 'utf8'));
    const page = await fetch(d.at), html = await page.text();
    assert.ok(html.includes(`&lt;script type="module" src="${d.at}/ask.js"&gt;`));
    assert.match(page.headers.get('content-security-policy')!, /^default-src 'none'; script-src 'self'/);
    // The lines for the owner are for the computer the desk runs on.
    const inner = createDesk(tillOf([]).till, { origins: [], models: [], perVisitor: 1 });
    assert.doesNotMatch(await (await inner.handle(new Request('https://desk.example/'), '')).text(), /Put it on your own page/);
    assert.deepEqual(await (await inner.handle(new Request('https://desk.example/api/try'), '')).json(), { online: false, models: [], nodes: 0 });
  });

  it('takes nothing but one sealed question of one size', async () => {
    const n = await node('Attic Mac'), d = await open([n]), good = { to: n.address, model: 'muse', ...(await sealedTo(n)) };
    for (const bad of ['', 'null', '[]', '{"sealed":null}', { sealed: { ...good, box: good.box.slice(4) } }, { sealed: { ...good, epk: 'x' } }, { prompt: QUESTION }, { sealed: { ...good, box: `${good.box.slice(0, -4)}<b>=` } }]) {
      const r = await post(d.at, bad);
      assert.deepEqual([r.status, await r.json()], [400, { error: 'That is not a sealed question.' }], JSON.stringify(bad).slice(0, 60));
    }
    assert.equal((await post(d.at, 'x'.repeat(9_000))).status, 413);
    assert.equal((await fetch(`${d.at}/api/try`, { method: 'DELETE' })).status, 405);
    assert.equal((await fetch(`${d.at}/../wallet.json`)).status, 404);
    assert.equal((await fetch(d.at, { method: 'HEAD' })).status, 200);
    assert.equal(n.asked.length, 0);
  });

  it('reads the websites it is given as a browser names them', () => {
    assert.equal(originFrom('shop.example'), 'https://shop.example');
    assert.equal(originFrom('HTTPS://Shop.Example/'), 'https://shop.example');
    assert.equal(originFrom('http://localhost:3000'), 'http://localhost:3000');
    assert.throws(() => originFrom('https://shop.example/blog'), /a website without a path, like https:\/\/shop\.example$/);
    assert.throws(() => originFrom('http://'), /--origin is a website/);
  });
});

// A desk that charges: `orrery desk --charge 0.01`. Whoever asks pays the desk on Solana with x402, the desk pays the node,
// and what is paid for is a box the desk cannot open. The chain here is a stand-in that keeps what is sent to it.
describe('a desk that charges for an answer', () => {
  const MINT = Keypair.generate().publicKey, NET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', BLOCK = Keypair.generate().publicKey.toBase58();
  const bank = (o: { short?: boolean; fails?: boolean; noSol?: boolean; mute?: boolean } = {}) => {
    const b = { ...o, landed: new Map<string, string>(), looked: 0 };
    let t = 0;
    const conn = {
      getLatestBlockhash: async () => ({ blockhash: BLOCK, lastValidBlockHeight: 9 }),
      simulateTransaction: async () => { b.looked += 1; return { value: { err: b.noSol ? 'InsufficientFundsForFee' : b.short ? { InstructionError: [2, { Custom: 1 }] } : null, logs: b.short ? ['Program log: Error: insufficient funds'] : [] } }; },
      sendRawTransaction: async (raw: Uint8Array) => { const tx = VersionedTransaction.deserialize(raw); b.landed.set(Buffer.from(tx.signatures[1]).toString('hex'), tx.message.staticAccountKeys[1].toBase58()); return 'x'; },
      getSignatureStatuses: async () => { if (b.mute) throw new Error('fetch failed'); return { value: [b.fails ? { err: 'Custom' } : { confirmationStatus: 'confirmed' }] }; },
      isBlockhashValid: async () => ({ value: !b.mute }),
    };
    return Object.assign(b, { charge: new Charge({ conn: conn as never, wallet: OWNER, mint: MINT, amount: 10_000n, network: NET, everyMs: 1, ...(o.mute ? { now: () => (t += 1_000) } : {}) }) });
  };
  const purseOf = (wallet = Keypair.generate(), more = {}) => new Purse({ wallet, mint: MINT, most: 50_000n, blockhash: async () => BLOCK, ...more });
  const asks = (d: { at: string }, nodes: Node[], purse: Purse | null, q = QUESTION) => askSite({ site: deskAt(d.at), question: q, listedKey: chain(nodes), get: (u, i) => fetch(u, i), ...(purse ? { pay: purse.forOne() } : {}) });
  const priced = async (at: string, body: unknown) => { const r = await post(at, body); return { status: r.status, tag: r.headers.get('payment-required'), error: ((await r.json()) as { error: string }).error }; };

  it('is paid once for one answer: the desk never holds a word, and the node never hears who paid', async () => {
    const n = await node('Attic Mac'), b = bank(), d = await open([n], { charge: b.charge }), wallet = Keypair.generate(), purse = purseOf(wallet);
    const r = await asks(d, [n], purse);
    assert.equal(r.answer, WORDS.join(''));
    assert.equal(r.charged!.usd, '0.01');
    assert.deepEqual([...b.landed.values()], [wallet.publicKey.toBase58()]);
    assert.equal(purse.today(), 10_000n);
    await until(() => n.paid === 30n);
    assert.equal(d.map.get(n.address)!.cumulative, 30n, 'the node is paid by the desk, at its own price');
    assert.doesNotMatch([...d.held, ...d.logged].join('\n'), /zebra cake|my cats|the crumbs/i);
    assert.doesNotMatch(JSON.stringify(n.asked), new RegExp(wallet.publicKey.toBase58()));
    assert.ok(d.logged.some((l) => l === `${wallet.publicKey.toBase58()} paid $0.01 (${r.charged!.transaction})`), d.logged.join('\n'));
  });

  it('says what an answer costs before anything is asked, in the header any x402 client reads', async () => {
    const n = await node('Attic Mac'), d = await open([n], { charge: bank().charge }), sealed = { to: n.address, model: 'muse', ...(await sealedTo(n)) };
    const r = await priced(d.at, { sealed });
    assert.deepEqual([r.status, r.error], [402, 'An answer here costs $0.01 in USDC on Solana, paid with x402.']);
    const tag = fromHeader(r.tag) as { x402Version: number; resource: { url: string }; accepts: { extra: unknown }[] };
    assert.equal(tag.x402Version, 2);
    assert.equal(tag.resource.url, `${d.at}/api/try`);
    assert.deepEqual(tag.accepts, [{ scheme: 'exact', network: NET, amount: '10000', asset: MINT.toBase58(), payTo: OWNER.publicKey.toBase58(), maxTimeoutSeconds: 60, extra: { feePayer: OWNER.publicKey.toBase58(), recentBlockhash: BLOCK, lastValidBlockHeight: '9' } }]);
    assert.equal(n.asked.length, 0);
    assert.equal((await fetch(`${d.at}/api/try`).then((x) => x.json()) as { charge: string }).charge, '0.01');
    // Which nodes could answer is told for nothing, so the question can be sealed first.
    assert.equal((await post(d.at, { to: 'muse' })).status, 200);
    await assert.rejects(asks(d, [n], null), /An answer here costs \$0\.01 in USDC on Solana, paid with x402\. --pay <keypair\.json> pays it from your wallet$/);
  });

  it('tells its price to a request with nothing in it, and leaves a payment with no question alone', async () => {
    const n = await node('Attic Mac'), b = bank(), d = await open([n], { charge: b.charge }), free = await open([n]), wallet = Keypair.generate();
    const send = (at: string, body: string | undefined, payment?: string) => fetch(`${at}/api/try`, { method: 'POST', headers: { 'content-type': 'application/json', ...(payment ? { [PAYMENT_HEADER]: payment } : {}) }, ...(body === undefined ? {} : { body }) });
    for (const body of [undefined, '', '{}', 'hello']) {
      const r = await send(d.at, body), tag = r.headers.get(PRICE_HEADER);
      assert.deepEqual([r.status, ((await r.json()) as { error: string }).error], [402, 'There was no question in this. An answer here costs $0.01 in USDC on Solana, paid with x402.'], String(body));
      const terms = termsIn(tag, { mint: MINT, most: 10_000n });
      assert.ok(typeof terms !== 'string', String(terms));
      const paid = await send(d.at, body, await purseOf(wallet).forOne().sign(tag!, `${d.at}/api/try`));
      assert.deepEqual([paid.status, ((await paid.json()) as { error: string }).error, paid.headers.get(PRICE_HEADER)], [400, 'There was no question in this. Nothing was charged.', null], String(body));
    }
    assert.deepEqual([b.landed.size, n.asked.length], [0, 0]);
    // Something that is no sealed question is still told so, and a desk that charges nothing names no price.
    assert.equal((await send(d.at, '{"sealed":1}')).status, 400);
    assert.equal((await send(free.at, '{}')).status, 400);
  });

  it('is paid by a page through any fetch that pays, and lets that page read both headers', async () => {
    const n = await node('Attic Mac'), b = bank(), d = await open([n], { charge: b.charge, origins: ['https://shop.example'] }), wallet = Keypair.generate();
    let paid = 0;
    // What wrapFetchWithPayment of an x402 client does: a 402 is paid, and the same request goes again.
    const paying = (async (u: string, i: RequestInit) => {
      const r = await fetch(u, i), t = r.status === 402 ? termsIn(r.headers.get('payment-required'), { mint: MINT, most: 10_000n }) : null;
      if (!t || typeof t === 'string') return r;
      paid += 1;
      return fetch(u, { ...i, headers: { ...(i.headers as Record<string, string>), 'payment-signature': paymentOf(t, signPayment(t, wallet, t.extra.recentBlockhash!), u) } });
    }) as typeof fetch;
    const r = await ask(QUESTION, { desk: d.at, fetch: paying });
    assert.equal(r.answer, WORDS.join(''));
    assert.deepEqual([paid, b.landed.size], [1, 1]);
    await assert.rejects(ask(QUESTION, { desk: d.at }), /An answer here costs \$0\.01/);
    await assert.rejects(ask(QUESTION, { desk: d.at, fetch: async () => { throw new Error('over the limit of $0.005 a payment'); } }), /over the limit of \$0\.005/);
    await assert.rejects(ask(QUESTION, { desk: d.at, fetch: async () => { throw new TypeError('fetch failed'); } }), /cannot be reached/);
    const pre = await fetch(`${d.at}/api/try`, { method: 'OPTIONS', headers: { origin: 'https://shop.example' } });
    assert.deepEqual([pre.headers.get('access-control-allow-headers'), pre.headers.get('access-control-expose-headers')], ['content-type, payment-signature, access-control-expose-headers', 'payment-required, payment-response']);
  });

  it('charges nothing for a question no node answers, and tries the next node with the same payment', async () => {
    const off = await node('Attic Mac', { how: 'off' }), clear = await node('Barn PC', { how: 'answers in the clear' }), good = await node('Cellar Box'), b = bank();
    const none = await open([off], { charge: b.charge }), purse = purseOf();
    await assert.rejects(asks(none, [off], purse), /did not answer\. Nothing was charged/);
    assert.deepEqual([b.landed.size, none.map.get(off.address)?.cumulative ?? 0n], [0, 0n]);
    const d = await open([off, clear, good], { charge: b.charge }), r = await asks(d, [off, clear, good], purse);
    assert.equal(r.node.name, 'Cellar Box');
    assert.equal(b.landed.size, 1);
  });

  it('has no node work for a payment that would not go through, and says why', async () => {
    const n = await node('Attic Mac'), b = bank({ short: true }), d = await open([n], { charge: b.charge });
    await assert.rejects(asks(d, [n], purseOf()), /That wallet does not hold enough USDC/);
    assert.deepEqual([n.asked.length, b.landed.size, b.looked], [0, 0, 1]);
    // Somebody who only makes the desk look is let go of in the end.
    const sealed = { to: n.address, model: 'muse', ...(await sealedTo(n)) }, tag = (await priced(d.at, { sealed })).tag, t = termsIn(tag, { mint: MINT, most: 10_000n });
    assert.ok(typeof t !== 'string');
    let last = 0;
    for (let i = 0; i < 45; i++) last = (await post(d.at, { sealed }, { 'payment-signature': paymentOf(t, signPayment(t, Keypair.generate(), BLOCK), d.at) })).status;
    assert.equal(last, 429);
    assert.equal(b.looked, 40);
  });

  it('keeps an answer to itself when its payment fails after all, and stops working for who does that twice', async () => {
    const n = await node('Attic Mac'), b = bank({ fails: true }), d = await open([n], { charge: b.charge });
    for (let i = 0; i < 2; i++) await assert.rejects(asks(d, [n], purseOf()), /The answer is ready, but the payment failed on Solana\. Ask again with a new payment/);
    await until(() => n.paid === 60n);
    assert.equal(n.asked.length, 2, 'the nodes did their work and are paid for it');
    await assert.rejects(asks(d, [n], purseOf()), /did not go through after their answers were ready/);
    assert.equal(n.asked.length, 2);
  });

  it('gives the answer when nobody can say whether its payment arrived, without a receipt, and it counts for the day', async () => {
    const n = await node('Attic Mac'), b = bank({ mute: true }), took: bigint[] = [], d = await open([n], { charge: b.charge, share: { took: (u: bigint) => took.push(u), state: () => ({ percent: 50, since: '2026-12-25T00:00:00.000Z', paid: '0.00', spent: '0.00', waiting: '0.00', burned: '0', last: [] }) } as never }), purse = purseOf(), r = await asks(d, [n], purse);
    assert.deepEqual([r.answer, r.charged, r.unsure, b.landed.size], [WORDS.join(''), undefined, true, 1]);
    assert.ok(d.logged.some((l) => /^an answer went out, and Solana could not be asked whether the payment for it arrived \([1-9A-HJ-NP-Za-km-z]{64,88}\)$/.test(l)), d.logged.join('\n'));
    assert.deepEqual([took, purse.today()], [[], 10_000n], 'what may not have come in is not shared out');
  });

  it('says that its own wallet is out of SOL, to whoever asks and to its owner, and no node works', async () => {
    const n = await node('Attic Mac'), b = bank({ noSol: true }), d = await open([n], { charge: b.charge });
    await assert.rejects(asks(d, [n], purseOf()), /This desk has no SOL left for the network fee, so it takes no payment right now\. Nothing was charged/);
    assert.deepEqual([n.asked.length, b.landed.size], [0, 0]);
    assert.ok(d.logged.includes(`the wallet has too little SOL for the network fee of a payment, 0.00001 SOL each, so nobody can pay this desk. Send some to ${OWNER.publicKey.toBase58()}`), d.logged.join('\n'));
  });

  it('takes one payment for one answer, however often it is sent', async () => {
    const n = await node('Attic Mac', { reads: 60 }), b = bank(), d = await open([n], { charge: b.charge }), sealed = { to: n.address, model: 'muse', ...(await sealedTo(n)) };
    const t = termsIn((await priced(d.at, { sealed })).tag, { mint: MINT, most: 10_000n });
    assert.ok(typeof t !== 'string');
    const h = { 'payment-signature': paymentOf(t, signPayment(t, Keypair.generate(), BLOCK), d.at) };
    assert.ok(typeof readPayment(h['payment-signature'], { amount: 10_000n, mint: MINT, seller: OWNER.publicKey, network: NET }) !== 'string');
    const all = await Promise.all(Array.from({ length: 8 }, () => post(d.at, { sealed }, h)));
    assert.deepEqual(all.map((r) => r.status).sort(), [200, ...Array(7).fill(402)]);
    await all.find((r) => r.status === 200)!.text();
    assert.equal((await post(d.at, { sealed }, h)).status, 402, 'nor after it was used');
    assert.deepEqual([n.asked.length, b.landed.size], [1, 1]);
  });

  it('is paid by the address AI tools use, within so much a day', async () => {
    const n = await node('Attic Mac'), b = bank(), d = await open([n], { charge: b.charge }), purse = purseOf(Keypair.generate(), { perDay: 20_000n }), lines: string[] = [];
    const at = await listen(paidRouter({ site: deskAt(d.at), listedKey: chain([n]), get: (u, i) => fetch(u, i), models: async () => ['muse'], purse, log: (l) => void lines.push(l) }));
    const chat = async () => { const r = await fetch(`${at}/v1/chat/completions`, { method: 'POST', body: JSON.stringify({ model: 'muse', messages: [{ role: 'user', content: QUESTION }] }) }); return { status: r.status, cost: r.headers.get('x-orrery-cost'), body: (await r.json()) as { choices?: { message: { content: string } }[]; error?: { message: string; code: string } } }; };
    for (let i = 0; i < 2; i++) { const r = await chat(); assert.deepEqual([r.status, r.cost, r.body.choices?.[0].message.content], [200, '0.01', WORDS.join('')]); }
    assert.match(lines[0], /^Attic Mac answered with muse: 20\+9 tokens, \$0\.01 paid to 127\.0\.0\.1:\d+ \([1-9A-HJ-NP-Za-km-z]{64,88}\)$/);
    const third = await chat();
    assert.deepEqual([third.status, b.landed.size], [402, 2]);
    assert.match(third.body.error!.message, /more than the \$0\.02 a day you allow/);
    n.how = 'off';
    const broke = await open([n], { charge: b.charge }), next = await listen(paidRouter({ site: deskAt(broke.at), listedKey: chain([n]), get: (u, i) => fetch(u, i), models: async () => ['muse'], purse: purseOf(), log: () => {} }));
    const no = await fetch(`${next}/v1/chat/completions`, { method: 'POST', body: JSON.stringify({ model: 'muse', messages: [{ role: 'user', content: QUESTION }] }) });
    assert.deepEqual([no.status, b.landed.size], [502, 2]);
    assert.match(((await no.json()) as { error: { message: string } }).error.message, /Nothing was charged/);
  });

  it('sells a key once and answers with it: nothing more is paid, and nothing says whose question it is', async () => {
    const n = await node('Attic Mac'), b = bank(), dir = mkdtempSync(join(tmpdir(), 'orrery-keys-')), took: bigint[] = [], prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir, charge: b.charge, log: () => undefined, took: (u) => void took.push(u) });
    const d = await open([n], { charge: b.charge, prepaid, perVisitor: 3 }), site = deskAt(d.at), wallet = Keypair.generate(), get: Get = (u, i) => fetch(u, i), key = newKey(site.host, 50), shelf = new KeyShelf(null), purse = purseOf(wallet, { most: 500_000n });
    const { passes, charged } = await signedFor(key, site, (await keysAt(site, get))!, get, purse.forOne());
    assert.deepEqual([charged!.usd, purse.today(), took], ['0.50', 500_000n, [500_000n]]);
    shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes });
    const book = new KeyBook(key, site, get, shelf), once = () => askSite({ site, question: QUESTION, listedKey: chain([n]), get, pass: book });
    d.held.length = 0;
    // More of them than one visitor may ask in an hour: each of these was paid for.
    for (let i = 0; i < 5; i++) { const r = await once(); assert.deepEqual([r.answer, r.charged], [WORDS.join(''), undefined]); }
    assert.deepEqual([book.left(), b.landed.size], [45, 1]);
    const all = d.held.join('\n');
    assert.doesNotMatch(all, new RegExp(`${wallet.publicKey.toBase58()}|${keyLine(key).split('-')[2]}|zebra cake`));
    assert.equal((await post(d.at, { sealed: { to: n.address, model: 'muse', ...(await sealedTo(n)) }, pass: { ...passes[0], paid: true } })).status, 409, 'an answer that was given is not given again');
    n.how = 'off';
    await assert.rejects(once(), /did not answer|no node/);
    n.how = undefined as never;
    assert.equal(book.left(), 45, 'no answer, so none is gone');
  });

  it('answers AI tools with a key, several at once, and says so when it is used up', async () => {
    const n = await node('Attic Mac'), b = bank(), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined });
    const d = await open([n], { charge: b.charge, prepaid }), site = deskAt(d.at), get: Get = (u, i) => fetch(u, i), key = newKey(site.host, 50), shelf = new KeyShelf(null);
    const { passes } = await signedFor(key, site, (await keysAt(site, get))!, get, purseOf(Keypair.generate(), { most: 500_000n }).forOne());
    shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes: passes.slice(0, 4) });
    const at = await listen(paidRouter({ site, listedKey: chain([n]), get, models: async () => ['muse'], pass: new KeyBook(key, site, get, shelf), log: () => undefined }));
    const tool = () => fetch(`${at}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: QUESTION }] }) });
    assert.deepEqual((await Promise.all([tool(), tool(), tool(), tool()])).map((r) => r.status), [200, 200, 200, 200]);
    const no = await tool();
    assert.equal(no.status >= 400, true);
    assert.match(((await no.json()) as { error: { message: string } }).error.message, /the 50 answers of this key are used/);
    assert.equal(b.landed.size, 1);
  });

  it('is bought and looked after from a terminal', async () => {
    const b = bank(), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined }), d = await open([await node('Attic Mac')], { charge: b.charge, prepaid });
    const here = mkdtempSync(join(tmpdir(), 'orrery-key-home-')), wallet = Keypair.generate(), file = join(here, 'wallet.json');
    writeFileSync(file, JSON.stringify([...wallet.secretKey]), { mode: 0o600 });
    const run = (...args: string[]) => new Promise<{ code: number | null; out: string; err: string }>((done) => {
      const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url)), 'key', ...args], { env: { ...process.env, ORRERY_HOME: here } });
      let out = '', err = '';
      p.stdout.on('data', (c) => (out += c)); p.stderr.on('data', (c) => (err += c));
      p.on('close', (code) => done({ code, out, err }));
    });
    const [nobody, none, dear, odd] = await Promise.all([run(), run('buy', '50', '--at', d.at), run('buy', '50', '--at', d.at, '--pay', file, '--most', '0.4'), run('buy', '60', '--at', d.at, '--pay', file)]);
    assert.match(nobody.out, /no keys on this computer/);
    assert.match(none.err, /--pay takes the key file of the wallet that pays, and none was named/);
    assert.match(dear.err, /50 answers cost \$0\.50 at 127\.0\.0\.1:\d+, more than the \$0\.4 you allow/);
    assert.match(odd.err, /a key has 50, 250 or 1,000 answers/);
    assert.deepEqual([none.code, dear.code, odd.code, b.landed.size], [1, 1, 1, 0]);
    const bought = await run('buy', '50', '--at', d.at, '--pay', file, '--mint', MINT.toBase58(), '--rpc', 'http://127.0.0.1:1'), line = bought.out.trim();
    assert.equal(bought.code, 0, bought.err);
    assert.match(line, new RegExp(`^ork-50-[1-9A-HJ-NP-Za-km-z]{32,44}-127\\.0\\.0\\.1:${new URL(d.at).port}$`));
    assert.equal(bought.err.includes(line), false, 'only the line itself is on standard output, and nowhere else');
    assert.equal(b.landed.size, 1);
    // On another computer the line is enough, and nothing more is paid.
    const there = mkdtempSync(join(tmpdir(), 'orrery-key-there-')), list = await run();
    assert.match(list.out, /50 of 50 answers left/);
    const again = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url)), 'key', '--json'], { env: { ...process.env, ORRERY_HOME: there }, encoding: 'utf8' });
    assert.deepEqual(JSON.parse(again.stdout), []);
    const renewed = await run('buy', '--key', line, '--json');
    assert.equal(renewed.code, 0, renewed.err);
    const mark = markOf((await keysAt(deskAt(d.at), (u, i) => fetch(u, i)))!);
    assert.deepEqual(JSON.parse(renewed.out), { key: line, at: new URL(d.at).host, answers: 50, signedWith: mark });
    assert.equal(b.landed.size, 1);
    assert.ok(bought.err.includes(`It signed your answers with ${mark}, the same for everybody`));
  });

  it('is not paid for where it could not be kept, or could not say where it is good', async () => {
    const b = bank(), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined }), d = await open([await node('Attic Mac')], { charge: b.charge, prepaid });
    const here = mkdtempSync(join(tmpdir(), 'orrery-key-home-')), shut = mkdtempSync(join(tmpdir(), 'orrery-key-shut-')), broken = mkdtempSync(join(tmpdir(), 'orrery-key-broken-')), file = join(here, 'wallet.json');
    writeFileSync(file, JSON.stringify([...Keypair.generate().secretKey]), { mode: 0o600 });
    writeFileSync(join(broken, 'keys.json'), '{"half');
    chmodSync(shut, 0o500);
    const buy = (home: string, at: string) => new Promise<{ code: number | null; err: string }>((done) => {
      const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url)), 'key', 'buy', '50', '--at', at, '--pay', file, '--mint', MINT.toBase58(), '--rpc', 'http://127.0.0.1:1'], { env: { ...process.env, ORRERY_HOME: home } });
      let err = '';
      p.stderr.on('data', (c) => (err += c));
      p.on('close', (code) => done({ code, err }));
    });
    // A desk that answers under a folder of another site: a key could only name the site.
    const under = await listen(createServer(async (req, res) => { const r = await fetch(d.at + req.url!.replace('/shop', '')); res.writeHead(r.status, { 'content-type': 'application/json' }).end(await r.text()); }));
    const [folder, disk, file2] = await Promise.all([buy(here, `${under}/shop/api/try`), buy(shut, d.at), buy(broken, d.at)]);
    chmodSync(shut, 0o700);
    assert.match(folder.err, /Nothing was bought/);
    assert.match(disk.err, /cannot be written, and a key is written down before it is paid for\. Nothing was bought/);
    assert.match(file2.err, /is not whole any more/);
    assert.deepEqual([folder.code, disk.code, file2.code, b.landed.size, readFileSync(join(broken, 'keys.json'), 'utf8')], [1, 1, 1, 0, '{"half']);
  });

  it('counts a model that thought until its room was gone as one answer of a key, and asks nobody else with the next', async () => {
    const two = [await node('Attic Mac', { how: 'only thinks' }), await node('Cellar Box', { how: 'only thinks' })], asked = () => two[0].asked.length + two[1].asked.length, b = bank(), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined });
    const d = await open(two, { charge: b.charge, prepaid }), site = deskAt(d.at), get: Get = (u, i) => fetch(u, i), key = newKey(site.host, 50), shelf = new KeyShelf(null);
    const { passes } = await signedFor(key, site, (await keysAt(site, get))!, get, purseOf(Keypair.generate(), { most: 500_000n }).forOne());
    shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes });
    const book = new KeyBook(key, site, get, shelf);
    await assert.rejects(askSite({ site, question: QUESTION, listedKey: chain(two), get, pass: book }), /said nothing.*It counts as one answer of your key/);
    assert.deepEqual([book.left(), asked()], [49, 1]);
    const at = await listen(paidRouter({ site, listedKey: chain(two), get, models: async () => ['muse'], pass: book, log: () => undefined }));
    const r = await fetch(`${at}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'muse', messages: [{ role: 'user', content: QUESTION }] }) });
    assert.match(await r.text(), /It counts as one answer of your key|"finish_reason":"length"/);
    assert.deepEqual([book.left(), asked()], [48, 2]);
  });

  it('goes past an answer of a key another computer is asking with right now, and keeps it', async () => {
    const n = await node('Attic Mac'), b = bank(), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined });
    const d = await open([n], { charge: b.charge, prepaid }), site = deskAt(d.at), get: Get = (u, i) => fetch(u, i), key = newKey(site.host, 50), shelf = new KeyShelf(null);
    const { passes } = await signedFor(key, site, (await keysAt(site, get))!, get, purseOf(Keypair.generate(), { most: 500_000n }).forOne()), used = () => d.held.filter(Boolean).map((h) => (JSON.parse(h) as { pass?: { i: string } }).pass?.i).filter(Boolean);
    shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes });
    const book = new KeyBook(key, site, get, shelf), once = () => askSite({ site, question: QUESTION, listedKey: chain([n]), get, pass: book });
    for (const p of passes.slice(0, 2)) assert.equal(await prepaid.take({ ...p, paid: true } as never), true);
    assert.equal((await once()).answer, WORDS.join(''));
    assert.deepEqual([used(), book.left()], [passes.slice(0, 3).map((p) => p.i), 49]);
    for (const p of passes.slice(0, 2)) prepaid.back({ ...p, paid: true });
    await once();
    assert.deepEqual([used().at(-1), book.left()], [passes[0].i, 48], 'nobody answered with that one, so it is good again');
    // With nothing else left it says so, and lets go of none.
    shelf.keep(key, { line: keyLine(key), at: '2026-12-28T00:00:00.000Z', passes: [passes[1]] });
    await prepaid.take({ ...passes[1], paid: true } as never);
    await assert.rejects(once(), /all being asked for right now\. Try again in a moment/);
    assert.equal(book.left(), 1);
  });

  it('sells no key for a while to who sent payments that failed on Solana, since the desk paid their fee', async () => {
    const n = await node('Attic Mac'), b = bank({ fails: true }), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined });
    const d = await open([n], { charge: b.charge, prepaid }), site = deskAt(d.at), get: Get = (u, i) => fetch(u, i), buys = async () => signedFor(newKey(site.host, 50), site, (await keysAt(site, get))!, get, purseOf(Keypair.generate(), { most: 500_000n }).forOne());
    for (let i = 0; i < 2; i++) await assert.rejects(buys(), /The payment failed on Solana\. Buy it again with a new payment/);
    const looked = b.looked;
    await assert.rejects(buys(), /Payments from this address did not go through/);
    assert.equal(b.looked, looked);
    assert.equal(d.logged.filter((l) => /a payment for a key failed on Solana/.test(l)).length, 2);
  });

  it('names the models a key can be used with, and says it plainly of one that costs more', async () => {
    const n = await node('Attic Mac'), dear = await node('Cellar Box', { models: ['huge'], price: { input: 3_000_000, output: 90_000_000 } }), b = bank(), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined });
    const d = await open([n, dear], { charge: b.charge, prepaid }), site = deskAt(d.at), get: Get = (u, i) => fetch(u, i), key = newKey(site.host, 50);
    assert.deepEqual(((await (await fetch(`${d.at}/api/key`)).json()) as { models: string[] }).models, ['muse']);
    const { passes } = await signedFor(key, site, (await keysAt(site, get))!, get, purseOf(Keypair.generate(), { most: 500_000n }).forOne()), pass = { ...passes[0], paid: true };
    const r = await post(d.at, { sealed: { to: dear.address, model: 'huge', ...(await sealedTo(dear, 'huge')) }, pass });
    assert.match(await r.text(), /A long answer of this model costs more than is paid for one here\. Pick another model\./);
    assert.deepEqual([dear.asked.length, await prepaid.take(pass as never)], [0, true], 'and that answer is still on the key');
  });

  it('stops looking at numbers from one visitor who keeps sending used ones', async () => {
    const n = await node('Attic Mac'), b = bank(), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined });
    const d = await open([n], { charge: b.charge, prepaid }), site = deskAt(d.at), get: Get = (u, i) => fetch(u, i), key = newKey(site.host, 50);
    const { passes } = await signedFor(key, site, (await keysAt(site, get))!, get, purseOf(Keypair.generate(), { most: 500_000n }).forOne()), sealed = { to: n.address, model: 'muse', ...(await sealedTo(n)) };
    const looked: unknown[] = [], take = prepaid.take.bind(prepaid);
    prepaid.take = async (v) => { looked.push(v); return take(v); };
    const first = await post(d.at, { sealed, pass: { ...passes[0], paid: true } });
    assert.match(await first.text(), /"t":"paid"/);
    assert.equal(first.status, 200);
    const again = async (k: number) => (await Promise.all(Array.from({ length: k }, () => post(d.at, { sealed, pass: { ...passes[0], paid: true } })))).map((r) => r.status);
    const all: number[] = [];
    for (let i = 0; i < 20; i++) all.push(...(await again(10)));
    assert.deepEqual([...new Set(all)], [409]);
    const no = await post(d.at, { sealed, pass: { ...passes[1], paid: true } });
    assert.deepEqual([no.status, looked.length], [429, 201]);
    assert.match(await no.text(), /Too many used answers of keys from this address/);
    assert.equal(await prepaid.take({ ...passes[1], paid: true } as never), true, 'and the one it did not look at is still good');
  });

  it('shows on its page what a key costs, and starts selling only with --charge and a folder that stays', async () => {
    const n = await node('Attic Mac'), b = bank(), prepaid = new Prepaid({ secret: new Uint8Array(32).fill(3), dir: mkdtempSync(join(tmpdir(), 'orrery-keys-')), charge: b.charge, log: () => undefined }), d = await open([n], { charge: b.charge, prepaid }), without = await open([n], { charge: b.charge });
    assert.match(await (await fetch(d.at)).text(), /a key with 50 answers for \$0\.50, 250 answers for \$2\.50, 1,000 answers for \$10\.00/);
    assert.deepEqual(((await (await fetch(`${d.at}/api/try`)).json()) as { keys: unknown }).keys, [{ answers: 50, usd: '0.50' }, { answers: 250, usd: '2.50' }, { answers: 1_000, usd: '10.00' }]);
    assert.equal((await fetch(`${without.at}/api/key`)).status, 404);
    assert.doesNotMatch(await (await fetch(without.at)).text(), /key buy/);
    await assert.rejects(startDesk({ wallet: OWNER, home: tmpdir(), rpc: 'http://127.0.0.1:1', prepaid: true }), /--prepaid sells answers in advance at the price of --charge/);
  });

  it('does not start where it would lose money or charge the people it invites', async () => {
    const start = (more: object) => startDesk({ wallet: OWNER, home: '/nowhere', rpc: 'http://127.0.0.1:9', ...more });
    await assert.rejects(start({ charge: 0.002, perAnswer: 0.01 }), /may cost this desk up to \$0\.01, more than the \$0\.002 it would charge/);
    await assert.rejects(start({ charge: 0 }), /--charge is a number of dollars above 0/);
    await assert.rejects(start({ charge: 0.01, members: ['ana'] }), /--charge does not go with it/);
  });

  it('shows on its page how to pay from a terminal and from a program', async () => {
    const d = await open([await node('Attic Mac')], { charge: bank().charge }), html = await (await fetch(d.at)).text();
    assert.match(html, /An answer here costs \$0\.01/);
    assert.ok(html.includes(`ask --paid-by ${d.at} --pay your-wallet.json`), html);
    assert.doesNotMatch(html, /<orrery-ask>/);
  });
});

// `orrery desk --holders <token>`: a wallet shows once a day what it holds, and then questions come with passes that say a
// holder is asking and not which one (test/desk-holders.test.ts has the passes themselves).
describe('a desk for the holders of a token', () => {
  const TOKEN = Keypair.generate().publicKey.toBase58();
  const held = new Map<string, bigint>(), holder = (balance: bigint) => { const k = Keypair.generate(); held.set(k.publicKey.toBase58(), balance); return k; };
  const day = (o: { most?: number } = {}) => new HolderDay({ secret: new Uint8Array(32).fill(5), token: TOKEN, name: '$ORB', tiers: [{ bp: 100, asks: o.most ?? 3 }], standing: async (w) => ({ mint: TOKEN, balance: held.get(w.toBase58()) ?? 0n, supply: 10_000n }) });
  const signing = (k: Keypair) => ({ address: k.publicKey.toBase58(), sign: async (line: Uint8Array) => signerOf(k)(line) });
  const booked = async (at: string, k: Keypair) => { const b = new PassBook(at, null); b.keep((await takePasses(at, signing(k), (await holdersAt(at))!)) as Kept); return b; };
  const withPass = ask as unknown as (q: string, o: { desk: string; pass: PassBook }) => Promise<Reply>;

  it('answers a holder\u2019s page and a holder\u2019s terminal, pays for both, and never writes down whose question it was', async () => {
    const n = await node('Attic Mac'), d = await open([n], { holders: day() }), k = holder(100n), file = join(mkdtempSync(join(tmpdir(), 'orrery-pass-')), 'passes.json');
    const mine = (await holdingAt(deskAt(d.at), k, fetch as Get, file))!, signed = d.held.length;
    assert.deepEqual([mine.held.asks, mine.held.passes.length], [3, 3]);
    assert.equal((await withPass(QUESTION, { desk: d.at, pass: mine.book })).answer, WORDS.join(''));
    const r = await askSite({ site: deskAt(d.at), question: QUESTION, listedKey: chain([n]), get: fetch as Get, pass: mine.book });
    assert.equal(r.answer, WORDS.join(''));
    assert.equal(mine.book.held()!.passes.length, 1);
    // Kept for the next command, which signs nothing.
    assert.equal((await holdingAt(deskAt(d.at), null, fetch as Get, file))!.held.passes.length, 1);
    await until(() => n.paid === 60n);
    const asked = d.held.slice(signed).join('\n'), shown = d.held.slice(0, signed).join('\n'), address = k.publicKey.toBase58();
    assert.ok(shown.includes(address), 'the wallet was shown once');
    assert.ok(![asked, ...d.logged].join('\n').includes(address), 'and nothing that came with a question names it');
    const passes = [...asked.matchAll(/"pass":\{"i":"([^"]+)","o":"([^"]+)"\}/g)];
    assert.equal(passes.length, 2);
    for (const [, i, o] of passes) assert.ok(!shown.includes(i) && !shown.includes(o), 'nor is a pass anything the desk saw when it signed');
    assert.doesNotMatch([asked, ...d.logged].join('\n'), /zebra cake|the crumbs/i);
  });

  it('answers AI tools through one address, several at a time, and goes on with the wallet on the next day', async () => {
    let now = Date.parse('2026-12-25T10:00:00Z');
    const n = await node('Attic Mac'), k = holder(100n), file = join(mkdtempSync(join(tmpdir(), 'orrery-pass-')), 'passes.json');
    const clocked = new HolderDay({ secret: new Uint8Array(32).fill(5), token: TOKEN, name: '$ORB', tiers: [{ bp: 100, asks: 3 }], now: () => now, standing: async (w) => ({ mint: TOKEN, balance: held.get(w.toBase58()) ?? 0n, supply: 10_000n }) });
    const d = await open([n], { holders: clocked }), mine = (await holdingAt(deskAt(d.at), k, fetch as Get, file, () => now))!;
    const at = await listen(paidRouter({ site: deskAt(d.at), listedKey: chain([n]), get: fetch as Get, models: async () => ['muse'], pass: mine.pass, log: () => {} }));
    const chat = async () => { const r = await fetch(`${at}/v1/chat/completions`, { method: 'POST', body: JSON.stringify({ model: 'muse', messages: [{ role: 'user', content: QUESTION }] }) }); return [r.status, JSON.stringify(await r.json())] as const; };
    assert.deepEqual((await Promise.all([chat(), chat(), chat()])).map(([s]) => s), [200, 200, 200]);
    const shown = () => d.held.filter((x) => x.includes('"proof"')).length, before = shown(), [status, why] = await chat();
    assert.ok(status >= 400);
    assert.match(why, /3 questions a day from 1% of the supply of \$ORB/);
    assert.equal(shown(), before, 'the wallet is not shown again on the same day');
    now += 24 * 3_600_000;
    assert.deepEqual((await Promise.all([chat(), chat()])).map(([s]) => s), [200, 200]);
    assert.equal(shown(), before + 2, 'once on the next one: what it holds, and the list to sign');
    held.set(k.publicKey.toBase58(), 1n);
    now += 24 * 3_600_000;
    assert.match((await chat())[1], /this wallet holds 0\.0100% of the supply of \$ORB, and 127\.0\.0\.1:\d+ answers holders from 1%/);
  });

  it('answers a program with an AI SDK: its wallet is shown with the first request, once for all that come together', async () => {
    const n = await node('Attic Mac'), d = await open([n], { holders: day() }), k = holder(1n), file = join(mkdtempSync(join(tmpdir(), 'orrery-pass-')), 'passes.json');
    const sdk = () => fetchThrough({ site: deskAt(d.at), listedKey: chain([n]), get: fetch as Get, models: async () => ['muse'], model: 'auto', pass: passesFor(deskAt(d.at), k, fetch as Get, file), log: () => {} }), mine = sdk();
    const say = async (f = mine) => { const r = await f('https://api.openai.com/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: QUESTION }] }) }); return [r.status, JSON.stringify(await r.json())] as const; };
    const shown = () => d.held.filter((x) => x.includes('"proof"')).length;
    assert.equal(shown(), 0);
    const [status, why] = await say();
    assert.deepEqual([status, n.asked.length], [403, 0]);
    assert.match(why, /this wallet holds 0\.0100% of the supply of \$ORB, and 127\.0\.0\.1:\d+ answers holders from 1%/);
    held.set(k.publicKey.toBase58(), 100n);
    const before = shown(), two = await Promise.all([say(), say()]);
    assert.deepEqual(two.map(([s]) => s), [200, 200]);
    assert.equal(shown(), before + 2, 'what it holds, and the list to sign, for both');
    // The same program after a restart has what was left, and does not show the wallet for it.
    const later = sdk();
    assert.equal((await say(later))[0], 200);
    assert.equal(d.held.slice().reverse().find((x) => x.includes('"sealed"'))!.includes(k.publicKey.toBase58()), false);
    assert.match((await say(later))[1], /3 questions a day from 1% of the supply of \$ORB/);
    assert.equal(shown(), before + 2);
  });

  it('answers nobody else for free, and says how to ask', async () => {
    const n = await node('Attic Mac'), d = await open([n], { holders: day() }), small = holder(99n), file = join(mkdtempSync(join(tmpdir(), 'orrery-pass-')), 'passes.json');
    await assert.rejects(ask(QUESTION, { desk: d.at }), /This desk answers the people who hold its token: 3 questions a day from 1% of the supply of \$ORB/);
    await assert.rejects(askSite({ site: deskAt(d.at), question: QUESTION, listedKey: chain([n]), get: fetch as Get }), /3 questions a day from 1% of the supply of \$ORB\. .* --holder <keypair\.json> does both here/);
    await assert.rejects(holdingAt(deskAt(d.at), small, fetch as Get, file), /this wallet holds 0\.99\d*% of the supply of \$ORB, and 127\.0\.0\.1:\d+ answers holders from 1%/);
    const plainDesk = await open([n]);
    await assert.rejects(holdingAt(deskAt(plainDesk.at), small, fetch as Get, file), /has no questions for the holders of a token/);
    assert.equal((await fetch(`${plainDesk.at}/pass.js`)).status, 404);
    assert.deepEqual(n.asked, []);
  });

  it('takes a pass once, and gives it back when no answer came', async () => {
    const n = await node('Attic Mac', { how: 'off' }), d = await open([n], { holders: day() }), book = await booked(d.at, holder(100n)), before = book.held()!.passes.length;
    await assert.rejects(withPass(QUESTION, { desk: d.at, pass: book }));
    assert.equal(book.held()!.passes.length, before);
    n.how = 'answers';
    const pass = book.next()!, sent = d.held.length;
    assert.equal((await withPass(QUESTION, { desk: d.at, pass: book })).answer, WORDS.join(''));
    const again = JSON.parse(d.held.slice(sent).find((x) => x.includes('"pass"'))!) as unknown, r = await post(d.at, again);
    assert.deepEqual([r.status, ((await r.json()) as { error: string }).error], [409, 'That pass is used, or it is from another day.']);
    // Somebody whose list still has a used one goes on with the next.
    const stale = new PassBook(d.at, null);
    stale.keep({ ...book.held()!, passes: [pass, ...book.held()!.passes] });
    assert.equal((await withPass(QUESTION, { desk: d.at, pass: stale })).answer, WORDS.join(''));
    assert.equal(stale.held()!.passes.length, 1);
  });

  it('keeps to its owner\u2019s dollars for the day, and says before a wallet signs that they are used', async () => {
    const n = await node('Attic Mac'), d = await open([n], { holders: day(), perAnswer: 2_000n, perDay: 2_020n }), book = await booked(d.at, holder(100n));
    assert.equal((await holdersAt(d.at))!.left, true);
    await withPass(QUESTION, { desk: d.at, pass: book });
    await until(() => d.map.get(n.address)!.cumulative === 30n);
    d.map.get(n.address)!.cumulative = 1_990n;
    await assert.rejects(withPass(QUESTION, { desk: d.at, pass: book }), /as many answers as it does in a day/);
    assert.equal(book.held()!.passes.length, 2, 'the pass of the question that was not paid for is still good');
    assert.equal((await holdersAt(d.at))!.left, false);
    const sent = d.held.length;
    await assert.rejects(holdingAt(deskAt(d.at), holder(100n), fetch as Get, join(mkdtempSync(join(tmpdir(), 'orrery-pass-')), 'passes.json')), /has paid for as many answers as it does in a day\. Try again after 00:00 UTC/);
    assert.deepEqual(d.held.slice(sent), [''], 'and no wallet was shown to it');
  });

  it('answers everybody else for a price when it has one', async () => {
    const n = await node('Attic Mac'), amount = 10_000n, charge = { amount, take: () => 'unused', tag: async () => ({ x402Version: 2 }) } as unknown as Charge;
    const d = await open([n], { holders: day(), charge }), book = await booked(d.at, holder(100n));
    assert.equal((await withPass(QUESTION, { desk: d.at, pass: book })).answer, WORDS.join(''));
    await assert.rejects(ask(QUESTION, { desk: d.at }), /An answer here costs \$0\.01 in USDC on Solana/);
    const html = await (await fetch(d.at)).text();
    assert.match(html, /<orrery-ask holders><\/orrery-ask>/);
    assert.match(html, /For everybody else an answer costs \$0\.01/);
  });

  it('is asked by the websites its owner named, by its own page and by terminals', async () => {
    const n = await node('Attic Mac'), d = await open([n], { holders: day(), origins: ['https://cats.example'] });
    const from = (origin: string, method = 'GET') => fetch(`${d.at}/api/pass`, { method, headers: { origin } });
    assert.equal((await from('https://evil.example')).status, 403);
    const theirs = await from('https://cats.example');
    assert.deepEqual([theirs.status, theirs.headers.get('access-control-allow-origin')], [200, 'https://cats.example']);
    assert.equal((await from('https://cats.example', 'OPTIONS')).status, 204);
    assert.equal((await from('https://cats.example', 'DELETE')).status, 405);
    const script = await fetch(`${d.at}/pass.js`);
    assert.deepEqual([script.status, script.headers.get('access-control-allow-origin'), await script.text()], [200, '*', readFileSync(new URL('../src/desk/pass.js', import.meta.url), 'utf8')]);
    const html = await (await fetch(d.at)).text();
    assert.ok(html.includes(`This desk pays for the questions of people who hold the token <a href="https://solscan.io/token/${TOKEN}">${TOKEN}</a>. A wallet signs one line to show what it holds, and nothing moves.`), html);
    assert.match(html, /orrery-node ask --paid-by http:\/\/127\.0\.0\.1:\d+ --holder wallet\.json/);
  });

  it('reads nothing longer than one list of passes, and only so many signatures an hour from one address', async () => {
    const n = await node('Attic Mac'), d = await open([n], { holders: day() }), show = (body: string) => fetch(`${d.at}/api/pass`, { method: 'POST', body });
    assert.equal((await show(JSON.stringify({ list: ['A'.repeat(90_000)] }))).status, 413);
    const said: number[] = [];
    for (let i = 0; i < 26; i++) said.push((await show('{}')).status);
    assert.deepEqual([said.filter((x) => x === 400).length, said.filter((x) => x === 429).length, said.at(-1)], [24, 2, 429]);
  });
});

const PYTHON = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 8))']).status === 0);
describe('a question asked from Python, with the one file a desk serves', { skip: PYTHON ? false : 'no Python here' }, () => {
  const FILE = fileURLToPath(new URL('../src/desk/ask.py', import.meta.url)), here = mkdtempSync(join(tmpdir(), 'orrery-py-'));
  after(() => rmSync(here, { recursive: true, force: true }));
  /** The cryptography package is hidden, so what the file does without it is what is tested. `with` leaves it in. */
  const BARE = 'import sys; sys.dont_write_bytecode = True; sys.modules["cryptography"] = None; sys.path.insert(0, sys.argv[1]);', WITH = BARE.replace('sys.modules["cryptography"] = None; ', '');
  const run = (args: string[], stdin = '') => new Promise<{ code: number | null; out: string; err: string }>((done) => {
    const p = spawn(PYTHON!, args, { cwd: here, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' } });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => done({ code, out: out.replaceAll('\r\n', '\n'), err: err.replaceAll('\r\n', '\n') }));
    p.stdin.end(stdin);
  });
  const py = async (code: string, start = BARE) => {
    const r = await run(['-c', `${start}\nimport json, ask as A\nfrom ask import ask\n${code}`, join(FILE, '..')]);
    assert.equal(r.err, '');
    return JSON.parse(r.out) as Record<string, unknown>;
  };
  /** Solana, as far as this file reads it: one account's first 72 bytes. */
  const solana = async (nodes: Node[], o: { key?: Uint8Array; owner?: string; down?: boolean } = {}) => {
    const looked: string[] = [];
    const at = await listen(createServer(async (req, res) => {
      let body = '';
      for await (const c of req) body += c;
      const { method, params: [address, how] } = JSON.parse(body) as { method: string; params: [string, { commitment: string; dataSlice: { offset: number; length: number } }] };
      // Without `confirmed`, a node that listed itself seconds ago would read as one without a listing.
      assert.deepEqual([method, how.commitment, how.dataSlice], ['getAccountInfo', 'confirmed', { offset: 0, length: 72 }]);
      looked.push(address);
      if (o.down) return res.writeHead(429).end('Too many requests');
      const n = nodes.find((x) => x.address === address), data = n && Buffer.concat([ACCOUNT.Provider, OWNER.publicKey.toBytes(), o.key ?? n.key.publicKey.toBytes()]).toString('base64');
      res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { context: { slot: 1 }, value: data ? { data: [data, 'base64'], owner: o.owner ?? PROGRAM_ID, lamports: 1, executable: false } : null } }));
    }));
    return { at, looked };
  };
  const SAID = 'json.dumps({"text": a.text, "node": a.node, "outside": a.outside, "on_chain": a.on_chain, "cost": a.cost, "cut": a.cut, "dropped": a.dropped, "turns": a.conversation.turns, "heard": heard})';
  const askIt = (at: string, rpc: string, start?: string) => py(`heard = []\na = ask(${JSON.stringify(QUESTION)}, desk=${JSON.stringify(at)}, rpc=${JSON.stringify(rpc)}, on_text=heard.append)\nprint(${SAID})`, start);
  const refusal = async (code: string) => (await py(`try:\n  ${code}\n  print(json.dumps({"said": None}))\nexcept A.NoAnswer as e:\n  print(json.dumps({"said": str(e)}))`)).said;
  const q = JSON.stringify;

  it('seals, signs and opens the way the published examples say', async () => {
    const hex = (v: string) => `bytes.fromhex("${v}")`;
    const r = await py(`
key, nonce = ${hex('feffe9928665731c6d6a8f9467308308'.repeat(2))}, ${hex('cafebabefacedbaddecaf888')}
text = ${hex('d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b391aafd255')}
public, sig = ${hex('fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025')}, ${hex('6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a')}
box = A._Gcm(key).encrypt(nonce, text, None)
def opens(b):
    try: return A._Gcm(key).decrypt(nonce, b, None) == text
    except ValueError: return False
print(json.dumps({"library": A.LIBRARY, "shared": A._x25519(${hex('a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4')}, ${hex('e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c')}).hex(),
  "empty": A._Gcm(bytes(32)).encrypt(bytes(12), b"", None).hex(), "box": box.hex()[-32:], "opens": [opens(box), opens(box[:-1] + b"x"), opens(b"x" + box[1:]), opens(b"")],
  "signed": [A._signed(public, sig, b"\\xaf\\x82"), A._signed(public, sig, b"\\xaf\\x83"), A._signed(public, sig[:-1] + b"\\xff", b"\\xaf\\x82"), A._signed(b"\\xff" * 32, sig, b"\\xaf\\x82")]}))`);
    assert.deepEqual(r, {
      library: false, shared: 'c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552', empty: '530f8afbc74536b9a963b4f1c4cb738b', box: 'b094dac5d93471bdec1a502270e3cc6c',
      opens: [true, false, false, false], signed: [true, false, false, false],
    });
  });

  it('seals to a second key the way NIST does, to both keys of a node, and to one where there is one', async () => {
    const nist = JSON.parse(readFileSync(new URL('./fixtures/mlkem768.json', import.meta.url), 'utf8')) as { encapsulate: { dk: string; m: string; ct: string; key: string }[]; isKey: { ek: string; ok: boolean }[] };
    const cases = nist.encapsulate.map((c) => [Buffer.from(c.dk, 'base64').subarray(1152, 1152 + 1184).toString('base64'), c.m]);
    for (const start of [BARE, WITH]) {
      const r = await py(`
import base64, hashlib
raw = base64.b64decode
def takes(ek):
    try: return bool(A._encapsulate(raw(ek), bytes(32)))
    except ValueError: return False
sent = [A._encapsulate(raw(ek), raw(m)) for ek, m in json.loads(${q(JSON.stringify(cases))})]
print(json.dumps({"sent": [[hashlib.sha256(ct).hexdigest(), base64.b64encode(k).decode()] for ct, k in sent], "takes": [takes(ek) for ek in json.loads(${q(JSON.stringify(nist.isKey.map((k) => k.ek)))})], "short": takes("AAAA")}))`, start);
      assert.deepEqual(r, { sent: nist.encapsulate.map((c) => [c.ct, c.key]), takes: nist.isKey.map((k) => k.ok), short: false });
      for (const older of [false, true]) {
        const n = await node('Attic Mac', { older }), d = await open([n]), sol = await solana([n]);
        assert.equal((await askIt(d.at, sol.at, start)).text, WORDS.join(''));
        assert.equal(n.kems, older ? 0 : 1);
      }
    }
    // A second key that somebody else signed is passed over: the first one still seals.
    const n = await node('Attic Mac', { second: Keypair.generate() }), d = await open([n]), sol = await solana([n]);
    assert.equal((await askIt(d.at, sol.at)).text, WORDS.join(''));
    assert.equal(n.kems, 0);
  });

  it('is sealed on this computer to the key in the node\u2019s listing on Solana, and asks what the page\u2019s script asks', async () => {
    for (const start of [BARE, WITH]) {
      const n = await node('Attic Mac'), d = await open([n]), sol = await solana([n]);
      const { heard, ...said } = await askIt(d.at, sol.at, start);
      assert.deepEqual(said, { text: WORDS.join(''), node: 'Attic Mac', outside: true, on_chain: true, cost: '0.000030', cut: false, dropped: 0, turns: [[QUESTION, WORDS.join('')]] });
      assert.deepEqual([(heard as string[]).join(''), (heard as string[]).length > 1, sol.looked], [WORDS.join(''), true, [n.address]]);
      await ask(QUESTION, { desk: d.at });
      assert.deepEqual(asWritten(n.asked[0]), { ...(asWritten(n.asked[1]) as object), signed: true }, 'and for the signature, which a program can keep');
      assert.notEqual((n.asked[0] as { apart?: string }).apart, (n.asked[1] as { apart?: string }).apart, 'two askers under one wallet');
      const boxes = d.held.filter((h) => h.startsWith('{"sealed"')).map((h) => (JSON.parse(h) as { sealed: { box: string } }).sealed.box.length);
      assert.deepEqual(boxes, [charsOf(4_096), charsOf(4_096)]);
      assert.doesNotMatch([...d.held, ...d.logged].join('\n'), /zebra cake|my cats|the crumbs/i);
    }
  });

  it('sends nothing to a key that is not the node\u2019s own, or not the one Solana lists', async () => {
    const forged = await node('Barn PC', { how: 'signs with another key' }), n = await node('Attic Mac'), bad = await open([forged]), d = await open([n]);
    const asked = async (at: string, rpc: string) => refusal(`ask(${q(QUESTION)}, desk=${q(at)}, rpc=${q(rpc)})`);
    assert.equal(await asked(bad.at, (await solana([forged])).at), 'The key given for Barn PC is not signed by that computer, so nothing was sent to it.');
    assert.equal(await asked(d.at, (await solana([])).at), 'Attic Mac has no listing on Solana, so nothing was sent to it.');
    assert.equal(await asked(d.at, (await solana([n], { owner: OWNER.publicKey.toBase58() })).at), 'Attic Mac has no listing on Solana, so nothing was sent to it.');
    assert.equal(await asked(d.at, (await solana([n], { key: OWNER.publicKey.toBytes() })).at), 'The key given for Attic Mac is not the one in its listing on Solana, so nothing was sent to it.');
    assert.ok([...bad.held, ...d.held].every((h) => !h.includes('"box"')));
    assert.equal(n.asked.length + forged.asked.length, 0);
    // When Solana cannot be read, the answer says so.
    assert.equal((await askIt(d.at, (await solana([n], { down: true })).at)).on_chain, false);
  });

  it('goes to the next node when one does not answer, and shows nothing that broke off as an answer', async () => {
    const off = await node('Attic Mac', { how: 'off' }), good = await node('Cellar Box'), d = await open([off, good]), sol = await solana([off, good]);
    assert.equal((await askIt(d.at, sol.at)).node, 'Cellar Box');
    const two = await firstOff(), seen = await solana(two.nodes);
    await askIt(two.at, seen.at);
    assert.deepEqual(two.more(), [true, null], 'the desk is told when there is another computer to go to');
    await py(`c = A.OpenAI(desk=${q(two.at)}, rpc=${q(seen.at)}).chat.completions.create\nfor i in range(2): c(messages=[{"role": "user", "content": "Hello?"}])\nprint("{}")`);
    assert.deepEqual(two.more().slice(2), [true, null, null]);
    const short = await node('Attic Mac', { how: 'stops early' }), e = await open([short]);
    assert.match(String(await refusal(`ask(${q(QUESTION)}, desk=${q(e.at)}, rpc=${q((await solana([short])).at)})`)), /broke off/);
    assert.match(String(await refusal(`ask(${q(QUESTION)}, desk="http://127.0.0.1:9")`)), /^127\.0\.0\.1:9 cannot be reached: /);
    assert.equal(await refusal(`ask(${q(QUESTION)}, desk="http://desk.example.com")`), 'Questions go to a site over https.');
    assert.equal(await refusal(`ask("  ", desk=${q(d.at)})`), 'Ask something first.');
  });

  it('keeps a conversation with the computer that heard it, and says how to answer in every turn', async () => {
    const a = await node('Attic Mac'), b = await node('Barn PC'), d = await open([a, b]), sol = await solana([a, b]);
    const r = await py(`
a = ask(${q(QUESTION)}, desk=${q(d.at)}, rpc=${q(sol.at)}, instructions="Two sentences.")
b = ask("And the tall one?", desk=${q(d.at)}, rpc=${q(sol.at)}, instructions="Two sentences.", conversation=a.conversation)
b.conversation.turns[0] = ("m" * 3900, "yes")
c = ask("n" * 200, desk=${q(d.at)}, rpc=${q(sol.at)}, conversation=b.conversation)
print(json.dumps({"same": a.address == b.address == c.address, "turns": len(b.conversation.turns), "dropped": c.dropped, "kept": len(c.conversation.turns), "str": str(b)}))`);
    assert.deepEqual(r, { same: true, turns: 2, dropped: 1, kept: 2, str: WORDS.join('') });
    const [heard, other] = a.asked.length ? [a, b] : [b, a];
    assert.equal(other.asked.length, 0);
    assert.deepEqual(heard.asked[1].messages, [{ role: 'system', content: 'Two sentences.' }, { role: 'user', content: QUESTION }, { role: 'assistant', content: WORDS.join('') }, { role: 'user', content: 'And the tall one?' }]);
  });

  it('takes files along, up to the size the desk carries, and an invite where one is needed', async () => {
    const lease = `The caf\u00e9 lease. ${'The cellar flooded on a Tuesday. '.repeat(330)}`.trim(), n = await node('Attic Mac', { context: 32_768 }), sol = await solana([n]);
    writeFileSync(join(here, 'lease.txt'), `${lease}\n`);
    const d = await open([n], { longest: { question: 16_384, answer: 400 } }), small = await open([n]);
    const r = await run([FILE, 'What is wrong here?', 'lease.txt', '--desk', d.at, '--rpc', sol.at]), site = new URL(d.at).host;
    assert.deepEqual([r.code, r.out, r.err], [0, `${WORDS.join('')}\n`, `asking  Attic Mac, with muse\nsealed  on this computer, to the key in its listing on Solana\n\n\npaid    $0.000030 by ${site}, which carried a box it could not open\n`]);
    assert.equal(n.asked[0].messages[0].content, `What is wrong here?\n\n${lease}`);
    assert.deepEqual(d.held.map((h) => (JSON.parse(h) as { bytes?: number; sealed?: { box: string } })).map((h) => h.bytes ?? h.sealed!.box.length), [16_384, charsOf(16_384)]);
    const long = await run([FILE, 'What is wrong here?', 'lease.txt', '--desk', small.at, '--rpc', sol.at]);
    assert.deepEqual([long.code, long.out, long.err], [1, '', 'That question is too long to send from here. Shorten it and ask again.\n']);
    const gone = await run([FILE, 'What is wrong here?', 'gone.txt', '--desk', d.at]);
    assert.deepEqual([gone.code, /gone\.txt/.test(gone.err), /Traceback/.test(gone.err)], [1, true, false]);

    const wallet = Keypair.generate(), team = await open([n], { member: memberBy(wallet, ['ana']) }), at = q(team.at), rpc = q(sol.at);
    assert.match(String(await refusal(`ask("Hello?", desk=${at}, rpc=${rpc})`)), /answers the people its owner invited/);
    assert.equal((await py(`print(json.dumps({"text": ask("Hello?", desk=${at}, rpc=${rpc}, invite=${q(inviteFor(wallet, 'ana'))}).text}))`)).text, WORDS.join(''));
  });

  it('answers a program written for openai\u2019s client, which changes its import and the model\u2019s name', async () => {
    const n = await node('Attic Mac'), d = await open([n], { longest: { question: 16_384, answer: 900 } }), sol = await solana([n]);
    const r = await py(`
from ask import OpenAI
sent = []
class Web(A._Web):
    def post(self, url, data, headers, timeout, stream=True):
        sent.append([sorted(headers), (data or b"").decode()])
        return super().post(url, data, headers, timeout)
client = OpenAI(api_key="sk-from-before", desk=${q(d.at)}, rpc=${q(sol.at)}, session=Web(), timeout=30)
said = [{"role": "system", "content": "Two sentences."}, {"role": "user", "content": ${q(QUESTION)}}]
a = client.chat.completions.create(model="auto", messages=said, temperature=0.2, max_completion_tokens=50, user="ana@example.com", metadata={"who": "ana"}, seed=None)
with client.chat.completions.create(model="muse", messages=said, stream=True) as s:
    words = [p.choices[0].delta.content for p in s]
billed = list(client.chat.completions.create(model="muse", messages=said, stream=True, stream_options={"include_usage": True}))
print(json.dumps({"whole": a, "text": a.choices[0].message.content, "cost": a.usage.cost, "words": [w for w in words if w], "last": [billed[-1].choices, billed[-1].usage.total_tokens], "one": len({p.id for p in billed}),
  "models": [m.id for m in client.models.list().data], "dump": a.model_dump()["choices"][0]["finish_reason"], "headers": sorted({h for x, _ in sent for h in x}), "sent": "".join(b for _, b in sent)}))`);
    const { id, created, ...whole } = r.whole as Record<string, unknown>;
    assert.match(`${id} ${created}`, /^chatcmpl-[0-9a-f]{18} \d{10}$/);
    assert.deepEqual(whole, {
      object: 'chat.completion', model: 'muse', node: 'Attic Mac', address: n.address, outside: true, on_chain: true,
      choices: [{ index: 0, message: { role: 'assistant', content: WORDS.join('') }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 20, completion_tokens: 9, total_tokens: 29, cost: '0.000030' },
    });
    assert.deepEqual([r.text, r.cost, r.words, r.last, r.one, r.models, r.dump], [WORDS.join(''), '0.000030', WORDS, [[], 29], 1, ['muse'], 'stop']);
    // What the node reads is the chat and its settings: not who the program works for, nor a key it had before.
    assert.deepEqual(asWritten(n.asked[0]), { model: 'muse', stream: true, max_tokens: 50, temperature: 0.2, messages: [{ role: 'system', content: 'Two sentences.' }, { role: 'user', content: QUESTION }] });
    assert.equal(n.asked[1].max_tokens, 900);
    assert.deepEqual(r.headers, ['content-type', 'user-agent']);
    assert.doesNotMatch(`${r.sent}\n${d.held.join('\n')}\n${JSON.stringify(n.asked)}`, /sk-from-before|ana@|"who"/);
    assert.doesNotMatch(`${r.sent}\n${d.logged.join('\n')}`, /zebra cake|the crumbs|Two sentences/);
  });

  it('sends an agent to a computer whose model can use tools, and never says that it is one', async () => {
    const a = await node('Attic Mac', { how: 'cannot use tools' }), b = await node('Barn PC'), d = await open([a, b]), sol = await solana([a, b]);
    const one = (tools: string) => py(`
client = A.OpenAI(desk=${q(d.at)}, rpc=${q(sol.at)})
try:
    one = client.chat.completions.create(model="muse", messages=[{"role": "user", "content": ${q(QUESTION)}}]${tools}).choices[0]
    print(json.dumps(one.finish_reason))
except A.NoAnswer as e:
    print(json.dumps(str(e)))`);
    const TOOLS = ', tools=[{"type": "function", "function": {"name": "cats", "parameters": {"type": "object"}}}]';
    // Whichever is named first, a refusal is no fault of the node, and from then on the list says it.
    for (let i = 0; i < 3; i++) assert.equal(await one(TOOLS), 'tool_calls');
    assert.deepEqual([a.asked.length, b.asked.length], [0, 3]);
    (a.entry as { noTools?: string[] }).noTools = ['muse'];
    const list = (await (await post(d.at, { to: 'muse' })).json()) as { nodes: { name: string; tools?: boolean }[] };
    assert.deepEqual(list.nodes.map((n) => [n.name, n.tools]).sort(), [['Attic Mac', false], ['Barn PC', undefined]]);
    d.held.length = 0;
    assert.equal(await one(TOOLS), 'tool_calls');
    assert.equal(d.held.filter((h) => h.includes('"sealed"')).length, 1);
    assert.deepEqual(d.held.map((h) => JSON.parse(h) as object).map((h) => ('sealed' in h ? Object.keys(h) : h)), [{ to: 'muse' }, ['sealed']]);
    assert.equal(d.marks.some((m) => m.startsWith('fail') || m.startsWith('missed')), false);
    // A plain question still goes to the one that cannot use them; with no other computer up, the agent hears why.
    b.how = 'off';
    (b.entry as { upstream?: string }).upstream = 'down';
    assert.equal(await one(''), 'stop');
    assert.equal(a.asked.length, 1);
    assert.match(String(await one(TOOLS)), /^The computers that are up right now cannot let this model use tools\./);
    assert.equal(a.asked.length, 1);
  });

  it('puts a tool call together for such a program, and takes the whole chat back to the computer that made it', async () => {
    const a = await node('Attic Mac'), b = await node('Barn PC'), d = await open([a, b]), sol = await solana([a, b]);
    const r = await py(`
client = A.OpenAI(desk=${q(d.at)}, rpc=${q(sol.at)})
tools, said = [{"type": "function", "function": {"name": "cats", "parameters": {"type": "object"}}}], [{"role": "user", "content": ${q(QUESTION)}}]
one = client.chat.completions.create(model="muse", messages=said, tools=tools).choices[0]
said += [one.message, {"role": "tool", "tool_call_id": one.message.tool_calls[0].id, "content": "the grey one"}]
two = client.chat.completions.create(model="muse", messages=said, tools=tools)
print(json.dumps({"why": one.finish_reason, "color": json.loads(one.message.tool_calls[0].function.arguments)["color"], "then": two.choices[0].message.content}))`);
    assert.deepEqual(r, { why: 'tool_calls', color: 'grey', then: WORDS.join('') });
    const [heard, other] = a.asked.length ? [a, b] : [b, a];
    assert.deepEqual([heard.asked.length, other.asked.length], [2, 0]);
    assert.deepEqual(heard.asked[1].messages.slice(1), [{ role: 'assistant', content: WORDS[0], tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'cats', arguments: '{"color":"grey"}' } }] }, { role: 'tool', tool_call_id: 'call_1', content: 'the grey one' }]);
  });

  it('gives such a program the next computer\u2019s answer when a model only thought until its room was gone', async () => {
    const lost = await node('Attic Mac', { how: 'only thinks' }), good = await node('Cellar Box'), d = await open([lost, good]), sol = await solana([lost, good]);
    const client = `A.OpenAI(desk=${q(d.at)}, rpc=${q(sol.at)}).chat.completions.create`, hi = '[{"role": "user", "content": "Hello?"}]';
    const r = await py(`
a = ${client}(messages=${hi}, max_tokens=50)
b = [p.choices[0].delta.content for p in ${client}(messages=${hi}, stream=True) if p.choices and p.choices[0].delta.content]
print(json.dumps({"node": a.node, "text": a.choices[0].message.content, "why": a.choices[0].finish_reason, "streamed": b}))`);
    assert.deepEqual(r, { node: 'Cellar Box', text: WORDS.join(''), why: 'stop', streamed: WORDS });
    assert.ok(lost.asked.length >= 1 && good.asked.length === 2);
    // Named, or with nobody else to ask, a model that said nothing is handed over as it is, cut off.
    const one = await open([lost]), rpc = (await solana([lost])).at, way = `A.OpenAI(desk=${q(one.at)}, rpc=${q(rpc)}).chat.completions.create`;
    const cut = await py(`a = [${way}(messages=${hi}), ${client}(messages=${hi}, model="muse")]\nprint(json.dumps({"nodes": [x.node for x in a], "why": [x.choices[0].finish_reason for x in a], "text": [x.choices[0].message.content.strip() for x in a]}))`);
    assert.deepEqual(cut, { nodes: ['Attic Mac', 'Attic Mac'], why: ['length', 'length'], text: ['', ''] });
  });

  it('tells such a program in words why there is no answer, and sends nothing it would have to leave out', async () => {
    const off = await node('Attic Mac', { how: 'off' }), good = await node('Cellar Box'), d = await open([off, good]), sol = await solana([off, good]), hi = '[{"role": "user", "content": "Hello?"}]';
    const client = (at: string, rpc: string) => `A.OpenAI(desk=${q(at)}, rpc=${q(rpc)}).chat.completions.create`, here = client(d.at, sol.at);
    assert.equal((await py(`print(json.dumps({"node": ${here}(messages=${hi}).node}))`)).node, 'Cellar Box');
    const before = d.held.length;
    assert.equal(await refusal(`${here}(messages=${hi}, n=2)`), 'One answer at a time: leave n out and ask again for another.');
    assert.equal(await refusal(`${here}(messages=${hi}, extra_headers={"x-orrery-route": "privacy"})`), 'Only the chat itself goes into a sealed box: leave out extra_headers.');
    assert.equal(await refusal(`${here}(messages=[])`), 'Ask something first.');
    assert.equal(await refusal(`${here}(messages=[{"role": "user", "content": "m" * 70000}])`), 'That question is too long to send from here. Shorten it and ask again.');
    assert.equal(d.held.length, before);
    assert.equal(await refusal(`${here}(messages=${hi}, model="gpt-9")`), `${new URL(d.at).host}: No node serves that model for this desk right now. It answers with muse.`);
    const forged = await node('Barn PC', { how: 'signs with another key' }), bad = await open([forged]);
    assert.equal(await refusal(`${client(bad.at, (await solana([forged])).at)}(messages=${hi})`), 'The key given for Barn PC is not signed by that computer, so nothing was sent to it.');
    // An answer that breaks off is an error to a program, whether it came as a whole or in pieces, and never a short answer.
    const short = await node('Attic Mac', { how: 'stops early' }), e = await open([short]), way = client(e.at, (await solana([short])).at);
    assert.match(String(await refusal(`${way}(messages=${hi})`)), /broke off/);
    const said = await py(`
words = []
try:
    for p in ${way}(messages=${hi}, stream=True): words.append(p.choices[0].delta.content)
    words.append("the end")
except A.NoAnswer: words.append("broke off")
print(json.dumps({"words": words}))`);
    assert.deepEqual(said.words, [WORDS[0], 'broke off']);
  });

  it('answers a program built on asyncio, with everything else going on and many questions on their way at once', async () => {
    const n = await node('Attic Mac', { reads: 250 }), d = await open([n]), sol = await solana([n]);
    const r = await py(`
import asyncio
from ask import AsyncOpenAI
inside, send = [0, 0], A._Site.send
def counted(self, *a):
    inside[0] += 1
    inside[1] = max(inside)
    try: yield from send(self, *a)
    finally: inside[0] -= 1
A._Site.send = counted
async def main():
    ticks, going = [], True
    async def clock():
        while going:
            ticks.append(1)
            await asyncio.sleep(0.01)
    async with AsyncOpenAI(api_key="sk-from-before", desk=${q(d.at)}, rpc=${q(sol.at)}, timeout=30) as client:
        said = [{"role": "user", "content": ${q(QUESTION)}}]
        beside = asyncio.create_task(clock())
        whole = await asyncio.gather(*(client.chat.completions.create(model="auto", messages=said) for _ in range(6)))
        words = [p.choices[0].delta.content async for p in await client.chat.completions.create(model="muse", messages=said, stream=True)]
        async with await client.chat.completions.create(model="muse", messages=said, stream=True) as s:
            first = await s.__anext__()
            again = [p async for p in s]
        going = False
        await beside
        try: why = await client.chat.completions.create(messages=said, n=2)
        except A.NoAnswer as e: why = str(e)
        return {"texts": sorted({a.choices[0].message.content for a in whole}), "count": len(whole), "together": inside[1] > 2, "ticks": len(ticks) > 20, "words": [w for w in words if w], "first": first.choices[0].delta.content, "rest": len(again), "models": [m.id for m in (await client.models.list()).data], "why": why}
print(json.dumps(asyncio.run(main())))`);
    assert.deepEqual(r, { texts: [WORDS.join('')], count: 6, together: true, ticks: true, words: WORDS, first: WORDS[0], rest: WORDS.length, models: ['muse'], why: 'One answer at a time: leave n out and ask again for another.' });
    assert.equal(n.asked.length, 8);
  });

  it('takes what agent frameworks hand to openai\u2019s client, and seals only the chat', async () => {
    const n = await node('Attic Mac'), slow = await node('Barn PC', { reads: 3_000 }), d = await open([n]), late = await open([slow]), sol = await solana([n, slow]);
    const r = await py(`
import asyncio, sys, time, types
from ask import AsyncOpenAI, OpenAI
class Omit: pass
class NotGiven: pass
class Timeout: read = 30
said = [{"role": "user", "content": ${q(QUESTION)}}]
# What a framework passes on for each call: marks for what was not set, its own name, a timeout of its HTTP client.
theirs = dict(model="auto", messages=said, temperature=Omit(), tools=NotGiven(), n=Omit(), stream_options=Omit(), extra_query=None, extra_body={"seed": NotGiven()}, extra_headers={"User-Agent": "Agents/Python 0.30", "X-Stainless-Lang": "python"}, timeout=Timeout())
async def main():
    client = AsyncOpenAI(desk=${q(d.at)}, rpc=${q(sol.at)}, timeout=Timeout())
    raw = await client.chat.completions.with_raw_response.create(**theirs)
    began = time.time()
    try: slow = await AsyncOpenAI(desk=${q(late.at)}, rpc=${q(sol.at)}).chat.completions.create(messages=said, timeout=0.4)
    except A.NoAnswer: slow = time.time() - began < 2.5
    # Where a program has openai loaded, an answer is of openai's own class.
    class Theirs:
        @classmethod
        def construct(cls, **v):
            made = cls()
            made.__dict__.update(v)
            return made
    chat = types.ModuleType("openai.types.chat")
    chat.ChatCompletion, chat.ChatCompletionChunk = type("ChatCompletion", (Theirs,), {}), type("ChatCompletionChunk", (Theirs,), {})
    sys.modules["openai.types.chat"] = chat
    whole = await client.chat.completions.create(**theirs)
    pieces = [p async for p in await client.chat.completions.create(**dict(theirs, stream=True))]
    sync = OpenAI(desk=${q(d.at)}, rpc=${q(sol.at)}).chat.completions.with_raw_response.create(**theirs)
    return {"raw": raw.parse().choices[0].message.content, "headers": raw.headers, "slow": slow, "at": str(client.base_url), "whole": [type(whole).__name__, whole.node, whole.choices[0].message.content], "pieces": sorted({type(p).__name__ for p in pieces}), "sync": type(sync.parse()).__name__}
print(json.dumps(asyncio.run(main())))`);
    assert.deepEqual(r, { raw: WORDS.join(''), headers: {}, slow: true, at: `${d.at}/api/try`, whole: ['ChatCompletion', 'Attic Mac', WORDS.join('')], pieces: ['ChatCompletionChunk'], sync: 'ChatCompletion' });
    assert.equal(n.asked.length, 4);
    for (const asked of n.asked) assert.deepEqual(asWritten(asked), { model: 'muse', stream: true, max_tokens: 400, messages: [{ role: 'user', content: QUESTION }] });
    assert.doesNotMatch(d.held.join('\n'), /Agents|Stainless/i);
  });

  it('lets a program on asyncio stop in the middle: at once, with the connection closed and nothing left waiting', async () => {
    const n = await node('Attic Mac', { how: 'goes silent' }), d = await open([n]), sol = await solana([n]);
    const r = await py(`
import asyncio, threading, time
from ask import AsyncOpenAI
closed = []
class Reply(A._Reply):
    def close(self):
        closed.append(1)
        super().close()
A._Reply = Reply
async def main():
    client = AsyncOpenAI(desk=${q(d.at)}, rpc=${q(sol.at)}, timeout=3)
    s = await client.chat.completions.create(messages=[{"role": "user", "content": "Hello?"}], stream=True)
    first, before = await s.__anext__(), len(closed)
    began = time.time()
    try:
        await asyncio.wait_for(s.__anext__(), 0.2)
        late = "a piece"
    except asyncio.TimeoutError:
        late = "nothing"
    took, still = time.time() - began, len(closed) - before
    try: over = [p async for p in s]
    except A.NoAnswer: over = "broke off"
    return {"first": first.choices[0].delta.content, "late": late, "soon": took < 1, "still": still, "over": over, "closed": len(closed) - before}
said = asyncio.run(main())
print(json.dumps(said))`);
    assert.deepEqual(r, { first: WORDS[0], late: 'nothing', soon: true, still: 0, over: [], closed: 1 });
  });

  it('is broken between words in a terminal, the way orrery ask breaks it, and left as it is in a pipe', async () => {
    const said = 'The loop will attempt to access an index equal to the array length, causing an error when it reads the price of nothing.';
    const code = '```js\nfor (let i = 0; i <= items.length; i++) sum += items[i].price;\n  return  sum;\n```\nsix words that do not fit here';
    const texts = [said, code, 'one two\n\n- three  ', `see https://pages.example/${'a'.repeat(60)} now`, '\uc5f0\ubd09\uc744 \uc62c\ub824 \ub2ec\ub77c\uace0', '\u4f60\u597d\u4e16\u754c\u548c\u5e73, \u4f60\u597d', 'a \u{1f511} b '.repeat(9)];
    const cases = texts.flatMap((text) => [12, 40, 80].flatMap((columns) => [1, 3, 500].map((step) => ({ text, columns, step }))));
    const ours = cases.map(({ text, columns, step }) => { let out = ''; const page = byWords(columns, (s) => (out += s)), c = [...text]; for (let i = 0; i < c.length; i += step) page.add(c.slice(i, i + step).join('')); page.end(); return out; });
    const theirs = await py(`
said = []
for c in json.loads(${q(q(cases))}):
    out = []
    page = A._ByWords(c["columns"], out.append)
    for i in range(0, len(c["text"]), c["step"]): page.add(c["text"][i:i + c["step"]])
    page.end()
    said.append("".join(out))
print(json.dumps({"said": said}))`);
    assert.deepEqual(theirs.said, ours);
    const n = await node('Attic Mac'), d = await open([n]), sol = await solana([n]);
    const shown = await py(`
import contextlib, io, os
class Screen(io.StringIO):
    def isatty(self): return True
os.environ["COLUMNS"] = "14"
screen, beside = Screen(), io.StringIO()
with contextlib.redirect_stdout(screen), contextlib.redirect_stderr(beside): A.main([${q(QUESTION)}, "--desk", ${q(d.at)}, "--rpc", ${q(sol.at)}])
print(json.dumps({"lines": screen.getvalue().rstrip("\\n").split("\\n")}))`);
    const lines = shown.lines as string[];
    assert.ok(lines.length > 1 && lines.every((l) => l.length <= 14), lines.join('|'));
    assert.equal(lines.join(' ').replace(/ +/g, ' '), WORDS.join('').replace(/\s+/g, ' ').trim());
  });

  it('shows the bold words of an answer in bold in a terminal, the way orrery ask shows them', async () => {
    const texts = ['Two months.\n\n**Clause 32. LEAVING EARLY.**\n- **Fee**: $3,720 (**due now**), a **b**', '2**8 is 256 and 3**2 is 9', 'def f(*args, **kwargs) takes them\n**not closed\nnor ** this ** one', 'Write `**bold**` for bold', '```py\ng(**a, **b)\n**x**\n```\n**y**', '* one\n* *two*\n***\n****', '**', '*', `It says **${'word '.repeat(12)}end** here`, `**${'x'.repeat(300)}**`, '**\uc704\uc57d\uae08**\uc740 **\u4f60\u597d\u4e16\u754c** \u0001now\u0002'];
    const cases = texts.flatMap((text) => [30, 80].flatMap((columns) => [1, 3, 500].map((step) => ({ text, columns, step }))));
    const ours = cases.map(({ text, columns, step }) => { let out = ''; const page = forTerminal(columns, (s) => (out += s), true), c = [...text]; for (let i = 0; i < c.length; i += step) page.add(c.slice(i, i + step).join('')); page.end(); return out; });
    assert.ok(ours[0].includes('\u001b[1mFee\u001b[22m:'), ours[0]);
    const r = await py(`
import io, os
said = []
for c in json.loads(${q(q(cases))}):
    out = []
    page = A._ForTerminal(c["columns"], out.append)
    for i in range(0, len(c["text"]), c["step"]): page.add(c["text"][i:i + c["step"]])
    page.end()
    said.append("".join(out))
def wants(system, **env):
    for k in ("NO_COLOR", "TERM", "WT_SESSION"): os.environ.pop(k, None)
    os.environ.update(env)
    real, os.name = os.name, system
    try: return A._bold()
    finally: os.name = real
print(json.dumps({"said": said, "wants": [wants("posix"), wants("posix", NO_COLOR="1"), wants("posix", TERM="dumb"), wants("nt"), wants("nt", WT_SESSION="x")]}))`);
    assert.deepEqual(r.said, ours);
    assert.deepEqual(r.wants, [true, false, false, false, true]);
  });

  it('is served by each desk with its own address in it, and runs as it is sent', async () => {
    const n = await node('Attic Mac'), d = await open([n]), sol = await solana([n]), read = (at: string | URL) => readFileSync(at, 'utf8').replaceAll('\r\n', '\n'), file = read(FILE);
    const r = await fetch(`${d.at}/ask.py`), sent = (await r.text()).replaceAll('\r\n', '\n');
    assert.deepEqual([r.status, r.headers.get('content-type')], [200, 'text/plain; charset=utf-8']);
    assert.deepEqual(sent.split('\n').flatMap((l, i) => (l === file.split('\n')[i] ? [] : [l])), [`DESK = "${d.at}"`]);
    assert.equal((await run(['-', QUESTION, '--rpc', sol.at], sent)).out, `${WORDS.join('')}\n`);
    assert.match((await run([FILE, QUESTION])).err, /^Name the site that pays for the answer/);
    const abroad = await createDesk(tillOf([]).till, { origins: [], models: [], perVisitor: 1 }).handle(new Request('https://desk.example/ask.py'), '');
    assert.match(await abroad.text(), /^DESK = "desk\.example"\r?$/m);
    assert.ok(pythonFor(file, 'x"\nimport os$&').includes('\nDESK = "x\\"\\nimport os$&"\n'), 'and a name cannot become code');
    // orrerynode.com serves the same file.
    assert.equal(read(new URL('../../web/public/ask.py', import.meta.url)), pythonFor(file, 'orrerynode.com'));
  });
});

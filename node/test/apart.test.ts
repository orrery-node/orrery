// One wallet's request says nothing of another's: which model servers are told to keep prompts apart, and what an asker is
// told of the tokens a server had already read.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { after, alikeOf, Apart, askerOf, OneStore, ownCached, ownServer, partsOf, PIECE, plainUsage, ReadingTime, takesSalt, type Part } from '../src/provider/apart.ts';
import { readSse } from '../src/sse.ts';

const long = (n: number, c = 'lease ') => c.repeat(Math.ceil(n / c.length)).slice(0, n);

describe('which model servers can keep prompts apart', () => {
  it('knows vLLM and SGLang by what their own list says, and takes nobody else for one', () => {
    const list = (...owners: unknown[]) => ({ object: 'list', data: owners.map((owned_by, i) => ({ id: `m${i}`, owned_by })) });
    assert.ok(takesSalt(list('vllm')) && takesSalt(list('sglang', 'sglang')) && takesSalt(list('vLLM')));
    for (const l of [list('library'), list('llamacpp'), list('vllm', 'library'), list(undefined), list(), { data: 'vllm' }, null, undefined, 'vllm']) assert.equal(takesSalt(l), false, JSON.stringify(l));
  });
});

const say = (role: string, content: string): Part => ({ text: JSON.stringify({ role, content }), ...(role === 'assistant' ? { answer: true } : {}) });
const sent = (a: Apart, asker: string, model: string, parts: Part[]) => { const { share, keep } = a.look(asker, model, parts); keep(); return share; };
const size = (parts: Part[]) => parts.reduce((n, p) => n + p.text.length, 0);

describe('what an asker had sent here itself', () => {
  const doc = say('system', long(5 * PIECE)), ask = say('user', 'Can the landlord keep it?');
  it('is nothing the first time, all of it the second, and nothing for somebody else who sends the same', () => {
    const a = new Apart();
    assert.equal(sent(a, 'anna', 'm', [doc, ask]), 0);
    assert.equal(sent(a, 'anna', 'm', [doc, ask]), 1);
    assert.equal(sent(a, 'bo', 'm', [doc, ask]), 0);
    assert.equal(sent(a, 'anna', 'other-model', [doc, ask]), 0);
  });
  it('is the part before the first change, and never a piece only guessed at', () => {
    const a = new Apart(), later = say('user', 'And the fee?');
    sent(a, 'anna', 'm', [doc, ask]);
    assert.equal(sent(a, 'anna', 'm', [doc, later]), doc.text.length / size([doc, later]));
    // Somebody who has the blank form sends it, then the form filled in as they think another person did.
    const form = { text: long(3 * PIECE) }, guess = { text: `${form.text}Salary: 50,000` };
    sent(a, 'eve', 'm', [form]);
    sent(a, 'victim', 'm', [guess]);
    assert.equal(sent(a, 'eve', 'm', [guess]), form.text.length / guess.text.length);
  });
  it('holds the answer the model gave as well, so a talk goes on without a wait, and nothing after it that is new', () => {
    const a = new Apart(), said = say('assistant', long(3 * PIECE, 'It may not. ')), next = say('user', 'Why?');
    sent(a, 'anna', 'm', [doc, ask]);
    assert.equal(sent(a, 'anna', 'm', [doc, ask, said, next]), size([doc, ask, said]) / size([doc, ask, said, next]));
    assert.equal(sent(a, 'anna', 'm', [doc, ask, said, next]), 1);
    assert.equal(sent(a, 'eve', 'm', [doc, ask, said, next]), 0, 'an answer put first by somebody who sent none of it');
    assert.equal(sent(a, 'eve', 'm', [said]), 0);
  });
  it('is not found again after a change in the middle, though the rest is the same', () => {
    const a = new Apart(), tail = say('user', long(2 * PIECE, 'tail '));
    sent(a, 'anna', 'm', [say('system', 'one'), tail]);
    assert.equal(sent(a, 'anna', 'm', [say('system', 'two'), tail]), 0);
  });
  it('does not hold a prompt that was sent and taken back', () => {
    const a = new Apart();
    a.look('eve', 'm', [doc, ask]);
    assert.equal(sent(a, 'eve', 'm', [doc, ask]), 0);
  });
  it('keeps no more than so many, the newest, and keeps no text', () => {
    const a = new Apart(), first = { text: 'first words' };
    sent(a, 'anna', 'm', [first]);
    for (let i = 0; i < 60; i++) sent(a, 'bo', 'm', [{ text: long(1_000 * PIECE, `${i} `) }]);
    assert.ok(a.size <= 50_000 && a.size > 40_000, `${a.size}`);
    assert.equal(sent(a, 'anna', 'm', [first]), 0);
    assert.ok(!JSON.stringify([...(a as unknown as { seen: Set<string> }).seen].slice(-5)).includes('words'));
  });
  it('has what an app says to everybody in it once anybody who asks through that app has sent it, and nothing else of theirs', () => {
    const a = new Apart(), rules = say('system', long(3 * PIECE, 'house rules ')), hers = say('user', long(2 * PIECE, 'my salary ')), next = say('user', 'Hello');
    const common = (...rest: Part[]) => [{ ...rules, app: true }, ...rest], ask = (who: string, parts: Part[], channel = 'shop') => { const { share, keep } = a.look(`${channel}/${who}`, 'm', parts, channel); keep(); return share; };
    assert.equal(ask('anna', common(hers)), 0);
    assert.equal(ask('bo', common(next)), rules.text.length / size([rules, next]), 'the app\u2019s own lines are read already');
    assert.equal(ask('eve', common(hers)), rules.text.length / size([rules, hers]), 'a right guess of what Anna wrote is new here');
    assert.equal(ask('anna', common(hers)), 1);
    // Somebody who calls more than the app's lines common finds nothing that others did not call common as well.
    assert.equal(ask('eve2', [{ ...rules, app: true }, { ...hers, app: true }]), rules.text.length / size([rules, hers]));
    assert.equal(ask('eve3', [{ ...hers, app: true }]), 0);
    // Without the mark the same lines are one asker's own, and another wallet's app has its own.
    assert.equal(ask('cy', [rules, next]), 0);
    assert.equal(ask('bo', common(next), 'other shop'), 0);
  });
  it('does not take a greeting for an answer the model gave, when only the app has spoken', () => {
    const a = new Apart(), rules = { ...say('system', long(2 * PIECE)), app: true }, hello = say('assistant', 'Good morning, Anna Kowalska. How can I help?');
    a.look('shop/anna', 'm', [rules, hello, say('user', 'Hi')], 'shop').keep();
    assert.equal(a.look('shop/eve', 'm', [rules, hello], 'shop').share, rules.text.length / size([rules, hello]));
    assert.equal(a.look('shop/eve', 'm', [{ ...say('assistant', 'Hello Anna'), app: true }], 'shop').share, 0);
  });
  it('goes by `alike` beside `apart`, a whole number of messages, and by nothing without `apart`', () => {
    assert.deepEqual([alikeOf({ apart: 'k', alike: 1 }), alikeOf({ apart: 'k', alike: 3 })], [1, 3]);
    for (const alike of [0, -1, 1.5, '1', true, null, NaN, Infinity, undefined]) assert.equal(alikeOf({ apart: 'k', alike }), 0, String(alike));
    assert.equal(alikeOf({ alike: 1 }), 0);
    const m = [{ role: 'system', content: 's' }, { role: 'user', content: 'q' }];
    assert.deepEqual(partsOf({ messages: m, tools: [1], apart: 'k', alike: 1 }).map((p) => !!p.app), [true, true, false]);
    assert.deepEqual(partsOf({ messages: m, tools: [1], alike: 1 }).map((p) => !!p.app), [false, false, false]);
    assert.deepEqual(partsOf({ messages: m, apart: 'k', alike: 99 }).map((p) => !!p.app), [true, true]);
  });
  it('is each person\u2019s own under one wallet, where a client says which of them is asking', () => {
    assert.equal(askerOf('Ch4n', {}), 'Ch4n');
    assert.equal(askerOf('Ch4n', { apart: 'k1' }), 'Ch4n/k1');
    for (const apart of ['', 7, null, { a: 1 }]) assert.equal(askerOf('Ch4n', { apart }), 'Ch4n');
    assert.ok(askerOf('Ch4n', { apart: 'x'.repeat(9_000) }).length < 80);
  });
});

describe('how long a prompt nobody had sent takes', () => {
  // The first word of a prompt of so many tokens on a real server with no graphics card: 6 to 8 ms a token at a thousand
  // tokens, 9 to 11 at three thousand, and a tenth of a second at least.
  const real = (tokens: number, slow = 0) => 100 + tokens * (6.5 + tokens / 1_000 + slow);
  it('is on the slow side of what prompts of that length took, once three have been read', () => {
    const t = new ReadingTime();
    assert.equal(t.for('m', 1_000), 0);
    for (const slow of [0, 0.4, 0.8, 1.2, 1.6]) t.note('m', 1_000, real(1_000, slow));
    assert.ok(t.for('m', 1_000) >= real(1_000, 1.2) && t.for('m', 1_000) <= real(1_000, 1.6) + 1, `${t.for('m', 1_000)}`);
    assert.equal(t.for('another', 1_000), 0);
  });
  it('is never far past what was seen when only short ones have been read, and no longer than the fastest allow', () => {
    const t = new ReadingTime();
    for (let i = 0; i < 9; i++) t.note('m', 20, 150);
    assert.ok(t.for('m', 3_000) <= 600, `${t.for('m', 3_000)}`);
    t.note('m', 3_000, 3_100);
    t.note('m', 2_900, 3_000);
    t.note('m', 60, 160);
    assert.ok(t.for('m', 3_000) < 3_200, 'two long ones say more than ten short ones');
  });
  it('leaves out the ones read while the server did something else, while there are others', () => {
    const t = new ReadingTime();
    for (let i = 0; i < 3; i++) t.note('m', 1_000, 1_000);
    for (let i = 0; i < 20; i++) t.note('m', 1_000, 9_000, false);
    assert.equal(t.for('m', 1_000), 1_000);
  });
});

describe('which model servers are the operator\u2019s own', () => {
  it('is one on this computer or its network, and never a service elsewhere', () => {
    for (const u of ['http://127.0.0.1:11434/v1', 'http://localhost:8000/v1', 'http://192.168.0.20:8080/v1', 'http://10.0.0.4:8000/v1']) assert.ok(ownServer(u), u);
    for (const u of ['https://openrouter.ai/api/v1', 'https://api.together.xyz/v1']) assert.ok(!ownServer(u), u);
  });
});

describe('one store of prompts for everybody', () => {
  const body = (text: string) => ({ messages: [{ role: 'user', content: text }] }), here = () => false;
  // A server that reads a millisecond a token and knows again whatever it has read.
  const server = () => {
    const known = new Set<string>();
    return async (text: string, tokens: number) => {
      const cached = known.has(text) ? tokens - 1 : 0;
      known.add(text);
      await new Promise((go) => setTimeout(go, 5 + tokens - cached));
      return { prompt_tokens: tokens, completion_tokens: 4, prompt_tokens_details: { cached_tokens: cached } };
    };
  };
  const asks = async (store: OneStore, model: ReturnType<typeof server>, asker: string, text: string, gone = here) => {
    const t0 = performance.now(), turn = store.turn(asker, 'm', body(text), 200, 5_000), u = await model(text, 200), seen = await turn.firstWord(gone), ms = performance.now() - t0;
    if (seen) turn.read(u);
    turn.close();
    return { ms, seen, share: turn.share };
  };
  it('answers a right guess no sooner than a wrong one, and what the asker sent itself at once', async () => {
    const store = new OneStore(), model = server();
    for (const w of ['a', 'b', 'c', 'd']) await asks(store, model, 'others', w);
    await asks(store, model, 'victim', 'secret');
    // Three strangers, each with a right guess and a wrong one. A busy computer only ever makes an answer later, so the
    // soonest of each are compared, and no right guess may come sooner than a prompt that is read whole.
    const right: number[] = [], wrong: number[] = [], own: number[] = [];
    for (const eve of ['eve', 'mallory', 'trudy']) {
      right.push((await asks(store, model, eve, 'secret')).ms);
      wrong.push((await asks(store, model, eve, `nobody said this to ${eve}`)).ms);
      const mine = await asks(store, model, 'victim', 'secret');
      assert.equal(mine.share, 1);
      own.push(mine.ms);
    }
    assert.ok(Math.min(...right) > 180 && Math.abs(Math.min(...right) - Math.min(...wrong)) < 60, `right ${right}, wrong ${wrong}`);
    assert.ok(Math.min(...own) < 100, `${own}`);
  });
  it('says no more to somebody who leaves early and asks again', async () => {
    const store = new OneStore(), model = server();
    for (const w of ['a', 'b', 'c', 'd']) await asks(store, model, 'others', w);
    await asks(store, model, 'victim', 'secret');
    const left = await asks(store, model, 'eve', 'secret', () => true), again = await asks(store, model, 'eve', 'secret');
    assert.equal(left.seen, false);
    assert.ok(again.ms > 180, `${again.ms}`);
  });
  it('waits no longer than it is told to', async () => {
    const store = new OneStore();
    for (let i = 0; i < 3; i++) { const t = store.turn('o', 'm', body(`${i}`), 200, 0); await new Promise((go) => setTimeout(go, 60)); await t.firstWord(here); t.read({ prompt_tokens: 200 }); t.close(); }
    const t0 = performance.now(), turn = store.turn('eve', 'm', body('x'), 200, 10);
    await turn.firstWord(here);
    assert.ok(performance.now() - t0 < 50);
  });
});

describe('the rest of a stream', () => {
  const three = async function* () { yield 1; yield 2; yield 3; };
  const all = async (it: AsyncIterable<number>) => { const out: number[] = []; for await (const n of it) out.push(n); return out; };
  it('begins with the piece already read', async () => {
    const it2 = three()[Symbol.asyncIterator]();
    assert.deepEqual(await all(after(await it2.next(), it2)), [1, 2, 3]);
    assert.deepEqual(await all(after(null, three())), [1, 2, 3]);
    assert.deepEqual(await all(after({ done: true, value: undefined as never }, three())), []);
  });
  it('is closed at the model server when whoever asked has left before the first word', async () => {
    let closed = 0;
    const body = new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(new TextEncoder().encode('data: {"a":1}\n\ndata: {"a":2}\n\n')), cancel: () => void (closed += 1) });
    const events = readSse(body)[Symbol.asyncIterator]();
    assert.equal((await events.next()).value?.data, '{"a":1}');
    await events.return(undefined);
    assert.equal(closed, 1);
    assert.match(readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8'), /turn\.firstWord\(\(\) => res\.destroyed \|\| res\.writableEnded\)\)\) return void events\.return\(undefined\)/);
  });
});

describe('what an asker is told', () => {
  const said = { prompt_tokens: 2_000, completion_tokens: 40, total_tokens: 2_040, prompt_tokens_details: { cached_tokens: 1_984, audio_tokens: 0 }, completion_tokens_details: { reasoning_tokens: 12 }, cost: 0.00012, cost_details: { cache_discount: 0.00009 }, prompt_cache_hit_tokens: 1_984 };
  it('is the server\u2019s count where it kept wallets apart, nothing where it could not, and its own share where a cached price is listed', () => {
    assert.equal(ownCached(said, { salted: true, share: null }), 1_984);
    assert.equal(ownCached(said, { salted: false, share: null }), 0);
    assert.equal(ownCached(said, { salted: false, share: 0 }), 0);
    assert.equal(ownCached(said, { salted: false, share: 0.25 }), 500);
    assert.equal(ownCached(said, { salted: false, share: 1 }), 1_984);
    for (const u of [null, {}, { prompt_tokens: 10, prompt_tokens_details: null }, { prompt_tokens: 10, prompt_tokens_details: { cached_tokens: -5 } }]) assert.equal(ownCached(u, { salted: true, share: null }), 0);
  });
  it('is the fields every client reads and nothing else the server adds', () => {
    assert.deepEqual(plainUsage(said, 0), { prompt_tokens: 2_000, completion_tokens: 40, total_tokens: 2_040, completion_tokens_details: { reasoning_tokens: 12 } });
    assert.deepEqual(plainUsage({ prompt_tokens: 5, completion_tokens: 2 }, 3), { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7, prompt_tokens_details: { cached_tokens: 3 } });
  });
  it('reads a prompt in the order a model server does', () => {
    assert.deepEqual(partsOf({ messages: [{ role: 'user', content: 'hi' }] }), [{ text: '{"role":"user","content":"hi"}' }]);
    assert.deepEqual(partsOf({ tools: [{ a: 1 }], messages: [{ role: 'assistant', content: 'yes' }] }), [{ text: '[{"a":1}]' }, { text: '{"role":"assistant","content":"yes"}', answer: true }]);
    assert.deepEqual(partsOf({}), []);
  });
});

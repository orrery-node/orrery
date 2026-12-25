import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StandInEnclave } from '../devtools/stand-in-enclave.ts';
import { checkManifest, type Manifest, type ModelOffer } from '../src/manifest.ts';
import { boxInputTokens } from '../src/pricing.ts';
import { readProviderConfig } from '../src/provider/config-file.ts';
import { behindLine } from '../src/provider/enclave-line.ts';
import { DAY_MS, enclaveRefusal, LeftOpen } from '../src/provider/enclave-relay.ts';
import { EnclaveSource, readUsage, type EnclaveAnswer } from '../src/provider/enclave-source.ts';
import { behindEntry, EnclavedAnswer, NotSoldHere, paidExtra, sealedReason, sealQuestion, sellsFrom, type Boxed } from '../src/router/behind.ts';
import type { ProviderEntry } from '../src/router/registry.ts';
import { checkEvidence, type EnclavedVerdict } from '../src/tee/enclaved.ts';

const sold = { id: 'glm-5.3', price: { input: 2, output: 6 }, context: 128_000, maxOutput: 4_096 };
const secret = 'the merger closes on the ninth of March';
const body = { model: 'glm-5.3:private', messages: [{ role: 'user', content: `Is this wise? ${secret}` }], max_tokens: 64 };
const enclave = new StandInEnclave();
const source = (more: object = {}) => new EnclaveSource({ by: 'tinfoil', models: [{ ...sold, enclaveModel: 'glm-5-3' }], baseUrl: enclave.url, records: enclave.url, standIn: enclave.standIn, ...more }, enclave.apiKey);
const sizes = (frames: string[]) => { const all = Buffer.concat(frames.slice(1).map((f) => Buffer.from((JSON.parse(f) as { enclaved: { data: string } }).enclaved.data, 'base64'))), out: number[] = []; for (let at = 0; at < all.length;) { const n = all.readUInt32BE(at); out.push(n); at += 4 + n; } return out; };
const text = (chunks: string[]) => chunks.map((c) => (JSON.parse(c) as { choices: { delta?: { content?: string } }[] }).choices[0]?.delta?.content ?? '').join('');

/** Seals a question the way the router does and carries it the way the node does: what came back, and each frame of it. */
async function carry(s: EnclaveSource, b: Record<string, unknown> = body, key = enclave.key.publicKey, wordByWord = false): Promise<{ boxed: Boxed; answer: EnclaveAnswer; frames: string[] }> {
  const boxed = sealQuestion(s.offers[0], key, b, wordByWord);
  const answer = await s.ask({ model: 'glm-5.3', enc: boxed.outer.enc, box: Buffer.from(boxed.outer.box, 'base64'), maxOut: 64, signal: AbortSignal.timeout(5_000) });
  const frames: string[] = [];
  if (answer.status === 200 && answer.nonce) {
    frames.push(JSON.stringify({ enclaved: { nonce: answer.nonce } }));
    for await (const p of answer.body) frames.push(JSON.stringify({ enclaved: { data: Buffer.from(p).toString('base64') } }));
  }
  return { boxed, answer, frames };
}
const open = (boxed: Boxed, frames: string[]) => {
  const o = new EnclavedAnswer(boxed.ask, 'glm-5.3', !!boxed.outer.whole), out = frames.flatMap((f) => o.push(f));
  out.push(...o.end());
  return { out, usage: o.usage };
};

before(() => enclave.listen());
after(() => enclave.close());
beforeEach(() => {
  enclave.asked.length = 0;
  enclave.reads.clear();
  enclave.say = () => ({ text: 'Sealed all the way.' });
});

describe('the papers a node passes on', () => {
  it('are the enclave’s own, and a router that accepts stand-ins finds the key and the release in them', async () => {
    const papers = await source().evidence();
    const v = checkEvidence(JSON.parse(JSON.stringify(papers)), { allowDev: true });
    assert.equal(v.ok, true, v.reason);
    assert.deepEqual(v.key, enclave.key.publicKey);
    assert.equal(v.build!.tag, 'v9.0.0');
    assert.equal(v.standIn, true);
  });
  it('of a stand-in are refused by a router that was not told to accept one', async () => {
    const v = checkEvidence(await source().evidence(), {});
    assert.equal(v.ok, false);
    assert.equal(v.key, null);
  });
  it('are read again at most once a minute, and the record and the chip’s certificate once each', async () => {
    const s = source();
    for (let i = 0; i < 5; i += 1) await s.evidence();
    assert.equal(enclave.reads.get('/.well-known/tinfoil-attestation'), 2);
    await s.evidence(true);
    assert.equal(enclave.reads.get('/.well-known/tinfoil-attestation'), 3);
    assert.equal(enclave.reads.get('/repos/tinfoilsh/confidential-model-router/releases'), 1);
  });
  it('name the new key after the enclave starts again, and the new release after it is updated', async () => {
    const s = source(), first = checkEvidence(await s.evidence(), { allowDev: true });
    enclave.restart();
    const again = checkEvidence(await s.evidence(true), { allowDev: true });
    assert.equal(again.ok, true, again.reason);
    assert.notDeepEqual(again.key, first.key);
    enclave.update('v9.0.1');
    const updated = checkEvidence(await s.evidence(true), { allowDev: true });
    assert.equal(updated.ok, true, updated.reason);
    assert.equal(updated.build!.tag, 'v9.0.1');
    assert.notEqual(updated.image, first.image);
  });
  it('asked for while they are being read again are the new ones', async () => {
    const s = source();
    await s.evidence();
    enclave.restart();
    const reading = s.evidence(true), joined = await s.evidence();
    assert.deepEqual(checkEvidence(joined, { allowDev: true }).key, enclave.key.publicKey);
    assert.equal(joined, await reading);
  });
  it('are not passed on for an image nobody published, and the node says which', async () => {
    const other = new StandInEnclave();
    await other.listen();
    try {
      other.update('v9.9.9', false);
      const s = new EnclaveSource({ by: 'tinfoil', models: [{ ...sold, enclaveModel: 'glm-5-3' }], baseUrl: other.url, records: other.url }, 'k');
      await assert.rejects(s.evidence(), /none of the last 20 releases of tinfoilsh\/confidential-model-router built the image Tinfoil runs now/);
      assert.equal(await s.up(), false);
      assert.match(s.problem ?? '', /none of the last/);
    } finally {
      other.close();
    }
  });
  it('are asked for again seconds after a read that failed, then less and less often, and no release’s record is read twice', async () => {
    const other = new StandInEnclave();
    await other.listen();
    try {
      let now = 1_000_000;
      const s = new EnclaveSource({ by: 'tinfoil', models: [{ ...sold, enclaveModel: 'glm-5-3' }], baseUrl: other.url, records: other.url }, 'k', () => now);
      const list = '/repos/tinfoilsh/confidential-model-router/releases', reads = () => other.reads.get(list) ?? 0;
      const records = () => [...other.reads].filter(([path]) => path.includes('/attestations/')).reduce((n, [, times]) => n + times, 0);
      assert.equal(await s.up(), true);
      assert.deepEqual([reads(), records()], [1, 1]);
      // The enclave moves to an image before its record is out: a router shows the node its papers are old.
      other.update('v9.0.1', false);
      // Routers and the node itself ask at once. GitHub is asked once, and the next try is no further off for it.
      for (let i = 0; i < 6; i += 1) await assert.rejects(s.evidence(true), /none of the last/);
      assert.equal(await s.up(), false);
      assert.equal(reads(), 2);
      now += 4_900;
      assert.equal(await s.up(), false);
      assert.equal(reads(), 2);
      now += 200;
      assert.equal(await s.up(), false);
      assert.equal(reads(), 3);
      now += 60_000;
      assert.equal(await s.up(), false);
      assert.equal(reads(), 4);
      now += 32_000;
      assert.equal(await s.up(), false);
      assert.equal(reads(), 4, 'after a minute of it, half a minute apart');
      now += 1_000;
      assert.equal(await s.up(), false);
      assert.deepEqual([reads(), records()], [5, 1]);
      // Published, and the node sells again at its next try.
      other.release('v9.0.1', other.image);
      now += 60_000;
      assert.equal(await s.up(), true);
      assert.equal(s.problem, null);
      assert.deepEqual([reads(), records()], [6, 2]);
      now += 30_000;
      await s.evidence();
      assert.equal(reads(), 6);
    } finally {
      other.close();
    }
  });
  it('are sold on five seconds after the record is out, however many asked in between', async () => {
    const other = new StandInEnclave();
    await other.listen();
    try {
      let now = 1_000_000;
      const s = new EnclaveSource({ by: 'tinfoil', models: [{ ...sold, enclaveModel: 'glm-5-3' }], baseUrl: other.url, records: other.url }, 'k', () => now);
      assert.equal(await s.up(), true);
      other.update('v9.0.1', false);
      for (let i = 0; i < 8; i += 1, now += 100) await assert.rejects(s.evidence(true), /none of the last/);
      other.release('v9.0.1', other.image);
      now += 5_000;
      assert.equal(await s.up(), true);
    } finally {
      other.close();
    }
  });
  it('leave GitHub most of the sixty questions an hour it answers, while an image stays unknown to it', async () => {
    const other = new StandInEnclave();
    await other.listen();
    try {
      let now = 1_000_000;
      const s = new EnclaveSource({ by: 'tinfoil', models: [{ ...sold, enclaveModel: 'glm-5-3' }], baseUrl: other.url, records: other.url }, 'k', () => now);
      other.update('v9.0.1', false);
      for (const end = now + 3_600_000; now < end; now += 5_000) await s.evidence(true).catch(() => undefined);
      const asked = [...other.reads].filter(([path]) => path.startsWith('/repos/')).reduce((n, [, times]) => n + times, 0);
      assert.ok(asked > 10 && asked < 45, String(asked));
    } finally {
      other.close();
    }
  });
  it('that never read well are not asked for on every question either', async () => {
    let now = 1_000_000;
    const s = new EnclaveSource({ by: 'tinfoil', models: [{ ...sold, enclaveModel: 'glm-5-3' }], baseUrl: 'http://127.0.0.1:9', records: 'http://127.0.0.1:9' }, 'k', () => now);
    await assert.rejects(s.evidence());
    const first = s.problem;
    assert.ok(first);
    await assert.rejects(s.evidence(), { message: first });
    now += 5_100;
    assert.equal(await s.up(), false);
  });
  it('take a key of the operator’s own, a known enclave, and a name for each model there', () => {
    const m = [{ ...sold, enclaveModel: 'glm-5-3' }];
    assert.doesNotThrow(() => new EnclaveSource({ by: 'tinfoil', models: m }, undefined));
    assert.throws(() => new EnclaveSource({ by: 'tinfoil', models: m }, undefined).needsKey(), /takes a key of your own there: set "enclaved\.apiKeyEnv"/);
    assert.throws(() => new EnclaveSource({ by: 'tinfoil', models: m, apiKeyEnv: 'MY_KEY' }, undefined).needsKey(), /the environment variable MY_KEY is not set/);
    assert.doesNotThrow(() => new EnclaveSource({ by: 'tinfoil', models: m }, 'k').needsKey());
    assert.throws(() => new EnclaveSource({ by: 'elsewhere', models: m }, 'k'), /does not know: elsewhere/);
    assert.throws(() => new EnclaveSource({ by: 'tinfoil', models: [] }, 'k'), /at least one model/);
    assert.throws(() => new EnclaveSource({ by: 'tinfoil', models: [sold as never] }, 'k'), /"enclaveModel" for glm-5\.3/);
  });
});

describe('a question carried through a node to the enclave behind it', () => {
  it('comes back answered, and nothing the node handled holds a word of either side', async () => {
    const { boxed, answer, frames } = await carry(source());
    const { out, usage } = open(boxed, frames);
    assert.equal(text(out), 'Sealed all the way.');
    assert.ok(out.every((c) => (JSON.parse(c) as { model: string }).model === 'glm-5.3'));
    const handled = JSON.stringify(boxed.outer) + frames.map((f) => { const d = (JSON.parse(f) as { enclaved: { data?: string } }).enclaved.data; return f + (d ? Buffer.from(d, 'base64').toString('latin1') : ''); }).join('') + Buffer.from(boxed.outer.box, 'base64').toString('latin1');
    for (const word of ['merger', 'March', 'wise', 'Sealed', 'way', 'messages', 'assistant']) assert.equal(handled.includes(word), false, word);
    assert.deepEqual(answer.usage(), { prompt: usage!.inputTokens, completion: usage!.outputTokens, cached: 0, toolCalls: 0 });
    assert.equal(enclave.asked.length, 1);
    assert.equal((enclave.asked[0].question.messages as { content: string }[])[0].content, `Is this wise? ${secret}`);
  });
  it('is held to the model, one answer and the length it was paid for, whatever is written inside', async () => {
    enclave.say = () => ({ text: 'one two three four five six seven eight nine ten '.repeat(20) });
    const { boxed, frames } = await carry(source(), { ...body, max_tokens: 9_999, model: 'something-dearer' });
    const h = enclave.asked[0].headers;
    assert.equal(h['x-tinfoil-model'], 'glm-5-3');
    assert.equal(h['x-tinfoil-max-output-tokens'], '64');
    assert.equal(h['x-tinfoil-completion-count'], '1');
    assert.equal(enclave.asked[0].question.model, 'glm-5-3');
    assert.equal(open(boxed, frames).usage!.outputTokens, 64);
  });
  it('names its asker inside, so a guess at what somebody else asked through the same node is read like any new prompt', async () => {
    const s = source(), whose = async (b: Record<string, unknown>, router?: Buffer) => {
      const boxed = sealQuestion(s.offers[0], enclave.key.publicKey, b, false, router);
      await s.ask({ model: 'glm-5.3', enc: boxed.outer.enc, box: Buffer.from(boxed.outer.box, 'base64'), maxOut: 64, signal: AbortSignal.timeout(5_000) });
      const { question } = enclave.asked.at(-1)!;
      assert.ok(!('apart' in question) && !('cache_salt' in question), 'nothing the enclave would not know');
      return question.user_cache_secret as string;
    };
    const mine = Buffer.alloc(32, 1), theirs = Buffer.alloc(32, 2), me = await whose(body, mine);
    assert.match(me, /^[\w-]{43}$/);
    assert.equal(await whose({ ...body, messages: [{ role: 'user', content: 'and then?' }] }, mine), me, 'one router\u2019s own talk goes on where it was');
    assert.notEqual(await whose(body, theirs), me);
    assert.equal(await whose({ ...body, user_cache_secret: 'guessed', cache_salt: 'guessed' }, theirs), await whose(body, theirs), 'whoever asks cannot choose it');
    assert.notEqual(await whose({ ...body, apart: 'anna' }, mine), await whose({ ...body, apart: 'eve' }, mine));
    assert.notEqual(await whose(body), await whose(body), 'with no secret given, no two questions share anything');
  });

  it('shows a node its size class and not its length', () => {
    const size = (n: number) => sealQuestion({ ...sold, enclave: { by: 'tinfoil', model: 'glm-5-3' } } as ModelOffer, enclave.key.publicKey, { ...body, messages: [{ role: 'user', content: 'a'.repeat(n) }] });
    assert.equal(size(1).outer.box.length, size(300).outer.box.length);
    assert.equal(size(1).inputTokens, boxInputTokens(size(1).ask.body.length, sold.context));
    assert.ok(size(1).inputTokens >= 256);
    assert.ok(size(20_000).inputTokens > size(1).inputTokens);
    assert.equal(size(2_000_000).inputTokens, sold.context);
  });
  it('is answered in one piece, so the pieces a node carries are the same for any words of one length', async () => {
    const say = async (t: string, wordByWord: boolean) => {
      enclave.say = () => ({ text: t });
      const { boxed, frames } = await carry(source(), body, enclave.key.publicKey, wordByWord), o = open(boxed, frames);
      assert.equal(text(o.out), t);
      return { sizes: sizes(frames), usage: o.usage, asked: enclave.asked.at(-1)!.question, outer: boxed.outer };
    };
    // Six words either way, thirty letters either way. Word by word, the lengths of the pieces tell them apart.
    const a = await say('My offer is forty million even', false), b = await say('The old grey horse jumped over', false);
    assert.deepEqual(a.sizes, b.sizes);
    assert.deepEqual([a.asked.stream, 'stream_options' in a.asked, a.outer.whole, a.usage!.outputTokens], [false, false, true, 6]);
    const c = await say('My offer is forty million even', true), d = await say('The old grey horse jumped over', true);
    assert.notDeepEqual(c.sizes, d.sizes);
    assert.deepEqual([c.asked.stream, c.asked.stream_options, 'whole' in c.outer, c.usage!.outputTokens], [true, { include_usage: true }, false, 6]);
  });
  it('that calls a tool says so in one piece, each call with its place', async () => {
    const calls = ['read', 'write'].map((name, i) => ({ id: `call_${i}`, type: 'function' as const, function: { name, arguments: '{"path":"a.txt"}' } }));
    enclave.say = () => ({ calls, usage: { prompt: 40, completion: 20 } });
    const { boxed, frames } = await carry(source(), { ...body, tools: [{ type: 'function', function: { name: 'read' } }] });
    const { out, usage } = open(boxed, frames), chunks = out.map((c) => JSON.parse(c) as { object: string; choices: { delta: { tool_calls?: { index: number; id: string }[] }; finish_reason: string | null }[]; usage?: object });
    assert.deepEqual(chunks.flatMap((c) => c.choices[0]?.delta.tool_calls ?? []), calls.map((c, index) => ({ index, ...c })));
    assert.deepEqual(chunks.map((c) => c.choices[0]?.finish_reason ?? null), [null, null, 'tool_calls', null]);
    assert.ok(chunks.every((c) => c.object === 'chat.completion.chunk'));
    assert.ok(chunks.at(-1)!.usage);
    assert.deepEqual(usage, { inputTokens: 40, outputTokens: 20 });
  });
  it('is said to have stopped when what opens is no answer', async () => {
    enclave.say = () => ({ error: 'the model ran out of room' });
    for (const wordByWord of [false, true]) {
      const { boxed, answer, frames } = await carry(source(), body, enclave.key.publicKey, wordByWord);
      assert.equal(answer.status, 200);
      assert.throws(() => open(boxed, frames), /the enclave stopped: the model ran out of room/);
    }
  });
  it('sealed to a key the enclave no longer holds comes back as that, and costs nothing', async () => {
    const old = enclave.key.publicKey;
    enclave.restart();
    const { answer } = await carry(source(), body, old);
    assert.equal(answer.stale, true);
    const why = await enclaveRefusal(answer, 'Tinfoil', 'glm-5.3');
    assert.deepEqual([why.status, why.code], [409, 'enclave_key']);
    assert.equal(enclave.asked.length, 0);
  });
  it('refused in there, brings a reason only the asker can read', async () => {
    enclave.say = () => ({ status: 400, error: 'this model takes 128000 tokens and the question has 200000' });
    const { boxed, answer } = await carry(source());
    const why = await enclaveRefusal(answer, 'Tinfoil', 'glm-5.3');
    assert.deepEqual([why.status, why.code], [400, 'enclave_refused']);
    assert.equal(JSON.stringify(why).includes('128000'), false);
    assert.equal(Buffer.from(why.sealed!.data, 'base64').toString('latin1').includes('128000'), false);
    assert.equal(sealedReason(boxed.ask, why.sealed), 'this model takes 128000 tokens and the question has 200000');
    assert.equal(sealedReason(sealQuestion(source().offers[0], enclave.key.publicKey, body).ask, why.sealed), null);
    for (const other of [undefined, {}, { nonce: 'x', data: 'y' }, { nonce: '00'.repeat(32), data: '' }]) assert.equal(sealedReason(boxed.ask, other), null);
  });
  it('is not passed on when the enclave answers in the clear', async () => {
    enclave.say = () => ({ clear: true });
    const { answer } = await carry(source());
    assert.deepEqual([answer.status, answer.nonce], [200, null]);
    assert.equal((await enclaveRefusal(answer, 'Tinfoil', 'glm-5.3')).code, 'enclave_open');
  });
});

describe('an answer a node changed on the way', () => {
  const refused = async (change: (frames: string[]) => string[], why: RegExp) => {
    enclave.say = () => ({ text: 'Buy at nine and sell at noon.' });
    const { boxed, frames } = await carry(source(), body, enclave.key.publicKey, true);
    // One piece to a frame, so a change of one piece is a change of one frame.
    const all = Buffer.concat(frames.slice(1).map((f) => Buffer.from((JSON.parse(f) as { enclaved: { data: string } }).enclaved.data, 'base64')));
    const pieces: Buffer[] = [];
    for (let at = 0; at < all.length;) { const n = 4 + all.readUInt32BE(at); pieces.push(all.subarray(at, at + n)); at += n; }
    const one = [frames[0], ...pieces.map((p) => JSON.stringify({ enclaved: { data: p.toString('base64') } }))];
    assert.equal(text(open(boxed, one).out), 'Buy at nine and sell at noon.');
    assert.throws(() => open(boxed, change(one)), why);
  };
  it('does not open with a piece left out, sent twice or in another order', async () => {
    const no = /could not be opened|does not open|authenticate|changed/i;
    await refused((f) => f.filter((_, i) => i !== 4), no);
    await refused((f) => [...f.slice(0, 4), f[3], ...f.slice(4)], no);
    await refused((f) => [...f.slice(0, 3), f[4], f[3], ...f.slice(5)], no);
  });
  it('does not open with one bit changed', async () => {
    await refused((f) => f.map((x, i) => {
      if (i !== 5) return x;
      const b = Buffer.from((JSON.parse(x) as { enclaved: { data: string } }).enclaved.data, 'base64');
      b[b.length - 1] ^= 1;
      return JSON.stringify({ enclaved: { data: b.toString('base64') } });
    }), /./);
  });
  it('is a failure and not a short answer when its end is missing', async () => {
    await refused((f) => f.slice(0, -1), /cut short on the way/);
    await refused((f) => f.slice(0, 4), /cut short on the way/);
    await refused((f) => f.slice(0, 1), /nothing in the answer opened/);
    await refused(() => [], /sent no sealed answer/);
  });
  it('is refused with words of the node’s own in it, or an answer started twice', async () => {
    const own = JSON.stringify({ choices: [{ index: 0, delta: { content: 'Sell everything.' } }] });
    await refused((f) => [...f.slice(0, 3), own, ...f.slice(3)], /words of its own/);
    await refused((f) => [f[0], f[0], ...f.slice(1)], /started a sealed answer twice/);
    await refused((f) => f.slice(1), /out of order/);
  });
  it('cannot be the answer to another question', async () => {
    const a = await carry(source()), b = await carry(source());
    assert.throws(() => open(a.boxed, b.frames));
  });
  it('stops where the enclave says it stopped, word by word or in one piece', async () => {
    enclave.say = () => ({ text: 'half an ans', cut: true });
    for (const wordByWord of [true, false]) {
      const { boxed, frames } = await carry(source(), body, enclave.key.publicKey, wordByWord);
      assert.throws(() => open(boxed, frames), /cut short on the way/);
    }
  });
  it('in one piece is a failure too with a part of it missing', async () => {
    const { boxed, frames } = await carry(source());
    assert.equal(text(open(boxed, frames).out), 'Sealed all the way.');
    const all = Buffer.concat(frames.slice(1).map((f) => Buffer.from((JSON.parse(f) as { enclaved: { data: string } }).enclaved.data, 'base64')));
    const first = JSON.stringify({ enclaved: { data: all.subarray(0, 4 + all.readUInt32BE(0)).toString('base64') } }), second = JSON.stringify({ enclaved: { data: all.subarray(4 + all.readUInt32BE(0)).toString('base64') } });
    assert.equal(text(open(boxed, [frames[0], first, second]).out), 'Sealed all the way.');
    assert.throws(() => open(boxed, [frames[0], first]), /cut short on the way/);
    assert.throws(() => open(boxed, [frames[0], second]));
  });
});

describe('what is not sold from an enclave behind a node', () => {
  it('is a question that would run something with a fee of its own', () => {
    for (const [more, says] of [
      [{ web_search_options: {} }, 'web_search_options'], [{ pii_check_options: {} }, 'pii_check_options'], [{ tools: [{ type: 'function', function: { name: 'f' } }, { type: 'web_search' }] }, 'the web_search tool'], [{ n: 3 }, 'several answers at once'],
    ] as const) {
      assert.equal(paidExtra({ ...body, ...more }), says);
      assert.throws(() => sealQuestion(source().offers[0], enclave.key.publicKey, { ...body, ...more }), (e) => e instanceof NotSoldHere && e.message.includes(says));
    }
    for (const fine of [{}, { n: 1 }, { n: null }, { tools: [] }, { tools: [{ type: 'function', function: { name: 'f' } }] }, { tools: [{ function: { name: 'f' } }] }, { tools: null }]) assert.equal(paidExtra({ ...body, ...fine }), null);
  });
  it('shows in the enclave’s own count when a question ran one all the same', async () => {
    enclave.say = () => ({ text: 'found it', webSearches: 2 });
    const { answer } = await carry(source());
    assert.equal(answer.usage()!.toolCalls, 2);
  });
  it('is an answer nobody waits for: past ten cents of them, and what a wallet has paid, it is turned away for a day', () => {
    const l = new LeftOpen(), t = 1_800_000_000_000;
    for (let i = 0; i < 4; i += 1) l.left('a', 25_000n, t + i);
    assert.equal(l.tooMuch('a', 0n, t + 5), null);
    l.left('a', 25_000n, t + 5);
    assert.equal(l.tooMuch('a', 0n, t + 6), 125_000n);
    assert.equal(l.tooMuch('a', 25_000n, t + 6), null);
    assert.equal(l.tooMuch('b', 0n, t + 6), null);
    assert.equal(l.tooMuch('a', 0n, t + 5 + DAY_MS), null);
    l.left('a', 25_000n, t + 6 + DAY_MS);
    assert.equal(l.tooMuch('a', 0n, t + 7 + DAY_MS), null);
  });
  it('is counted from a header read strictly', () => {
    assert.deepEqual(readUsage('prompt=9,completion=4,total=13,model=glm-5-3,cost_usd=0.00004'), { prompt: 9, completion: 4, cached: 0, toolCalls: 0 });
    assert.deepEqual(readUsage('prompt=9, completion=4, cached_prompt_tokens=40'), { prompt: 9, completion: 4, cached: 9, toolCalls: 0 });
    assert.equal(readUsage('prompt=9,completion=4,other_cost_usd=0.01')!.toolCalls, 1);
    for (const h of [undefined, '', 'prompt=9', 'completion=4', 'prompt=-9,completion=4', 'prompt=9.5,completion=4', 'prompt=1e9,completion=4', 'prompt=,completion=', 7, ['prompt=1,completion=1']]) assert.equal(readUsage(h), null, String(h));
  });
});

describe('for the operator', () => {
  it('a provider.json that sells only from the enclave needs no models and no model server in it', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'orrery-behind-')), 'provider.json');
    writeFileSync(file, JSON.stringify({ name: 'Glass Box', enclaved: { by: 'tinfoil', apiKeyEnv: 'K', models: [{ ...sold, enclaveModel: 'glm-5-3' }] } }));
    const cfg = readProviderConfig(file, 'provider.json', 'orrery');
    assert.deepEqual([cfg.models, cfg.upstream], [[], { baseUrl: '' }]);
    writeFileSync(file, JSON.stringify({ name: 'Plain' }));
    assert.equal('models' in readProviderConfig(file, 'provider.json', 'orrery'), false);
  });
  it('the check says what a router would do with the enclave now, and that this node cannot read it', async () => {
    const v = checkEvidence(await source().evidence(), { allowDev: true }), line = behindLine('Tinfoil', ['glm-5.3'], { ...v, unchecked: [] });
    assert.equal(line.ok, true);
    assert.match(line.detail, /^Tinfoil: .*Routers seal glm-5\.3 to it, and this node cannot read the question or the answer$/);
    assert.equal(behindLine('Tinfoil', ['a', 'b', 'c', 'd', 'e'], { ...v, unchecked: ['the revocation list'] }).ok, null);
    assert.match(behindLine('Tinfoil', ['a', 'b', 'c', 'd', 'e'], { ...v, unchecked: ['the revocation list'] }).detail, /a, b, c and 2 more .* until it can also check the revocation list$/);
    assert.deepEqual(behindLine('Tinfoil', ['a'], { ok: false, reason: 'booted a different image', unchecked: [] }), { ok: false, what: 'enclave behind', detail: 'a router would seal nothing to Tinfoil now: booted a different image' });
  });
});

describe('on the map', () => {
  const manifest = (more: Partial<Manifest> = {}): Manifest => ({ v: 1, name: 'Porch', operator: 'me', models: [{ id: 'llama-3.3-70b', price: { input: 1, output: 1 }, context: 8_192, maxOutput: 1_024 }], sealedModels: source().offers, resume: true, ...more }) as unknown as Manifest;
  const node = { address: 'Node111', account: { endpoint: 'https://a.example', teeKind: 0, teeKey: Buffer.alloc(32), teeMeasurement: Buffer.alloc(48), teeExpiresAt: 0n, active: true }, manifest: manifest(), listedManifest: manifest(), upstream: 'down', enclaveUp: 'up', wire: randomBytes(32), wireInside: true, problem: null, burn: { share: 5 } } as unknown as ProviderEntry;
  const verdict = (more: Partial<EnclavedVerdict> = {}): EnclavedVerdict => ({ ok: true, reason: 'fine', by: 'tinfoil', key: enclave.key.publicKey, image: '3f'.repeat(48), build: { tag: 'v9.0.0' } as never, checks: [], unchecked: [], standIn: false, ...more });

  it('the enclave is a seller of its own at the node’s address: the node’s way of being paid, the enclave’s models and papers', () => {
    const e = behindEntry(node, verdict(), 5);
    assert.equal(e.address, 'Node111');
    assert.deepEqual(e.wire, node.wire);
    assert.equal(e.account.endpoint, 'https://a.example');
    assert.deepEqual(e.manifest!.models.map((m) => m.id), ['glm-5.3']);
    assert.equal(e.manifest!.name, 'Porch via Tinfoil');
    assert.equal(e.manifest!.resume, undefined);
    assert.equal(e.tee!.verified, true);
    assert.deepEqual(e.tee!.enclaveKey, enclave.key.publicKey);
    assert.equal(e.account.teeKind, 2);
    assert.equal(e.upstream, 'up');
    assert.deepEqual(e.enclaved, { by: 'tinfoil', name: 'Tinfoil', tag: 'v9.0.0', repo: 'tinfoilsh/confidential-model-router' });
    assert.equal(e.behind, undefined);
    assert.equal(node.account.teeKind, 0);
    assert.equal(node.tee, undefined);
  });
  it('follows its node: a new endpoint, wire key or problem of the node is its own at once', () => {
    const live = { ...node } as ProviderEntry, e = behindEntry(live, verdict(), 5);
    live.account = { ...live.account, endpoint: 'https://b.example' };
    live.wire = Buffer.alloc(32, 7);
    live.enclaveUp = 'down';
    assert.equal(e.account.endpoint, 'https://b.example');
    assert.deepEqual(e.wire, live.wire);
    assert.equal(e.upstream, 'down');
    live.manifest = null;
    assert.equal(e.manifest, null);
  });
  it('has no key to seal to when its papers did not pass', () => {
    const e = behindEntry(node, verdict({ ok: false, key: null, image: null, build: null, reason: 'booted a different image' }), 5);
    assert.equal(e.tee!.verified, false);
    assert.equal(e.tee!.enclaveKey.every((b) => b === 0), true);
    assert.equal(e.enclaved!.tag, null);
  });
  it('is read only from a list this version knows how to check', () => {
    assert.deepEqual(sellsFrom(manifest()), ['tinfoil']);
    assert.deepEqual(sellsFrom(manifest({ sealedModels: [{ ...sold, enclave: { by: 'elsewhere', model: 'x' } }] as never })), []);
    assert.deepEqual(sellsFrom(manifest({ sealedModels: undefined })), []);
    assert.deepEqual(sellsFrom(null), []);
  });
  it('is on a list of its own in the price list, where a router that does not know it leaves it alone', () => {
    const ok = (m: Manifest) => { try { checkManifest(m); return true; } catch { return false; } };
    assert.equal(ok(manifest()), true);
    assert.equal(ok(manifest({ sealedModels: [...source().offers, ...source().offers] })), false);
    assert.equal(ok(manifest({ sealedModels: [sold] as never })), false);
    assert.equal(ok(manifest({ sealedModels: [{ ...source().offers[0], kind: 'image' }] as never })), false);
    assert.equal(ok(manifest({ models: source().offers })), false);
    assert.equal(manifest().models.some((m) => m.id === 'glm-5.3'), false);
  });
});

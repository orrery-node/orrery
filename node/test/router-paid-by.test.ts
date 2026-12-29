import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Keypair } from '@solana/web3.js';
import { askRouter } from '../src/agent.ts';
import { deskAt, type Get, type Longest } from '../src/ask.ts';
import { signerOf } from '../src/keys.ts';
import type { Short } from '../src/provider/window.ts';
import { paidRouter, type PaidBy } from '../src/router/paidby.ts';
import { fetchThrough, sealed, sealedFetch } from '../src/sealed-fetch.ts';
import { encrypt, newEnclaveKey, openRequest, wireMessage } from '../src/seal.ts';

/** What was sealed, less the word that says which of a wallet's askers this is: a random one, always there. */
const asWritten = (asked: object): object => {
  const { apart, ...rest } = asked as { apart?: unknown };
  assert.match(String(apart), /^[\w-]{12,18}$/);
  return rest;
};

// `orrery router --paid-by <site>`: the address AI tools use, with no wallet behind it. The nodes and the site are stand-ins
// in this process that open and seal with a node's own code; the tools talk to it over HTTP, as tools do.
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });

type Chunk = Record<string, unknown>;
const word = (content: string): Chunk => ({ choices: [{ index: 0, delta: { content } }] });
const over = (finish_reason = 'stop'): Chunk => ({ choices: [{ index: 0, delta: {}, finish_reason }] });
const START: Chunk = { id: 'x1', object: 'chat.completion.chunk', created: 5, model: 'its-own-name', choices: [{ index: 0, delta: { role: 'assistant', content: '' } }] };
const ANSWER = [START, word('The grey '), word('one.'), { ...over(), usage: { prompt_tokens: 999 } }];

type Asked = { model: string; stream: boolean; max_tokens: number; messages: { role: string; content: unknown }[] } & Record<string, unknown>;
/** `says`: what it answers, chunk by chunk, one box each. `stops`: it goes silent for good after them. `slow`: it takes
 * 20 ms for each. */
function node(name: string, o: { says?: Chunk[]; stops?: boolean; slow?: boolean; context?: number; noTools?: boolean } = {}) {
  return { name, noTools: !!o.noTools, says: o.says ?? ANSWER, stops: !!o.stops, slow: !!o.slow, context: o.context, off: false, address: Keypair.generate().publicKey.toBase58(), key: Keypair.generate(), wire: newEnclaveKey(), read: [] as Asked[] };
}
type Node = ReturnType<typeof node>;

/** A site that pays, and the address on this computer in front of it. `held` is all the site ever had in its hands. */
async function open(nodes: Node[], o: { longest?: Longest; model?: string; models?: string[]; refuses?: [number, string]; invite?: string } = {}) {
  const invites: (string | undefined)[] = [], held: string[] = [], logged: string[] = [], shorts: Short[] = [];
  const get: Get = async (_url, init) => {
    held.push(init.body);
    invites.push(init.headers.authorization);
    const body = JSON.parse(init.body) as { to?: string | null; node?: string; sealed?: { to: string; model: string; epk: string; box: string } };
    if (o.refuses) return Response.json({ error: o.refuses[1] }, { status: o.refuses[0] });
    if (!body.sealed) {
      const up = nodes.filter((n) => !n.off && (!body.node || n.address === body.node));
      return Response.json({ ...(o.longest ? { longest: o.longest } : {}), nodes: up.map((n) => ({ address: n.address, name: n.name, model: body.to ?? 'muse', outside: true, ...(n.noTools ? { tools: false } : {}), key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), node: hex(n.key.publicKey.toBytes()), ...(n.context ? { context: n.context } : {}) })) });
    }
    const n = nodes.find((x) => x.address === body.sealed!.to)!, opened = openRequest(n.wire, body.sealed);
    n.read.push(JSON.parse(opened.plaintext.toString('utf8')) as Asked);
    const lines = n.says.map((c) => ({ t: 'box', d: encrypt(opened.key, Buffer.from(JSON.stringify(c))).toString('base64') }) as Record<string, unknown>);
    lines.push(n.stops ? { t: 'error', error: 'The answer broke off.' } : { t: 'paid', cost: '0.000483', inputTokens: 21, outputTokens: 9 });
    held.push(...lines.map((l) => JSON.stringify(l)));
    if (!n.slow) return new Response(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
    return new Response(new ReadableStream({ async pull(c) {
      await new Promise((r) => setTimeout(r, 20));
      const l = lines.shift();
      if (l) c.enqueue(Buffer.from(`${JSON.stringify(l)}\n`)); else c.close();
    } }));
  };
  const by: PaidBy = { site: deskAt('pays.example'), get, listedKey: async (a) => nodes.find((n) => n.address === a)?.key.publicKey.toBytes() ?? null, models: async () => o.models ?? ['muse', 'owl'], ...(o.model ? { model: o.model } : {}), ...(o.invite ? { invite: o.invite } : {}), log: (l, short) => { logged.push(l); if (short) shorts.push(short); } };
  const server = paidRouter(by);
  servers.push(server);
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${at}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer orrery', ...headers }, body: JSON.stringify(body) });
  return { at, by, held, invites, logged, shorts, post, chat: (body: Record<string, unknown>, headers?: Record<string, string>) => post('/v1/chat/completions', { model: 'muse', messages: [{ role: 'user', content: 'Which cat ate the zebra cake?' }], ...body }, headers) };
}
type Whole = { id: string; model: string; object: string; choices: { message: { content: string; tool_calls?: { id: string; function: { name: string; arguments: string } }[] }; finish_reason: string }[]; usage: Record<string, unknown> };
type Refused = { error: { message: string; type: string; code: string } };

describe('orrery router --paid-by, for the AI tools on a computer without a wallet', () => {
  it('sends an agent past a node whose model cannot use tools, without telling the site that it is one', async () => {
    const cannot = node('Attic Mac', { noTools: true }), can = node('Barn PC'), r = await open([cannot, can]), tools = [{ type: 'function', function: { name: 'find_cat', parameters: { type: 'object' } } }];
    assert.equal((await r.chat({ tools })).status, 200);
    assert.deepEqual([cannot.read.length, can.read.length], [0, 1]);
    assert.deepEqual(r.held.map((h) => JSON.parse(h) as { t?: string }).filter((h) => !h.t).map((h) => ('sealed' in h ? Object.keys(h) : h)), [{ to: 'muse' }, ['sealed']]);
    can.off = true;
    const res = await r.chat({ tools });
    const { error } = (await res.json()) as Refused;
    assert.deepEqual([res.status, error.code, error.message], [400, 'tools_not_supported', 'this request hands the model tools, and no node that pays.example can ask right now can let muse use them. Send it without tools, or name another model']);
    assert.equal((await r.chat({})).status, 200);
    assert.equal(cannot.read.length, 1);
  });

  it('answers as any OpenAI-compatible API does, and the site that pays holds not one word of it', async () => {
    const n = node('Attic Mac'), r = await open([n]);
    const tools = [{ type: 'function', function: { name: 'find_cat', parameters: { type: 'object' } } }];
    const res = await r.chat({ max_tokens: 90, temperature: 0.2, tools, user: 'jo@home.example', metadata: { account: 'zebra-7' }, n: 3, store: true, orrery: { channel: 'x' } });
    const j = (await res.json()) as Whole;
    assert.deepEqual([res.status, j.object, j.model, j.choices[0].message.content, j.choices[0].finish_reason], [200, 'chat.completion', 'muse', 'The grey one.', 'stop']);
    assert.deepEqual(j.usage, { prompt_tokens: 21, completion_tokens: 9, total_tokens: 30, cost: 0.000483, paid_by: 'pays.example' });
    assert.deepEqual([res.headers.get('x-orrery-provider-name'), res.headers.get('x-orrery-paid-by'), res.headers.get('x-orrery-cost')], ['Attic Mac', 'pays.example', '0.000483']);
    assert.deepEqual(n.read.map(asWritten), [{ model: 'muse', stream: true, max_tokens: 90, messages: [{ role: 'user', content: 'Which cat ate the zebra cake?' }], temperature: 0.2, tools }]);
    assert.doesNotMatch([...r.held, ...r.logged].join('\n'), /zebra|grey one|home\.example|find_cat/);
    assert.deepEqual(r.logged, ['Attic Mac answered with muse: 21+9 tokens, $0.000483 paid by pays.example']);
    assert.deepEqual(r.shorts, [['paid', '$0.000483 to Attic Mac, 21+9 tokens with muse']], 'one short row in a window');
  });

  it('hands on the signature of the node for a tool that asked for one, streamed or whole', async () => {
    const signed = { at: 1_798_570_000, asked: 'a'.repeat(64), last: 'b'.repeat(64), key: 'c'.repeat(64), sig: 'd'.repeat(128) };
    const n = node('Attic Mac', { says: [...ANSWER, { model: 'muse', choices: [], signed }] }), r = await open([n]);
    assert.deepEqual(((await (await r.chat({ signed: true })).json()) as { signed?: unknown }).signed, signed);
    assert.equal((n.read[0] as { signed?: unknown }).signed, true, 'the node is asked for it inside the seal');
    const text = await (await r.chat({ signed: true, stream: true })).text(), data = text.split('\n\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)) as { signed?: unknown; choices: unknown[] });
    assert.deepEqual([data.at(-1), data.filter((d) => d.signed).length], [{ model: 'muse', choices: [], signed }, 1]);
    assert.doesNotMatch(r.held.join('\n'), /"sig":"d{8}/, 'the site that pays does not see it');
    assert.ok(!('signed' in ((await (await open([node('Attic Mac')])).chat({})).json() as object)));
  });

  it('streams, with tool calls, the usage a tool asks for, and a receipt that names who paid', async () => {
    const call = { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'find_cat', arguments: '{"grey":true}' } }] } }] };
    const n = node('Attic Mac', { says: [START, call, over('tool_calls')] }), r = await open([n]);
    const text = await (await r.chat({ stream: true, stream_options: { include_usage: true } })).text(), data = text.split('\n\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)) as { model: string; choices: { delta: Record<string, unknown>; finish_reason?: string }[]; usage?: { cost: number } });
    assert.deepEqual(data.map((d) => d.model), ['muse', 'muse', 'muse', 'muse']);
    assert.deepEqual([data[0].choices[0].delta.role, data[1].choices[0].delta.tool_calls, data[2].choices[0].finish_reason, data[3].usage?.cost], ['assistant', call.choices[0].delta.tool_calls, 'tool_calls', 0.000483]);
    assert.ok(text.endsWith('data: [DONE]\n\n'));
    assert.equal((n.read[0] as { stream_options?: unknown }).stream_options, undefined);
    const heard: string[] = [], said = await askRouter((await open([node('Attic Mac')])).at, 'muse', [{ role: 'user', content: 'Hello?' }], (t) => heard.push(t));
    assert.deepEqual([said.text, heard, said.receipt?.paidBy, said.receipt?.cost, said.receipt?.node, said.receipt?.wire], ['The grey one.', ['The grey ', 'one.'], 'pays.example', '0.000483', 'Attic Mac', true]);
    // Without either, a stream ends the way OpenAI's does.
    assert.doesNotMatch(await (await r.chat({ stream: true })).text(), /usage|: orrery/);
  });

  it('holds an answer against what the tool sent when it asks for that, and tells neither the site nor the node', async () => {
    const wrong = [START, { choices: [{ index: 0, delta: { content: 'You pay $2,410 ' } }] }, { choices: [{ index: 0, delta: { content: 'a month.' } }] }, over('stop')] as Chunk[];
    const n = node('Attic Mac', { says: wrong }), r = await open([n]), check = { 'x-orrery-check': '1' }, body = { messages: [{ role: 'user', content: 'The rent is $2,140. What do I pay?' }] };
    const want = { looked_up: 1, second_look: [{ kind: 'amount', said: '$2,410', says: 'isn\u2019t in what you sent. $2,140 is', at: [[8, 14]] }] };
    const res = await r.chat(body, check), j = (await res.json()) as Whole & { orrery?: { check: unknown } };
    assert.deepEqual([j.choices[0].message.content, j.orrery, res.headers.get('x-orrery-check')], ['You pay $2,410 a month.', { check: want }, 'looked-up=1; second-look=1']);
    const text = await (await r.chat({ ...body, stream: true, stream_options: { include_usage: true } }, check)).text(), data = text.split('\n\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)) as { choices: unknown[]; usage?: unknown; orrery?: unknown });
    assert.deepEqual(data.slice(-2).map((d) => [d.choices.length, d.orrery, !!d.usage]), [[0, { check: want }, false], [0, undefined, true]]);
    assert.ok(text.endsWith('data: [DONE]\n\n'));
    assert.equal(((await (await r.chat(body)).json()) as { orrery?: unknown }).orrery, undefined);
    const claude = await r.post('/v1/messages', { model: 'muse', max_tokens: 50, ...body }, check);
    assert.deepEqual([claude.headers.get('x-orrery-check'), claude.headers.get('x-orrery-check-none')], [null, 'chat-only']);
    assert.doesNotMatch(JSON.stringify([n.read, r.held]), /orrery-check|second_look/);
    assert.deepEqual(r.logged.filter((l) => l.startsWith('check')), Array(2).fill('check: 1 of 1 thing looked up in this answer needs a second look'));
  });

  it('speaks the other two forms tools use, whole and streamed', async () => {
    const n = node('Attic Mac'), r = await open([n]), ask = { model: 'muse', max_tokens: 50, system: 'Be brief.', messages: [{ role: 'user', content: 'Which cat?' }] };
    const claude = (await (await r.post('/v1/messages', ask)).json()) as { type: string; content: { text: string }[]; stop_reason: string; usage: unknown };
    assert.deepEqual([claude.type, claude.content[0].text, claude.stop_reason, claude.usage], ['message', 'The grey one.', 'end_turn', { input_tokens: 21, output_tokens: 9 }]);
    assert.deepEqual(n.read[0].messages, [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Which cat?' }]);
    const events = (await (await r.post('/v1/messages', { ...ask, stream: true })).text()).match(/^event: .+$/gm)!.map((e) => e.slice(7));
    assert.deepEqual([events[0], events.filter((e) => e === 'content_block_delta').length, events.at(-1)], ['message_start', 2, 'message_stop']);
    const whole = (await (await r.post('/v1/responses', { model: 'muse', input: 'Which cat?' })).json()) as { object: string; status: string; output: { content: { text: string }[] }[] };
    assert.deepEqual([whole.object, whole.status, whole.output[0].content[0].text], ['response', 'completed', 'The grey one.']);
    assert.equal(n.read[2].max_tokens, 400, 'a tool that names no length gets the longest answer the site pays for');
    assert.match(await (await r.post('/v1/responses', { model: 'muse', input: 'Which cat?', stream: true })).text(), /event: response\.created[^]*event: response\.completed/);
    // Claude Code given the address that ends in /v1 asks for /v1/v1/messages: it is the same call.
    for (const path of ['/v1/messages/count_tokens', '/v1/v1/messages/count_tokens', '/messages/count_tokens']) assert.deepEqual(await (await r.post(path, ask)).json(), { input_tokens: 22 }, path);
  });

  it('asks the next node until one has said a word, and says so in the stream when one stops after that', async () => {
    const quiet = node('Off Node', { says: [START], stops: true }), empty = node('Empty Node', { says: [START] }), good = node('Good Node');
    for (const stream of [false, true]) {
      const r = await open([quiet, empty, good]), text = await (await r.chat({ stream })).text();
      assert.match(text, /The grey (one\.|"[^]*one\.)/);
      assert.equal(text.split('assistant').length, 2, 'nothing of the first two is in it');
      assert.deepEqual(r.logged.slice(0, 2), ['Off Node did not finish an answer (The answer broke off)', 'Empty Node did not finish an answer (the answer came back empty)']);
    }
    const half = node('Half Node', { says: [START, word('The grey ')], stops: true }), r = await open([half, good]);
    const text = await (await r.chat({ stream: true })).text();
    assert.match(text, /The grey [^]*"error":\{"message":"The answer broke off"/);
    assert.doesNotMatch(text, /DONE|one\./);
    // One that is not streamed has shown nobody anything yet, so another node answers it.
    assert.equal(((await (await r.chat({})).json()) as Whole).choices[0].message.content, 'The grey one.');
    const none = await (await open([quiet])).chat({});
    assert.deepEqual([none.status, ((await none.json()) as Refused).error.message], [502, 'Off Node: The answer broke off']);
  });

  it('asks the next node when a model only thought until its room was gone, and hands that over when nobody else can answer', async () => {
    const thought: Chunk = { choices: [{ index: 0, delta: { content: '\n', reasoning_content: 'Which cat, then? ' } }] }, lost = node('Lost Node', { says: [START, thought, over('length')] }), good = node('Good Node');
    for (const stream of [false, true]) {
      const r = await open([lost, good], { model: 'auto' }), text = await (await r.chat({ stream })).text();
      assert.match(text, /The grey (one\.|"[^]*one\.)/);
      assert.doesNotMatch(text, /Which cat, then|"length"/, 'nothing of the first is in it');
      assert.equal(r.logged[0], 'Lost Node did not finish an answer (its model spent the whole answer thinking)');
    }
    // A model that was named, and the only one there is: the tool gets the empty answer, marked as cut off, in every form.
    for (const r of [await open([lost, good]), await open([lost], { model: 'auto' })]) {
      const whole = (await (await r.chat({})).json()) as Whole;
      assert.deepEqual([whole.choices[0].finish_reason, whole.choices[0].message.content.trim()], ['length', '']);
      const text = await (await r.chat({ stream: true })).text();
      assert.match(text, /"finish_reason":"length"[^]*data: \[DONE\]/);
      const theirs = await (await r.post('/v1/messages', { model: 'muse', max_tokens: 50, stream: true, messages: [{ role: 'user', content: 'Which cat?' }] })).text();
      assert.match(theirs, /event: message_start[^]*"stop_reason":"max_tokens"[^]*event: message_stop/);
    }
    // Words before the end make it an answer, however it ended.
    const cut = await open([node('Long Node', { says: [START, word('The grey '), over('length')] }), good], { model: 'auto' });
    assert.equal(((await (await cut.chat({})).json()) as Whole).choices[0].message.content, 'The grey ');
  });

  it('stays with the computer that answered, so a conversation has one reader, until that one is gone', async () => {
    const a = node('Attic Mac'), b = node('Barn PC'), nodes = [a, b], r = await open(nodes);
    await r.chat({});
    nodes.reverse();
    for (let i = 0; i < 2; i++) await r.chat({});
    assert.deepEqual([a.read.length, b.read.length], [3, 0]);
    a.off = true;
    assert.equal((await r.chat({})).headers.get('x-orrery-provider-name'), 'Barn PC');
  });

  it('refuses a request that asks for more than a site can promise instead of sending it without', async () => {
    const n = node('Attic Mac'), r = await open([n]);
    const asks = [r.chat({ model: 'muse:private' }), r.chat({ model: 'muse:privacy' }), r.chat({}, { authorization: 'Bearer orrery/taxes/1.00/private' }), r.chat({}, { 'x-api-key': 'orrery/taxes/private', authorization: '' }), r.chat({}, { 'x-orrery-task-private': '1' }), r.chat({}, { 'x-orrery-task-images': 'ab' }), r.chat({}, { 'x-orrery-enclave-key': 'cd' }), r.chat({}, { 'x-orrery-route': 'privacy' })];
    for (const res of await Promise.all(asks)) {
      const { error } = (await res.json()) as Refused;
      assert.deepEqual([res.status, error.code], [400, 'no_private_provider']);
      assert.match(error.message, /^this request asks for an enclave whose hardware report was checked, and pays\.example, which pays, picks the node: nothing was sent\. Your own router can promise that/);
    }
    for (const headers of [{ 'x-orrery-lan-only': '1' }, { 'x-orrery-provider': n.address }] as Record<string, string>[]) assert.equal((((await (await r.chat({}, headers)).json()) as Refused).error).code, 'not_through_a_site');
    assert.deepEqual([n.read.length, r.held.length], [0, 0]);
    assert.equal((await r.chat({}, { 'x-orrery-task-private': '0', 'x-orrery-task': 'taxes' })).status, 200);
  });

  it('says what is too long before it seals it, in the words a tool acts on', async () => {
    const long = (bytes: number) => ({ messages: [{ role: 'user', content: 'z'.repeat(bytes) }] }), small = node('Attic Mac', { context: 4_096 });
    const usual = await open([small]), wide = await open([small], { longest: { question: 65_536, answer: 2_000 } });
    const refused = async (res: Response) => { const { error } = (await res.json()) as Refused; assert.deepEqual([res.status, error.code], [400, 'context_length_exceeded']); return error.message; };
    assert.match(await refused(await usual.chat(long(80_000))), /^this request is 80,\d{3} bytes, and one sealed box holds 65,536 at the most/);
    assert.equal(usual.held.length, 0);
    assert.match(await refused(await usual.chat(long(9_000))), /^pays\.example carries requests of up to 4,096 bytes, and this one is 9,\d{3}\. Its owner can raise that with --longest-question/);
    assert.match(await refused(await wide.chat(long(20_000))), /^This model's maximum context length is 4096 tokens on Attic Mac\. However, your messages resulted in about 6\d{3} tokens/);
    assert.equal((await wide.chat({ ...long(9_000), max_tokens: 9_000 })).status, 200);
    assert.deepEqual([small.read.length, small.read[0].max_tokens], [1, 2_000]);
    const claude = await usual.post('/v1/messages', { model: 'muse', max_tokens: 5, ...long(9_000) });
    assert.deepEqual([claude.status, ((await claude.json()) as { type: string; error: { type: string } }).error.type], [400, 'invalid_request_error']);
  });

  it('lists what the site pays for, and answers a tool that names something else only when told to', async () => {
    const n = node('Attic Mac'), r = await open([n]);
    assert.deepEqual(((await (await fetch(`${r.at}/v1/models`)).json()) as { data: { id: string }[] }).data.map((m) => m.id), ['muse', 'owl']);
    const other = await r.chat({ model: 'gpt-9' }), { error } = (await other.json()) as Refused;
    assert.deepEqual([other.status, error.code, error.message], [404, 'model_not_found', 'pays.example does not pay for gpt-9. It answers with muse, owl. Name one of them, or "auto" for any, or start this with --model <id> to send every request to one']);
    for (const model of ['auto', undefined]) assert.equal((await r.chat({ model })).status, 200);
    const all = await open([n], { model: 'owl' });
    assert.equal(((await (await all.chat({ model: 'gpt-9' })).json()) as Whole).model, 'owl');
    assert.match(((await (await (await open([n], { models: [] })).chat({})).json()) as Refused).error.message, /^no node can answer for pays\.example right now/);
  });

  it('goes on answering when a tool hangs up in the middle, and reads that answer to its end, since it is paid for', async () => {
    const n = node('Grey Cat', { slow: true }), r = await open([n]), off = new AbortController();
    const cut = await fetch(`${r.at}/v1/chat/completions`, { method: 'POST', signal: off.signal, body: JSON.stringify({ model: 'muse', stream: true, messages: [{ role: 'user', content: 'Which cat?' }] }) });
    await cut.body!.getReader().read();
    off.abort();
    assert.equal(((await (await r.chat({})).json()) as Whole).choices[0].message.content, 'The grey one.');
    assert.equal(r.logged.filter((l) => l.startsWith('Grey Cat answered with muse')).length, 2, r.logged.join(' / '));
  });

  it('shows the site the invite it was started with, and never the key a tool sends', async () => {
    const n = node('Attic Mac'), r = await open([n], { invite: 'ana.8XcjRrKQ1FzjTJ8NA4J1tn' }), none = await open([node('Attic Mac')]);
    assert.deepEqual([(await r.chat({})).status, (await none.chat({})).status], [200, 200]);
    assert.ok(r.invites.length >= 2 && r.invites.every((i) => i === 'Bearer ana.8XcjRrKQ1FzjTJ8NA4J1tn'), 'with the question which node, and with the box');
    assert.ok(none.invites.every((i) => i === undefined), 'Bearer orrery, which the tool sent, stays here');
    assert.equal(n.read.length, 1);
    assert.doesNotMatch(JSON.stringify(n.read), /8XcjRrKQ|\bana\b/, 'the node is not told whose question it is');
    const gone = await open([node('Attic Mac')], { invite: 'ana.8XcjRrKQ1FzjTJ8NA4J1tn', refuses: [401, 'This invite does not open this desk. Ask its owner for a new one.'] }), res = await gone.chat({}), { error } = (await res.json()) as Refused;
    assert.deepEqual([res.status, error.code, error.message], [401, 'paid_by_refused', 'pays.example: This invite does not open this desk. Ask its owner for a new one.']);
  });

  it('hands on what the site refuses, and answers this computer only', async () => {
    const r = await open([node('Attic Mac')], { refuses: [429, 'This desk pays for 10 questions an hour from one visitor. Try again later.'] }), res = await r.chat({}), { error } = (await res.json()) as Refused;
    assert.deepEqual([res.status, error.code, error.type, error.message], [429, 'rate_limit_exceeded', 'rate_limit_error', 'pays.example: This desk pays for 10 questions an hour from one visitor. Try again later.']);
    const o = await open([node('Attic Mac')]);
    assert.equal((await o.chat({}, { origin: 'https://elsewhere.example' })).status, 403);
    assert.equal((await o.chat({}, { origin: 'http://localhost:3000' })).status, 200);
    for (const path of ['/v1/embeddings', '/', '/v1/chat']) assert.equal((await o.post(path, {})).status, 404, path);
    assert.equal((await fetch(`${o.at}/v1/chat/completions`, { method: 'POST', body: '[1' })).status, 400);
    assert.equal((await o.post('/v1/chat/completions', { model: 'muse' })).status, 400);
    assert.deepEqual(await (await fetch(`${o.at}/health`)).json(), { ok: true, paid_by: 'pays.example' });
  });
});

describe('the fetch an AI SDK is given instead of its own', () => {
  const cat = [{ role: 'user', content: 'Which cat ate the zebra cake?' }];
  const from = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  it('answers what OpenAI\u2019s and Anthropic\u2019s would have been asked, and calls neither of them', async () => {
    const n = node('Attic Mac'), r = await open([n], { model: 'auto' }), sdk = fetchThrough(r.by), before = globalThis.fetch, called: string[] = [];
    globalThis.fetch = async (u) => { called.push(String(u)); throw new Error('nobody is called'); };
    try {
      const a = await sdk('https://api.openai.com/v1/chat/completions', from({ model: 'gpt-4o-mini', messages: cat, user: 'jo@home.example' }, { authorization: 'Bearer sk-from-before' }));
      const whole = (await a.json()) as Whole;
      assert.deepEqual([a.status, a.ok, a.headers.get('x-orrery-provider-name'), whole.model, whole.choices[0].message.content], [200, true, 'Attic Mac', 'muse', 'The grey one.']);
      const b = await sdk(new URL('https://api.anthropic.com/v1/messages?beta=true'), from({ model: 'claude-sonnet', max_tokens: 40, messages: cat }, { 'x-api-key': 'sk-ant-before' }));
      assert.deepEqual(((await b.json()) as { type: string; content: { text: string }[] }).content[0].text, 'The grey one.');
      const c = await sdk(new Request('https://somewhere.example/api/responses', from({ model: 'gpt-4o-mini', input: 'Which cat?', stream: true })));
      assert.match(await c.text(), /event: response\.completed/);
      assert.deepEqual(((await (await sdk('https://api.openai.com/v1/models')).json()) as { data: { id: string }[] }).data.map((m) => m.id), ['muse', 'owl']);
      const none = await sdk('https://api.openai.com/v1/embeddings', from({ model: 'x', input: 'zebra' }));
      assert.deepEqual([none.status, /does not go through a site that pays/.test(((await none.json()) as Refused).error.message)], [404, true]);
    } finally { globalThis.fetch = before; }
    assert.deepEqual([called, n.read.length], [[], 3]);
    assert.deepEqual(asWritten(n.read[0]), { model: 'muse', stream: true, max_tokens: 400, messages: cat });
    assert.doesNotMatch(`${[...r.held, ...r.logged].join('\n')}\n${JSON.stringify(n.read)}`, /sk-from-before|sk-ant-before|home\.example/);
    assert.doesNotMatch([...r.held, ...r.logged].join('\n'), /zebra|grey one/);
  });

  it('hands on each word as it opens, and lets go when the program does', async () => {
    const says = Array.from({ length: 40 }, (_, i) => word(`w${i} `)), r = await open([node('Attic Mac', { says: [...says, over()], slow: true })]), sdk = fetchThrough(r.by);
    const ask = (signal?: AbortSignal) => sdk('https://api.openai.com/v1/chat/completions', { ...from({ model: 'muse', messages: cat, stream: true }), ...(signal ? { signal } : {}) });
    const t0 = performance.now(), body = (await ask()).body!.getReader(), first = Buffer.from((await body.read()).value!).toString(), at = performance.now() - t0;
    let rest = '';
    for (let c = await body.read(); !c.done; c = await body.read()) rest += Buffer.from(c.value).toString();
    assert.ok(first.includes('w0 ') && at * 3 < performance.now() - t0, `the first word after ${Math.round(at)} ms`);
    assert.ok(rest.includes('w39 ') && rest.endsWith('data: [DONE]\n\n'));
    const stop = new AbortController(), cut = (await ask(stop.signal)).body!.getReader();
    await cut.read();
    stop.abort(new Error('enough'));
    await assert.rejects(async () => { for (;;) if ((await cut.read()).done) return; }, /enough/);
    await assert.rejects(ask(AbortSignal.abort(new Error('never mind'))), /never mind/);
  });

  it('is one word for a client that takes options: any model the site has, whatever the program names', async () => {
    const asked: string[] = [], site = createServer((req, res) => {
      let b = '';
      req.on('data', (d) => (b += d)).on('end', () => {
        if (req.method === 'POST') asked.push(`${b} ${JSON.stringify(req.headers)}`);
        res.writeHead(req.method === 'POST' ? 429 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(req.method === 'POST' ? { error: 'Come back later.' } : { models: ['muse', 'owl'] }));
      });
    });
    await new Promise<void>((up) => site.listen(0, '127.0.0.1', up));
    const at = `http://127.0.0.1:${(site.address() as { port: number }).port}`;
    const ask = async (client: { apiKey: string; fetch: typeof fetch }) => {
      const res = await client.fetch('https://api.openai.com/v1/chat/completions', from({ model: 'gpt-4o-mini', messages: cat }, { authorization: `Bearer ${client.apiKey}` }));
      return [res.status, ((await res.json()) as Refused).error.message];
    };
    try {
      const plain = sealed(at);
      assert.deepEqual([Object.keys(plain).sort(), plain.apiKey], [['apiKey', 'fetch'], 'none']);
      assert.deepEqual(await ask(plain), [429, `${new URL(at).host}: Come back later.`]);
      assert.equal(asked.length, 1);
      assert.doesNotMatch(asked[0], /gpt-4o-mini|zebra/, 'neither the name the program had nor the question');
      const named = await ask(sealed(at, { model: 'gpt-4o-mini' }));
      assert.deepEqual([named[0], /does not pay for gpt-4o-mini\. It answers with muse, owl\. Name one of them, or "auto" for any, or give sealed the model option/.test(String(named[1])), asked.length], [404, true, 1]);
      assert.throws(() => sealed('http://desk.example.com'), /https/);
    } finally { site.closeAllConnections(); site.close(); }
  });

  it('says what is wrong with a site or a wallet before anything is asked', async () => {
    assert.throws(() => sealedFetch('http://desk.example.com'), /https/);
    assert.throws(() => sealedFetch('desk.example.com', { pay: Keypair.generate(), most: 0 }), /most is a number of dollars above 0/);
    assert.equal(typeof sealedFetch('desk.example.com', { model: 'auto', invite: 'ana.x', pay: Keypair.generate(), holder: Keypair.generate() }), 'function');
    assert.throws(() => sealedFetch('desk.example.com', { holder: '/nowhere/holds.json' }), /nowhere/);
    const r = await open([node('Attic Mac')]), no = await fetchThrough(r.by)('https://api.openai.com/v1/chat/completions', from({ model: 'gpt-4o-mini', messages: cat }));
    assert.deepEqual([no.status, ((await no.json()) as Refused).error.message], [404, 'pays.example does not pay for gpt-4o-mini. It answers with muse, owl. Name one of them, or "auto" for any, or give sealedFetch the model option to send every request to one']);
    assert.match(((await (await r.chat({ model: 'gpt-4o-mini' })).json()) as Refused).error.message, /or start this with --model <id>/);
    // Any of its models, whatever a tool names, for a router as well.
    const any = await open([node('Attic Mac')], { model: 'auto' });
    assert.equal(((await (await any.chat({ model: 'gpt-4o-mini' })).json()) as Whole).model, 'muse');
  });
});

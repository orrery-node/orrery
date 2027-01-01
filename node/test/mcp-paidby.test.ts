import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { deskAt, type Get } from '../src/ask.ts';
import { signerOf } from '../src/keys.ts';
import { handle, type McpOptions } from '../src/mcp.ts';
import { paidRouter } from '../src/router/paidby.ts';
import { encrypt, newEnclaveKey, openRequest, wireMessage } from '../src/seal.ts';
import { Shelf } from '../src/shelf.ts';

// `orrery mcp --paid-by <site>`: an agent's private model with nothing behind it on this computer. The node and the site
// are stand-ins in this process, with a node's own code for the box; the agent speaks MCP.
const home = mkdtempSync(join(tmpdir(), 'orrery-mcp-'));
writeFileSync(join(home, 'lease.txt'), 'Tenant: Ada Marsh\nRent: 940 a month\nNotice: 90 days\n');
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } rmSync(home, { recursive: true, force: true }); });

type Asked = { model: string; max_tokens: number; messages: { role: string; content: string }[] };
type Result = { content: { type: string; text: string }[]; isError?: boolean };

async function open(o: { says?: string; finish?: string; refuses?: [number, string]; charge?: string; carries?: number; context?: number } = {}) {
  const key = Keypair.generate(), wire = newEnclaveKey(), address = Keypair.generate().publicKey.toBase58(), held: string[] = [], read: Asked[] = [], tx = '4'.repeat(88);
  const get: Get = async (_url, init) => {
    held.push(init.body);
    const body = JSON.parse(init.body) as { sealed?: { to: string; model: string; epk: string; box: string } };
    if (o.refuses) return Response.json({ error: o.refuses[1] }, { status: o.refuses[0] });
    if (!body.sealed) return Response.json({ ...(o.carries ? { longest: { question: o.carries, answer: 400 } } : {}), nodes: [{ ...(o.context ? { context: o.context } : {}), address, name: 'Attic Mac', model: 'muse', outside: true, key: Buffer.from(wire.publicKey).toString('hex'), sig: Buffer.from(signerOf(key)(wireMessage(wire.publicKey))).toString('hex'), node: Buffer.from(key.publicKey.toBytes()).toString('hex') }] });
    const opened = openRequest(wire, body.sealed);
    read.push(JSON.parse(opened.plaintext.toString('utf8')) as Asked);
    const chunks = [{ choices: [{ index: 0, delta: { content: o.says ?? 'The rent is 940.' } }] }, { choices: [{ index: 0, delta: {}, finish_reason: o.finish ?? 'stop' }] }];
    const lines = [...chunks.map((c) => ({ t: 'box', d: encrypt(opened.key, Buffer.from(JSON.stringify(c))).toString('base64') })), { t: 'paid', cost: '0.000483', inputTokens: 21, outputTokens: 9 }].map((l) => `${JSON.stringify(l)}\n`);
    held.push(...lines);
    return new Response(lines.join(''), o.charge ? { headers: { 'payment-response': Buffer.from(JSON.stringify({ success: true, transaction: tx, network: 'solana:x', payer: address, amount: o.charge })).toString('base64') } } : {});
  };
  const server = paidRouter({ site: deskAt('pays.example'), get, listedKey: async () => key.publicKey.toBytes(), models: async () => ['muse', 'owl'], log: () => undefined });
  servers.push(server);
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const rpc = async (method: string, params: unknown = {}, opts: McpOptions = { paidBy: 'pays.example' }) => ((await handle({ jsonrpc: '2.0', id: 1, method, params }, at, fetch as never, '9', null, opts)) as { result: unknown }).result;
  const tool = async (name: string, args: unknown = {}, opts?: McpOptions) => (await rpc('tools/call', { name, arguments: args }, opts)) as Result;
  return { at, held, read, tx, rpc, tool, node: address };
}
const names = (r: unknown) => (r as { tools: { name: string }[] }).tools.map((t) => t.name);

describe('orrery mcp --paid-by, a private model for an agent with no wallet and no router', () => {
  it('offers what a site pays for, and says so before a tool is called', async () => {
    const r = await open(), shelf = new Shelf(home);
    assert.deepEqual(names(await r.rpc('tools/list')), ['ask', 'models', 'draw']);
    assert.deepEqual(names(await r.rpc('tools/list', {}, { paidBy: 'pays.example', shelf })), ['ask', 'models', 'draw', 'files', 'dates']);
    const { tools } = (await r.rpc('tools/list', {}, { paidBy: 'pays.example', shelf })) as { tools: { description: string; inputSchema: { properties: Record<string, unknown>; required?: string[] } }[] };
    assert.match(tools[0].description, /pays\.example carries it there and pays for the answer, and cannot read it.*you get the answer and never see the file/s);
    assert.deepEqual([Object.keys(tools[0].inputSchema.properties), tools[0].inputSchema.required], [['prompt', 'system', 'model', 'max_tokens', 'link', 'files', 'lines', 'was', 'folder'], ['prompt']]);
    const first = (await r.rpc('initialize', {}, { paidBy: 'pays.example', shelf })) as { instructions?: string };
    assert.match(first.instructions!, /pays\.example pays without being able to read it.*name it in the "files" of ask/s);
    assert.equal('instructions' in ((await r.rpc('initialize', {}, {})) as object), false, 'a router of its own is described as before');
  });

  it('asks with a prompt alone, and says who answered, who paid and who could read what', async () => {
    const r = await open(), said = await r.tool('ask', { prompt: 'What is the rent of the zebra house?' });
    assert.equal(said.isError, undefined);
    assert.equal(said.content[0].text, `The rent is 940.\n\n— answered by Attic Mac (${r.node.slice(0, 6)}…) with muse, $0.000483 paid by pays.example\n— sealed on this computer to the key of the node that answered: pays.example carried a box it cannot open, and the node was not told who asked`);
    assert.deepEqual(r.read[0].messages, [{ role: 'user', content: 'What is the rent of the zebra house?' }]);
    assert.doesNotMatch(r.held.join('\n'), /zebra|rent is/);
    await r.tool('ask', { prompt: 'Hello?', system: 'Be brief.', model: 'owl', max_tokens: 40 });
    assert.deepEqual([r.read[1].messages[0], r.read[1].max_tokens], [{ role: 'system', content: 'Be brief.' }, 40]);
  });

  it('puts a file into the question that the agent never sees', async () => {
    const r = await open({ says: 'It asks for 90 days.' }), opts = { paidBy: 'pays.example', shelf: new Shelf(home) };
    const list = await r.tool('files', {}, opts), said = await r.tool('ask', { prompt: 'How long is the notice?', files: ['lease.txt'] }, opts);
    assert.equal(r.read[0].messages[0].content, 'How long is the notice?\n\n--- lease.txt ---\nTenant: Ada Marsh\nRent: 940 a month\nNotice: 90 days');
    assert.match(said.content[0].text, /^It asks for 90 days\./);
    assert.doesNotMatch(JSON.stringify([list, said]), /Ada Marsh|940 a month/, 'the agent has the name, the size and the answer');
    assert.doesNotMatch(r.held.join('\n'), /Ada Marsh|940 a month|90 days/, 'and the site has a box');
  });

  it('puts the clauses closest to the question in when a contract is longer than the site carries, and tells the agent so', async () => {
    const clause = (i: number) => (i === 640 ? `${i}. LEAVING EARLY. Whoever leaves before the last day pays two months of rent.` : `${i}. UPKEEP. Part ${i} of the house is painted by the side that is named beside it, and by nobody else.`);
    writeFileSync(join(home, 'long.txt'), Array.from({ length: 900 }, (_, i) => clause(i + 1)).join('\n\n'));
    copyFileSync(new URL('./fixtures/papers/chrome.pdf', import.meta.url), join(home, 'lease.pdf'));
    for (const [carries, context, least] of [[16_384, undefined, 14_500], [undefined, undefined, 3_000], [16_384, 3_000, 6_000]] as const) {
      const r = await open({ carries, context }), opts = { paidBy: 'pays.example', shelf: new Shelf(home) };
      const said = await r.tool('ask', { prompt: 'What does it cost to leave early?', files: ['long.txt', 'lease.txt'] }, opts), read = r.read[0].messages[0].content, bytes = Buffer.byteLength(JSON.stringify(r.read[0]));
      assert.ok(bytes <= Math.min(carries ?? 4_096, context ? (context - 400) * 3 : Infinity) && bytes > least, `${bytes} bytes for ${carries} and ${context}`);
      assert.match(read, /^What does it cost to leave early\?\n\n--- long\.txt, the parts of it closest to the question\. \[\u2026\] stands where something was left out ---\n1\. UPKEEP/);
      assert.ok(read.includes('640. LEAVING EARLY') && read.includes('--- lease.txt ---\nTenant: Ada Marsh'), 'the short file is whole');
      assert.match(said.content[0].text, /\n\u2014 long\.txt: [\d,]+ of 1\d,\d{3} words went along, the parts closest to the question$/);
      assert.doesNotMatch(JSON.stringify(said) + r.held.join('\n'), /UPKEEP|LEAVING EARLY|Ada Marsh/);
      assert.equal(r.read.length, 1, 'one answer, paid once');
    }
    const r = await open({ carries: 16_384 }), pdf = await r.tool('ask', { prompt: 'What does it cost to pay late?', files: ['lease.pdf'] }, { paidBy: 'pays.example', shelf: new Shelf(home) });
    assert.match(r.read[0].messages[0].content, /--- lease\.pdf ---\nRESIDENTIAL LEASE[\s\S]*a charge of \$75/);
    assert.doesNotMatch(pdf.content[0].text, /went along/, 'all of a short one did');
    for (const f of ['long.txt', 'lease.pdf']) rmSync(join(home, f));
  });

  it('sends nothing when a file may not go in', async () => {
    const r = await open(), opts = { paidBy: 'pays.example', shelf: new Shelf(home) };
    const out = await r.tool('ask', { prompt: 'x', files: ['../keys.txt'] }, opts), none = await r.tool('ask', { prompt: 'x', files: ['lease.txt'] });
    assert.deepEqual([out.isError, out.content[0].text], [true, 'there is no file ../keys.txt in the folder this server was given. The files tool lists them. Nothing was sent']);
    assert.deepEqual([none.isError, none.content[0].text], [true, 'this server was not given a folder to read files from. Its owner starts it with --files <folder>. Nothing was sent']);
    assert.equal(r.held.length, 0);
  });

  it('works the same for an agent whose router has its own wallet, where the file goes to the node it pays', async () => {
    const sent: { url: string; body: { messages: { content: string }[] } }[] = [];
    const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
    const own = async (url: string, init?: { body?: string }) => { if (init?.body) sent.push({ url, body: JSON.parse(init.body) }); return reply(url.endsWith('/health') ? { ok: true } : { choices: [{ message: { content: 'It asks for 90 days.' } }] }); };
    const opts = { shelf: new Shelf(home) }, ask = async (method: string, params: unknown) => ((await handle({ jsonrpc: '2.0', id: 1, method, params }, 'http://own', own as never, '9', null, opts)) as { result: unknown }).result;
    const listed = names(await ask('tools/list', {}));
    assert.deepEqual([listed[0], listed.at(-1), listed.length > 10], ['ask', 'dates', true]);
    const said = (await ask('tools/call', { name: 'ask', arguments: { model: 'muse', prompt: 'How long is the notice?', files: ['lease.txt'], lines: '3-3' } })) as Result;
    assert.equal(sent[0].body.messages[0].content, 'How long is the notice?\n\n--- lease.txt, lines 3 to 3 of 4 ---\nNotice: 90 days');
    assert.match(said.content[0].text, /^It asks for 90 days\./);
    assert.match(((await ask('tools/call', { name: 'files', arguments: {} })) as Result).content[0].text, /^lease\.txt {2}· {2}\d+ bytes$/);
  });

  it('passes on what a site says when it does not answer, and what an answer that was cut is', async () => {
    const busy = await (await open({ refuses: [429, 'Five questions in ten minutes. Try again soon.'] })).tool('ask', { prompt: 'Hello?' });
    assert.deepEqual([busy.isError, busy.content[0].text], [true, 'no answer: pays.example: Five questions in ten minutes. Try again soon.']);
    assert.match((await (await open({ finish: 'length' })).tool('ask', { prompt: 'Hello?' })).content[0].text, /\n— the answer reached its cap of 9 tokens and stops there$/);
    const r = await open();
    assert.match((await r.tool('ask', { prompt: 'Hello?', model: 'cat' })).content[0].text, /^no answer: pays\.example does not pay for cat\. It answers with muse, owl/);
    assert.deepEqual([(await r.tool('ask', { prompt: ' ' })).content[0].text, (await r.tool('spend')).content[0].text], ['ask needs a prompt', 'spend needs a router of your own: pays.example pays for answers to ask and for pictures, and for nothing else']);
    assert.equal((await r.tool('models')).content[0].text, 'muse\nowl\n\npays.example pays for these. Without a model it picks one');
    assert.match((await r.tool('ask', { prompt: 'a'.repeat(9_000) })).content[0].text, /^no answer: pays\.example carries requests of up to 4,096 bytes, and this one is 9,\d+/);
  });

  it('names the transfer when the wallet of whoever runs it paid a site that charges', async () => {
    const r = await open({ charge: '10000' }), said = (await r.tool('ask', { prompt: 'Hello?' })).content[0].text;
    assert.ok(said.includes(`, $0.01 paid from your wallet to pays.example (${r.tx})`), said);
  });

  it('knows a router without a wallet when it stands in front of one, and never says its answers went unsealed', async () => {
    const r = await open(), before = await r.tool('ask', { model: 'muse', prompt: 'Hello?' }, {});
    assert.match(before.content[0].text, /paid by pays\.example\n— sealed on this computer to the key of the node/);
    assert.deepEqual(names(await r.rpc('tools/list', {}, {})), ['ask', 'models', 'draw']);
    assert.match((await r.tool('ask', { prompt: 'Hello?' }, {})).content[0].text, /^The rent is 940\./, 'and then no model has to be named');
    assert.match((await r.tool('ask', { model: 'muse', prompt: 'Hello?' }, { private: true })).content[0].text, /an enclave whose hardware report was checked, and pays\.example, which pays, picks the node: nothing was sent/);
  });
});

describe('orrery mcp --paid-by as an agent starts it', () => {
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
  const run = (args: string[], lines: unknown[] = []) => new Promise<{ code: number | null; out: string; err: string }>((done) => {
    const p = spawn(process.execPath, ['--import', 'tsx', cli, 'mcp', ...args], { env: { ...process.env, ORRERY_HOME: join(home, 'own') }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('exit', (code) => done({ code, out, err }));
    p.stdin.end(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  });

  it('speaks MCP alone on its output, says in an answer that the site is away, and ends when the agent does', async () => {
    const r = await run(['--paid-by', 'http://127.0.0.1:9', '--files', home], [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ask', arguments: { prompt: 'Hello?' } } }]);
    const said = r.out.trim().split('\n').map((l) => JSON.parse(l) as { id: number; result: { tools?: unknown[]; content?: { text: string }[]; isError?: boolean } });
    assert.deepEqual([r.code, said.map((m) => m.id).sort(), said.find((m) => m.id === 2)?.result.tools?.length], [0, [1, 2, 3], 5]);
    assert.match(said.find((m) => m.id === 3)!.result.content![0].text, /^no answer: .*127\.0\.0\.1:9|^no answer: .*ECONNREFUSED/);
  });

  it('refuses options that need a router of its own, and a folder that is not there', async () => {
    const said = async (...args: string[]) => (await run(args)).err.trim().split('\n')[0];
    assert.match(await said('--paid-by', 'pays.example', '--private'), /--private is for a router of your own, and with --paid-by there is none: pays\.example picks the node and pays/);
    assert.match(await said('--paid-by', 'pays.example', '--files', join(home, 'nowhere')), /--files takes a folder, and there is none at /);
    assert.match(await said('--files'), /--files takes the folder an agent may ask about/);
    assert.match(await said('--invite', 'ana.0000000000000000000000'), /--invite goes with --paid-by/);
  });
});

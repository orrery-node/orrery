// `orrery draw`, and the same for an agent: the words leave sealed to the computer that draws, the picture comes back sealed,
// and the site between them has neither. The node and the site are stand-ins that open and seal with a node's own code.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { deskAt, type Get } from '../src/ask.ts';
import { drawSite, extOf, keepIn, kindOfPicture, nameFor, ratioOf, ratioOfSize, wordsToDraw } from '../src/drawing.ts';
import { signerOf } from '../src/keys.ts';
import { paidByCall, paidByTools } from '../src/mcp-paidby.ts';
import { encrypt, newEnclaveKey, openRequest, wireMessage } from '../src/seal.ts';
import { paidRouter } from '../src/router/paidby.ts';
import { Shelf } from '../src/shelf.ts';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3_000, 7)]), PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d]), Buffer.alloc(900, 3)]);
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex'), BOAT = 'a paper boat on a flooded street at dawn';
const servers: Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });
const open = (handler: Parameters<typeof createServer>[1]) => new Promise<string>((up) => { const s = createServer(handler!); servers.push(s); s.listen(0, '127.0.0.1', () => up(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)); });

type Ask = { model: string; prompt: string; aspect_ratio: string; output_format: string };
const pen = (name: string, o: { gives?: Buffer | null; error?: string } = {}) => ({ name, gives: o.gives === undefined ? JPEG : o.gives, error: o.error, address: Keypair.generate().publicKey.toBase58(), key: Keypair.generate(), wire: newEnclaveKey(), read: [] as Ask[] });
type Pen = ReturnType<typeof pen>;

/** A site that carries the boxes and pays. `held`: every letter that went through its hands. */
function site(nodes: Pen[], o: { draws?: boolean; refuses?: [number, string] } = {}) {
  const held: string[] = [], sent: Record<string, unknown>[] = [];
  const get: Get = async (_url, init) => {
    held.push(init.body);
    const body = JSON.parse(init.body) as { draw?: boolean; pass?: unknown; sealed?: { to: string; model: string; epk: string; box: string } };
    sent.push(body);
    if (!body.sealed) return Response.json({ ...(o.draws === false ? {} : { draws: true }), nodes: nodes.map((n) => ({ address: n.address, name: n.name, model: 'krea-2-turbo', outside: false, key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), node: hex(n.key.publicKey.toBytes()) })) });
    if (o.refuses) return Response.json({ error: o.refuses[1] }, { status: o.refuses[0] });
    const n = nodes.find((x) => x.address === body.sealed!.to)!, opened = openRequest(n.wire, body.sealed);
    n.read.push(JSON.parse(opened.plaintext.toString('utf8')) as Ask);
    const lines: Record<string, unknown>[] = n.error ? [{ t: 'error', error: n.error }] : [{ t: 'box', d: encrypt(opened.key, Buffer.from(JSON.stringify(n.gives ? { data: [{ b64_json: n.gives.toString('base64') }] } : { data: [] }))).toString('base64') }, { t: 'paid', cost: '0.024002', inputTokens: 10, outputTokens: 1_000 }];
    held.push(...lines.map((l) => JSON.stringify(l)));
    return new Response(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  };
  return { held, sent, way: { site: deskAt('pays.example'), get, listedKey: async (a: string) => nodes.find((n) => n.address === a)?.key.publicKey.toBytes() ?? null } };
}

describe('a picture through a site that pays', () => {
  it('is drawn from words the site never had, and opens here', async () => {
    const a = pen('Attic'), s = site([a]), on: unknown[] = [];
    const d = await drawSite({ ...s.way, words: `  ${BOAT} `, ratio: '16:9', on: (e) => on.push(e) });
    assert.deepEqual([d.picture.bytes.equals(JPEG), d.picture.ext, d.cost, d.node.name, d.onChain], [true, 'jpg', '0.024002', 'Attic', true]);
    assert.deepEqual(a.read, [{ model: 'krea-2-turbo', prompt: BOAT, n: 1, aspect_ratio: '16:9', output_format: 'jpeg', response_format: 'b64_json' }]);
    assert.deepEqual(on, [{ name: 'Attic', model: 'krea-2-turbo', onChain: true }]);
    assert.ok(!s.held.join('\n').match(/paper|boat|flooded|dawn|16:9/), 'nothing of it went through the site in letters');
    assert.ok(!s.held.join('\n').includes(JPEG.toString('base64').slice(0, 60)), 'and neither did the picture');
  });

  it('leaves in the same size of box whatever it says', async () => {
    const a = pen('Attic'), s = site([a]);
    for (const words of ['a cat', `a cat ${'and another one '.repeat(50)}`]) await drawSite({ ...s.way, words, ratio: '1:1' });
    const boxes = s.sent.filter((b) => b.sealed).map((b) => (b.sealed as { box: string }).box.length);
    assert.equal(new Set(boxes).size, 1);
  });

  it('asks the next computer when one does not draw, and nobody whose key is not in the listing', async () => {
    const a = pen('Attic', { error: 'Attic did not draw it.' }), liar = pen('Liar'), b = pen('Barn', { gives: PNG }), s = site([a, liar, b]);
    const d = await drawSite({ ...s.way, listedKey: async (x) => (x === liar.address ? new Uint8Array(32) : s.way.listedKey(x)), words: BOAT, ratio: '1:1' });
    assert.deepEqual([d.node.name, d.picture.ext, a.read.length, liar.read.length], ['Barn', 'png', 1, 0]);
    await assert.rejects(drawSite({ ...site([a]).way, words: BOAT, ratio: '1:1' }), /Attic did not draw it/);
    await assert.rejects(drawSite({ ...site([pen('Shed', { gives: null })]).way, words: BOAT, ratio: '1:1' }), /Shed sent no picture back/);
    await assert.rejects(drawSite({ ...site([pen('Hut', { gives: Buffer.from('<svg onload=x>') })]).way, words: BOAT, ratio: '1:1' }), /Hut sent no picture back/, 'what is no picture is not handed on');
    await assert.rejects(drawSite({ ...site([]).way, words: BOAT, ratio: '1:1' }), /no computer that draws is up/);
  });

  it('seals nothing for a site that pays for words alone', async () => {
    const a = pen('Attic'), s = site([a], { draws: false });
    await assert.rejects(drawSite({ ...s.way, words: BOAT, ratio: '1:1' }), /pays\.example pays for answers in words, and not for pictures/);
    assert.deepEqual([s.sent.length, a.read.length], [1, 0]);
  });

  it('sends a wallet to nobody', async () => {
    const a = pen('Attic'), s = site([a]);
    await assert.rejects(drawSite({ ...s.way, words: 'my words legal winner thank year wave sausage worth useful legal winner thank yellow on a cake', ratio: '1:1' }), /opens a wallet|recovery phrase/i);
    assert.equal(s.sent.length, 0);
    assert.throws(() => wordsToDraw('   '), /say what it should show/);
    assert.throws(() => wordsToDraw('x'.repeat(1_001)), /1,001 characters/);
  });
});

describe('names, shapes and kinds', () => {
  it('a file is named for what it shows, and nothing is written over', () => {
    assert.deepEqual([nameFor('A paper boat on a flooded street, at dawn!', 'jpg'), nameFor('\u2026', 'png'), nameFor('../../etc/passwd', 'jpg'), nameFor('\uace0\uc591\uc774 \ud55c \ub9c8\ub9ac', 'jpg')], ['paper-boat-flooded-street-dawn.jpg', 'picture.png', 'etc-passwd.jpg', '\uace0\uc591\uc774-\ud55c-\ub9c8\ub9ac.jpg']);
    const dir = mkdtempSync(join(tmpdir(), 'draw-'));
    assert.deepEqual([keepIn(dir, 'cat.jpg', JPEG), keepIn(dir, 'cat.jpg', PNG), keepIn(dir, 'cat.jpg', PNG)], ['cat.jpg', 'cat-2.jpg', 'cat-3.jpg']);
    assert.ok(readFileSync(join(dir, 'cat.jpg')).equals(JPEG));
    assert.throws(() => keepIn(join(dir, 'nowhere'), 'cat.jpg', JPEG), /is not there/);
  });

  it('a shape is one of three names or a ratio, and a size finds the ratio nearest to it', () => {
    assert.deepEqual([undefined, 'wide', 'square', 'tall', '3:2'].map(ratioOf), ['16:9', '16:9', '1:1', '9:16', '3:2']);
    for (const no of ['round', '0:1', 'constructor', '16:9; x']) assert.throws(() => ratioOf(no), /the shape is wide, square or tall/, no);
    assert.deepEqual(['1024x1024', '1536x1024', '1024x1536', '1792x1024', '1920x1080', 'auto', undefined].map(ratioOfSize), ['1:1', '3:2', '2:3', '16:9', '16:9', null, null]);
  });

  it('knows a picture by how it begins', () => {
    assert.deepEqual([JPEG, PNG, Buffer.from('RIFF0000WEBPVP8 '), Buffer.from('GIF89a')].map((b) => kindOfPicture(b)?.ext ?? null), ['jpg', 'png', 'webp', null]);
    assert.deepEqual(['a.JPG', 'b.jpeg', 'c.png', 'd.webp', 'e.gif', 'f'].map(extOf), ['jpg', 'jpg', 'png', 'webp', null, null]);
  });
});

describe('the address AI tools use, with a site that pays', () => {
  const at = async (s: ReturnType<typeof site>, more = {}) => {
    const r = paidRouter({ ...s.way, models: async () => ['muse'], log: () => {}, ...more });
    servers.push(r);
    await new Promise<void>((up) => r.listen(0, '127.0.0.1', up));
    return `http://127.0.0.1:${(r.address() as AddressInfo).port}`;
  };
  const ask = async (url: string, body: unknown, headers = {}) => { const r = await fetch(`${url}/v1/images/generations`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }); return { status: r.status, h: r.headers, j: (await r.json()) as { data?: { b64_json: string }[]; model?: string; error?: { message: string } } }; };

  it('draws for whatever asks the way OpenAI\u2019s libraries do, and uses up no answer of a key', async () => {
    const a = pen('Attic'), s = site([a]), url = await at(s, { pass: { next: () => assert.fail('an answer of the key was taken'), spent: () => {} } });
    const r = await ask(url, { model: 'gpt-image-1', prompt: BOAT, size: '1536x1024', user: 'jo@home.example' });
    assert.deepEqual([r.status, r.j.data!.length, Buffer.from(r.j.data![0].b64_json, 'base64').equals(JPEG), r.j.model, r.h.get('x-orrery-paid-by'), r.h.get('x-orrery-cost')], [200, 1, true, 'krea-2-turbo', 'pays.example', '0.024002']);
    assert.deepEqual([a.read[0].aspect_ratio, JSON.stringify(a.read[0]).includes('jo@')], ['3:2', false]);
  });

  it('says what it does not do, and sends nothing then', async () => {
    const a = pen('Attic'), s = site([a]), url = await at(s);
    for (const [body, why] of [[{ prompt: BOAT, n: 2 }, /one picture at a time/], [{ n: 1 }, /does not say what to draw/], [{ prompt: BOAT, image: 'x' }, /takes none along/], [{ prompt: BOAT, aspect_ratio: 'round' }, /the shape is/], [{ prompt: BOAT, model: 'krea-2-turbo:private' }, /enclave/]] as const) {
      const r = await ask(url, body);
      assert.equal(r.status, 400); assert.match(r.j.error!.message, why);
    }
    assert.equal(s.sent.length, 0);
    const full = await ask(await at(site([a], { refuses: [429, '3 pictures a day for one address, and this one has had them.'] })), { prompt: BOAT });
    assert.deepEqual([full.status, /3 pictures a day/.test(full.j.error!.message)], [429, true]);
  });

  it('an agent gets the picture, and a file of it in the folder it was given', async () => {
    const a = pen('Attic'), s = site([a]), url = await at(s), dir = mkdtempSync(join(tmpdir(), 'draw-')), shelf = new Shelf(dir);
    const call = (args: Record<string, unknown>, sh?: Shelf) => paidByCall('draw', args, url, fetch as never, 'pays.example', sh);
    const r = await call({ prompt: BOAT, shape: 'tall', save_as: 'hero.png' }, shelf);
    const [image, text] = r.content as [{ type: string; data: string; mimeType: string }, { text: string }];
    assert.deepEqual([image.type, image.mimeType, Buffer.from(image.data, 'base64').equals(JPEG), a.read[0].aspect_ratio], ['image', 'image/jpeg', true, '9:16']);
    assert.match(text.text, /^saved as hero\.jpg in the folder[\s\S]*drawn by Attic[\s\S]*paid by pays\.example[\s\S]*the node that drew it/, 'named for what came');
    assert.deepEqual(readdirSync(dir), ['hero.jpg']);
    const twice = await call({ prompt: BOAT, save_as: 'hero.jpg' }, shelf), out = await call({ prompt: BOAT, save_as: '../hero' }, shelf);
    assert.match((twice.content[1] as { text: string }).text, /^not saved: there is a hero\.jpg/); assert.match((out.content[1] as { text: string }).text, /^not saved: save_as takes a plain name/);
    assert.deepEqual([twice.content[0].type, readdirSync(dir)], ['image', ['hero.jpg']]);
    assert.deepEqual([(await call({})).isError, (await call({ prompt: BOAT, shape: 'round' })).isError], [true, true]);
    const tool = (sh?: Shelf) => paidByTools('pays.example', sh).find((t) => t.name === 'draw')! as { inputSchema: { properties: object } };
    assert.deepEqual([Object.keys(tool().inputSchema.properties), Object.keys(tool(shelf).inputSchema.properties)], [['prompt', 'shape'], ['prompt', 'shape', 'save_as']]);
  });
});

describe('the command, through a router of one\u2019s own', () => {
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), tsx = fileURLToPath(new URL('../node_modules/.bin/tsx', import.meta.url));
  const run = (cwd: string, args: string[]) => new Promise<{ code: number; out: string; err: string }>((done) => { const p = execFile(tsx, [cli, 'draw', ...args], { cwd, env: { ...process.env, ORRERY_ROUTER_URL: '', NO_COLOR: '1' } }, (e, out, err) => done({ code: e ? Number(e.code) || 1 : 0, out, err })); p.stdin?.end(); });

  it('asks the model that draws for the least, and keeps the picture under a name of its own', async () => {
    const asked: Ask[] = [], dir = mkdtempSync(join(tmpdir(), 'draw-'));
    const router = await open((req, res) => {
      const say = (s: number, b: unknown, h = {}) => void res.writeHead(s, { 'content-type': 'application/json', ...h }).end(JSON.stringify(b));
      if (req.url === '/v1/models') return say(200, { data: [{ id: 'muse' }, { id: 'dear', kind: 'image', pricing: { completion_per_million: 90 } }, { id: 'krea-2-turbo', kind: 'image', pricing: { completion_per_million: 24 } }] });
      let t = ''; req.on('data', (c) => (t += c)).on('end', () => { const a = JSON.parse(t) as Ask; asked.push(a); if (/news/.test(a.prompt)) return say(403, { error: { message: 'Attic does not draw that.' } }); say(200, { data: [{ b64_json: (a.output_format === 'png' ? PNG : JPEG).toString('base64') }] }, { 'x-orrery-cost': '0.024', 'x-orrery-provider-name': 'Attic%20Mac' }); });
    });
    const one = await run(dir, [BOAT, '--router', router]);
    assert.equal(one.code, 0, one.err);
    assert.match(one.err, /drawn +paper-boat-flooded-street-dawn\.jpg, 3 KB\n[\s\S]*paid +\$0\.024 from your wallet to Attic Mac/);
    const two = JSON.parse((await run(dir, [BOAT, '--router', router, '--shape', 'tall', '--out', 'hero.png', '--json'])).out) as { file: string; node: string };
    assert.deepEqual([two.file.endsWith('/hero.png'), two.node], [true, 'Attic Mac']);
    assert.deepEqual([asked.map((a) => [a.model, a.aspect_ratio, a.output_format]), readdirSync(dir).sort()], [[['krea-2-turbo', '16:9', 'jpeg'], ['krea-2-turbo', '9:16', 'png']], ['hero.png', 'paper-boat-flooded-street-dawn.jpg']]);
    // What can't be kept is not asked for, and so not paid for.
    writeFileSync(join(dir, 'mine.jpg'), 'x');
    for (const [args, why] of [[['--out', 'mine.jpg'], /is there already/], [['--out', 'x.gif'], /ends in \.jpg, \.png or \.webp/], [['--out', 'nowhere/x.jpg'], /folder for nowhere\/x\.jpg is not there/], [['--shape', 'round'], /the shape is/]] as const) {
      const r = await run(dir, [BOAT, '--router', router, ...args]);
      assert.notEqual(r.code, 0); assert.match(r.err, why);
    }
    assert.equal(asked.length, 2);
    const no = await run(dir, ['somebody in a news photo', '--router', router]);
    assert.notEqual(no.code, 0); assert.match(no.err, /Attic does not draw that/);
  });
});

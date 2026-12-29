// `orrery ask --talk`: a talk kept in a file in a terminal, and gone on with by the computer that heard the rest.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { encrypt, newEnclaveKey, openRequest, wireMessage } from '../src/seal.ts';
import { talkOf, talkText, type Talk } from '../src/talk.ts';
import { keepTalk, openBook } from '../src/talkfile.ts';
import { attachWords } from '../../web/src/lib/attach.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { readSealed } from '../../web/src/lib/passon.ts';

const skip = process.platform === 'win32';
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const dir = mkdtempSync(join(tmpdir(), 'talk-')), at = (name: string) => join(dir, name);
const MAC = '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg';
const talk = (more: Partial<Talk> = {}): Talk => ({ on: '29 December 2026', heard: { name: 'Porch Node', address: MAC, model: 'muse', outside: true }, turns: [{ q: 'Do I tell my boss?', a: 'Not yet.' }], also: [], ...more });

describe('the file a talk is kept in', () => {
  it('is new, or goes on, and is for its owner alone', { skip }, () => {
    assert.deepEqual(openBook(at('new.txt')), { path: at('new.txt'), name: 'new.txt', talk: null });
    writeFileSync(at('empty.txt'), '\n');
    assert.equal(openBook(at('empty.txt')).talk, null);
    keepTalk(at('kept.txt'), talk());
    assert.deepEqual(openBook(at('kept.txt')).talk, talk());
    assert.equal(statSync(at('kept.txt')).mode & 0o777, 0o600);
    assert.match(readFileSync(at('kept.txt'), 'utf8'), /^A talk with private AI, kept by orrery ask on 29 December 2026\n/);
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.part')), [], 'and no half of it is left beside it');
  });

  it('is never somebody\u2019s own file, and says what is wrong before anything is asked', { skip }, () => {
    writeFileSync(at('letter.txt'), 'Dear Sir,\n');
    assert.throws(() => openBook(at('letter.txt')), /^Error: letter\.txt is there already and is not a saved talk, so it was left as it is\. Name a new file$/);
    assert.equal(readFileSync(at('letter.txt'), 'utf8'), 'Dear Sir,\n');
    writeFileSync(at('cut.txt'), talkText(talk()).replace(/Address: .*/, 'Address: gone'));
    assert.throws(() => openBook(at('cut.txt')), /can\u2019t be opened: something in the file was changed/);
    mkdirSync(at('folder'));
    assert.throws(() => openBook(at('folder')), /^Error: folder could not be opened$/);
    assert.throws(() => openBook(at('nowhere/boss.txt')), /^Error: there is no folder .*nowhere to keep the talk in, or nothing may be written there$/);
    if (process.getuid?.() !== 0) {
      mkdirSync(at('locked'));
      chmodSync(at('locked'), 0o500);
      assert.throws(() => openBook(at('locked/boss.txt')), /or nothing may be written there$/);
      chmodSync(at('locked'), 0o700);
    }
    for (const f of [undefined, '', '--json']) assert.throws(() => openBook(f), /^Error: --talk takes the name of the file to keep the talk in, like --talk boss\.txt$/);
  });

  it('is read the same way by the page and by the terminal', () => {
    assert.equal(readFileSync(new URL('../src/talk.ts', import.meta.url), 'utf8'), readFileSync(new URL('../../web/src/lib/talk.ts', import.meta.url), 'utf8'));
    for (const from of ['saved from orrerynode.com', 'kept by orrery ask']) assert.deepEqual(talkOf(talkText(talk(), from)), talk());
    assert.deepEqual(talkOf(talkText(talk({ names: true }))), talk({ names: true }));
  });
});

type Said = { role: string; content: string };
/** Computers behind a site on a port of this one: what each of them read, and which of them are off. */
async function network(names: string[], open: Server[]) {
  const nodes = names.map((name) => ({ name, wire: newEnclaveKey(), key: Keypair.generate(), address: Keypair.generate().publicKey.toBase58(), read: [] as Said[][], off: false, says: 'It is fine.' }));
  const lookups: string[] = [], held: string[] = [];
  const s = createServer((req, res) => {
    if (req.url !== '/api/try') return void res.writeHead(500).end();
    let raw = '';
    req.on('data', (d) => (raw += d)).on('end', () => {
      held.push(raw);
      const body = JSON.parse(raw) as { to?: string | null; node?: string; not?: string[]; sealed?: unknown };
      if ('to' in body) {
        lookups.push(raw);
        const up = nodes.filter((n) => !n.off && (!body.node || n.address === body.node) && !body.not?.includes(n.address));
        return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ nodes: up.map((n) => ({ address: n.address, name: n.name, model: 'muse', outside: true, key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), node: hex(n.key.publicKey.toBytes()) })) }));
      }
      const sealed = readSealed(body.sealed)!, n = nodes.find((x) => x.address === sealed.to)!, opened = openRequest(n.wire, sealed);
      n.read.push((JSON.parse(opened.plaintext.toString('utf8')) as { messages: Said[] }).messages);
      const line = (e: unknown) => res.write(`${JSON.stringify(e)}\n`), box = (v: unknown) => encrypt(opened.key, Buffer.from(JSON.stringify(v))).toString('base64');
      res.writeHead(200);
      line({ t: 'node', name: n.name, address: n.address, outside: true, sealed: 'browser', ms: 4 });
      line({ t: 'box', d: box({ choices: [{ delta: { content: n.says }, finish_reason: 'stop' }] }) });
      line({ t: 'paid', cost: '0.000483', inputTokens: 21, outputTokens: 9 });
      res.end();
    });
  });
  open.push(s);
  await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
  const host = `127.0.0.1:${(s.address() as AddressInfo).port}`;
  return { nodes, lookups, held, by: `--paid-by http://${host} --rpc http://${host}/rpc` };
}

describe('orrery ask --talk', { skip }, () => {
  const open: Server[] = [];
  after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), tsx = import.meta.resolve('tsx');
  const run = (line: string) => new Promise<{ out: string; err: string; code: number | null }>((done) => {
    const p = spawn('/bin/sh', ['-c', line.replaceAll('$O', `"${process.execPath}" --import "${tsx}" "${cli}"`)], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORRERY_HOME: '/nonexistent', NO_COLOR: '1' } });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => done({ out, err, code }));
  });
  const words = (m: Said[]) => m.map((x) => x.content);

  it('keeps the first question, and takes the next one to the computer that heard it, days later or not', async () => {
    const net = await network(['Porch Node', 'Other Node'], open), [porch, other] = net.nodes;
    const one = await run(`$O ask ${net.by} --talk boss.txt "Do I tell my boss?"`);
    assert.deepEqual([one.out, one.code], ['It is fine.\n', 0], one.err);
    assert.match(one.err, /talk +kept in boss\.txt on this computer/);
    const kept = talkOf(readFileSync(at('boss.txt'), 'utf8'))!;
    assert.deepEqual([kept.heard, kept.turns, kept.names], [{ name: 'Porch Node', address: porch.address, model: 'muse', outside: false }, [{ q: 'Do I tell my boss?', a: 'It is fine.' }], undefined]);
    assert.doesNotMatch(readFileSync(at('boss.txt'), 'utf8'), /does not run/, 'another site cannot say which computers orrerynode.com runs');
    porch.says = 'Next week.';
    const two = await run(`$O ask ${net.by} --talk boss.txt "And when?"`);
    assert.equal(two.out, 'Next week.\n', two.err);
    assert.match(two.err, /talk +boss\.txt from .+, 1 question so far/);
    assert.deepEqual(porch.read.map(words), [['Do I tell my boss?'], ['Do I tell my boss?', 'It is fine.', 'And when?']]);
    assert.equal(net.lookups.at(-1), `{"to":"muse","node":"${porch.address}"}`, 'the site is asked for that computer and no other');
    assert.equal(other.read.length, 0);
    assert.deepEqual(talkOf(readFileSync(at('boss.txt'), 'utf8'))!.turns.map((t) => t.q), ['Do I tell my boss?', 'And when?']);
    assert.doesNotMatch(net.held.join('\n'), /boss|week/i, 'and the site had no word of it in its hands');
  });

  it('asks nobody when that computer is off, until another one is wanted', async () => {
    const net = await network(['Porch Node', 'Other Node'], open), [porch, other] = net.nodes;
    keepTalk(at('off.txt'), talk({ heard: { name: 'Porch Node', address: porch.address, model: 'muse', outside: true } }));
    porch.off = true;
    const before = readFileSync(at('off.txt'), 'utf8'), gone = await run(`$O ask ${net.by} --talk off.txt "And when?"`);
    assert.deepEqual([gone.out, gone.code], ['', 1]);
    assert.match(gone.err, /the computer that heard the rest is not answering right now, so nothing was asked\. With --another another computer reads the talk and goes on/);
    assert.deepEqual([other.read.length, readFileSync(at('off.txt'), 'utf8')], [0, before]);
    const on = await run(`$O ask ${net.by} --talk off.txt --another "And when?"`);
    assert.equal(on.out, 'It is fine.\n', on.err);
    assert.deepEqual(other.read.map(words), [['Do I tell my boss?', 'Not yet.', 'And when?']]);
    const kept = talkOf(readFileSync(at('off.txt'), 'utf8'))!;
    assert.deepEqual([kept.heard.address, kept.turns.length], [other.address, 2], 'from here it is with the other one');
  });

  it('keeps the file it is about with it, and sends what is close to every question', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes;
    await run(`printf 'Rent is due on the third.\\nA late rent costs $75.\\n' | $O ask ${net.by} --talk rent.txt "When is it due?"`);
    assert.equal(talkOf(readFileSync(at('rent.txt'), 'utf8'))!.turns[0].file?.text, 'Rent is due on the third.\nA late rent costs $75.');
    const more = await run(`$O ask ${net.by} --talk rent.txt "And if I am late?"`);
    assert.equal(more.code, 0, more.err);
    assert.deepEqual(words(porch.read[1]), ['When is it due?', 'It is fine.', 'And if I am late?\n\nRent is due on the third.\nA late rent costs $75.']);
    assert.equal(talkOf(readFileSync(at('rent.txt'), 'utf8'))!.turns.filter((t) => t.file).length, 1, 'once, not with every question');
    // A question that is the whole of what was piped is no file.
    await run(`echo "Is a goat a pet?" | $O ask ${net.by} --talk goat.txt`);
    assert.deepEqual(talkOf(readFileSync(at('goat.txt'), 'utf8'))!.turns, [{ q: 'Is a goat a pet?', a: 'It is fine.' }]);
    const beside = await run(`echo "another file" | $O ask ${net.by} --talk rent.txt "And this?"`);
    assert.match(beside.err, /rent\.txt goes on with what is in it, so nothing goes in the pipe beside it\. For another file, start another talk/);
    assert.equal(porch.read.length, 3);
  });

  it('keeps the names here for as long as the talk goes on, by the same stand-ins', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes;
    await run(`printf 'Tenant: Odalys Brennecke, 218 Tarrow Street.\\nThe tenant, Odalys Brennecke, pays $1,450 a month.\\n' | $O ask ${net.by} --keep-names --talk lease.txt "What does Odalys Brennecke pay?"`);
    const first = words(porch.read[0]).join('\n'), as = /What does (.+?) pay\?/.exec(first)![1];
    assert.doesNotMatch(first, /Odalys|Brennecke/);
    porch.says = `${as} pays on the third.`;
    const text = readFileSync(at('lease.txt'), 'utf8');
    assert.match(text, /^Names: stay on my computer$/m);
    assert.match(text, /What does Odalys Brennecke pay\?/, 'the file is the owner\u2019s, with the real names');
    // Nobody has to say it twice.
    const more = await run(`$O ask ${net.by} --talk lease.txt "When does Odalys Brennecke pay?"`);
    assert.equal(more.out, 'Odalys Brennecke pays on the third.\n', more.err);
    const second = words(porch.read[1]).join('\n');
    assert.doesNotMatch(second, /Odalys|Brennecke/);
    assert.ok(second.includes(`What does ${as} pay?`) && second.includes(`When does ${as} pay?`), 'the same one stands for them');
  });

  it('goes on from a talk the page saved, with what stayed in the browser staying here', async () => {
    const net = await network(['Porch Node'], open), [porch] = net.nodes;
    const file = keepBack(attachWords('lease.pdf', 'Tenant: Odalys Brennecke, 218 Tarrow Street.\nThe tenant, Odalys Brennecke, pays $1,450 a month.'));
    writeFileSync(at('page.txt'), talkText(talk({ heard: { name: 'Porch Node', address: porch.address, model: 'muse', outside: true }, turns: [{ q: 'What does Odalys Brennecke pay?', a: 'Odalys Brennecke pays $1,450.', file }] })));
    const r = await run(`$O ask ${net.by} --talk page.txt "And in a year?"`);
    assert.equal(r.code, 0, r.err);
    const sent = words(porch.read[0]).join('\n');
    assert.doesNotMatch(sent, /Odalys|Brennecke|Tarrow/);
    assert.match(sent, /pays \$1,450 a month/);
    assert.match(readFileSync(at('page.txt'), 'utf8'), /The file lease\.pdf, for the browser to read/);
  });

  it('says what does not go with it, before anybody is asked', async () => {
    const net = await network(['Porch Node'], open);
    keepTalk(at('on.txt'), talk());
    keepTalk(at('inside.txt'), talk({ heard: { name: 'Vault', address: MAC, model: 'muse:private', outside: false } }));
    writeFileSync(at('mine.txt'), 'my own notes');
    mkdirSync(at('papers'), { recursive: true });
    const lines: [string, RegExp][] = [
      ['--talk x.txt --folder papers "Hi"', /--folder does not go with --talk/], ['--talk x.txt --statements papers "Hi"', /--statements does not go with --talk/],
      ['--talk x.txt --look "Hi"', /--look does not go with --talk/], ['--talk x.txt --each papers "Hi"', /--talk does not go with --each/],
      ['--talk on.txt --was mine.txt "Hi"', /on\.txt goes on with what is in it\. For another contract, start another talk/], ['--another "Hi"', /--another goes with --talk and a talk that has begun/],
      ['--talk new2.txt --another "Hi"', /--another goes with --talk and a talk that has begun/], ['--talk mine.txt "Hi"', /mine\.txt is there already and is not a saved talk/],
      ['--talk inside.txt "Hi"', /the model in inside\.txt ran inside an enclave, and only your own router checks one\. Go on without --paid-by/],
    ];
    const said = await Promise.all(lines.map(([args]) => run(`$O ask ${net.by} ${args}`)));
    said.forEach((r, i) => { assert.match(r.err, lines[i][1]); assert.deepEqual([r.out, r.code], ['', 1]); });
    assert.deepEqual([net.held, readFileSync(at('mine.txt'), 'utf8'), existsSync(at('new2.txt'))], [[], 'my own notes', false]);
  });

  it('is kept by your own router too, which asks the same computer again', async () => {
    const seen: { pin: string | undefined; model: string; said: string[] }[] = [], SEED = '7UHevY47LgbJv9hz4iymecR8FURy27jX55KYb1sxytZS';
    let gone = false, through = false;
    const s = createServer((req, res) => {
      if (req.url === '/v1/models') return void res.end(JSON.stringify({ data: [{ id: 'gpt-oss-120b' }, { id: 'muse' }] }));
      let raw = '';
      req.on('data', (d) => (raw += d)).on('end', () => {
        const b = JSON.parse(raw) as { model: string; messages: Said[] }, pin = req.headers['x-orrery-provider'] as string | undefined;
        const no = (status: number, message: string) => void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message } }));
        if (pin && through) return no(400, 'this request asks for one node by name, and pays.example, which pays, picks the node: nothing was sent');
        if (pin && gone) return no(404, `no provider on the network serves muse as ${pin}`);
        seen.push({ pin, model: b.model, said: words(b.messages) });
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Yes.' }, finish_reason: 'stop' }] })}\n\n`);
        res.end(`: orrery ${JSON.stringify({ node: gone ? 'Orrery Seed' : 'Porch Node', provider: gone ? SEED : MAC, model: b.model, cost: '0.0001', ttftMs: 1, wire: true })}\n\ndata: [DONE]\n\n`);
      });
    });
    open.push(s);
    await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
    const at2 = `--router http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    const one = await run(`$O ask ${at2} --model muse --talk own.txt "Hi?"`);
    assert.equal(one.out, 'Yes.\n', one.err);
    assert.deepEqual(talkOf(readFileSync(at('own.txt'), 'utf8'))?.heard, { name: 'Porch Node', address: MAC, model: 'muse', outside: false });
    await run(`$O ask ${at2} --talk own.txt "Again?"`);
    assert.deepEqual(seen.at(-1), { pin: MAC, model: 'muse', said: ['Hi?', 'Yes.', 'Again?'] }, 'the model that heard it, and not the one it would pick anew');
    gone = true;
    const off = await run(`$O ask ${at2} --talk own.txt "And now?"`);
    assert.match(off.err, /the computer that heard the rest is not answering right now, so nothing was asked\. With --another/);
    const other = await run(`$O ask ${at2} --talk own.txt --another "And now?"`);
    assert.equal(other.code, 0, other.err);
    assert.deepEqual([seen.at(-1)!.pin, talkOf(readFileSync(at('own.txt'), 'utf8'))?.heard.name], [undefined, 'Orrery Seed']);
    // A router that asks through a site cannot be told which computer.
    through = true;
    assert.match((await run(`$O ask ${at2} --talk own.txt "Still there?"`)).err, /your router asks through pays\.example, which picks the computer itself\. Go on through the site: .*ask --talk own\.txt --paid-by pays\.example/);
  });
});

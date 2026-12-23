import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { knownUpstreams, KNOWN_UPSTREAMS, NoUpstream, type Found } from '../src/provider/init.ts';
import { modelAsk, modelServer } from '../src/provider/join.ts';
import { modelThatFits, noRoom, ollamaStart, ownComputer, progressLine, pullAnswer, pullModel, pullOffer, pullShown, type Progress } from '../src/provider/pull.ts';

const GiB = 2 ** 30, GB = 1e9;

/** An Ollama that answers /api/pull with these lines, cut at odd places as a network does. */
async function ollama(handler: RequestListener, use: (baseUrl: string) => Promise<void>) {
  const s = createServer(handler);
  await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
  try {
    await use(`http://127.0.0.1:${(s.address() as AddressInfo).port}/v1`);
  } finally {
    s.closeAllConnections();
    s.close();
  }
}
const lines = (...l: object[]): RequestListener => (_req, res) => {
  const all = `${l.map((x) => JSON.stringify(x)).join('\n')}\n`;
  res.writeHead(200, { 'content-type': 'application/x-ndjson' });
  for (let i = 0; i < all.length; i += 37) res.write(all.slice(i, i + 37));
  res.end();
};

describe('the first model, downloaded by orrery join', () => {
  it('is one that leaves half of the memory free and fits on the disk', () => {
    assert.deepEqual(modelThatFits(32 * GiB, null), ['gpt-oss:20b', 14]);
    assert.deepEqual(modelThatFits(32 * GiB, 500 * GB), ['gpt-oss:20b', 14]);
    assert.deepEqual(modelThatFits(32 * GiB, 15 * GB), ['llama3.1:8b', 4.9], '14 GB does not go on a disk with 15 left');
    assert.deepEqual(modelThatFits(32 * GiB, 3 * GB), ['llama3.2:3b', 2]);
    assert.equal(modelThatFits(32 * GiB, 2 * GB), null);
    assert.deepEqual(modelThatFits(2 * GiB, null), ['llama3.2:3b', 2]);
  });

  it('is offered only for an Ollama on this computer, whose memory and disk are known', () => {
    for (const here of ['http://127.0.0.1:11434/v1', 'http://localhost:11434/v1', 'http://[::1]:11434/v1']) assert.equal(ownComputer(here), true, here);
    for (const other of ['http://192.168.10.5:11434/v1', 'https://ollama.example.com/v1', 'http://127.0.0.1.example.com/v1']) assert.equal(ownComputer(other), false, other);
  });

  it('is asked for once, and the answer can be another model or none', () => {
    assert.match(pullOffer({ memoryBytes: 16 * GiB, model: 'llama3.1:8b', gb: 4.9 }), /With its 16 GB of memory this computer can serve llama3\.1:8b, about 4\.9 GB to download\./);
    for (const yes of ['', ' ', 'y', 'YES']) assert.equal(pullAnswer(yes, 'llama3.1:8b'), 'llama3.1:8b');
    for (const no of ['n', 'No']) assert.equal(pullAnswer(no, 'llama3.1:8b'), null);
    assert.equal(pullAnswer('qwen3:8b', 'x'), 'qwen3:8b');
    assert.equal(pullAnswer('ollama pull hf.co/org/Some-Model_GGUF:Q4_K_M', 'x'), 'hf.co/org/Some-Model_GGUF:Q4_K_M');
    for (const odd of ['what is this', 'a;b', '../x', '-rf', 'a b']) assert.throws(() => pullAnswer(odd, 'llama3.1:8b'), /is not a model\u2019s name/, odd);
  });

  it('asks Ollama itself, adds up its parts, and is done at its word', async () => {
    let asked: { method?: string; url?: string; body?: unknown } = {};
    const steps = lines({ status: 'pulling manifest' }, { status: 'pulling a', digest: 'a', total: 100 }, { status: 'pulling a', digest: 'a', total: 100, completed: 60 },
      { status: 'pulling b', digest: 'b', total: 20, completed: 5 }, { status: 'pulling a', digest: 'a', total: 100, completed: 100 }, { status: 'pulling b', digest: 'b', total: 20, completed: 20 }, { status: 'verifying sha256 digest' }, { status: 'success' });
    await ollama(async (req, res) => {
      const parts: Buffer[] = [];
      for await (const c of req) parts.push(c as Buffer);
      asked = { method: req.method, url: req.url, body: JSON.parse(Buffer.concat(parts).toString()) };
      steps(req, res);
    }, async (baseUrl) => {
      const seen: Progress[] = [];
      await pullModel(baseUrl, 'llama3.1:8b', { onProgress: (p) => seen.push(p) });
      assert.deepEqual(asked, { method: 'POST', url: '/api/pull', body: { model: 'llama3.1:8b', stream: true } });
      assert.deepEqual(seen, [{ done: 0, total: 100 }, { done: 60, total: 100 }, { done: 65, total: 120 }, { done: 105, total: 120 }, { done: 120, total: 120 }]);
    });
  });

  it('says why when Ollama refuses, stops early or goes quiet', async () => {
    await ollama(lines({ status: 'pulling manifest' }, { error: 'pull model manifest: file does not exist' }), (at) => assert.rejects(pullModel(at, 'nope'), /pull model manifest: file does not exist/));
    await ollama((_q, res) => { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"no space left on device"}'); }, (at) => assert.rejects(pullModel(at, 'm'), /no space left on device/));
    await ollama((_q, res) => { res.writeHead(404); res.end('gone'); }, (at) => assert.rejects(pullModel(at, 'm'), /Ollama answered 404/));
    await ollama(lines({ status: 'pulling a', digest: 'a', total: 100, completed: 60 }), (at) => assert.rejects(pullModel(at, 'm'), /ended the download before it was complete/));
    await ollama((_q, res) => { res.writeHead(200); res.write('{"status":"pulling manifest"}\n'); }, (at) => assert.rejects(pullModel(at, 'm', { silenceMs: 60 }), /Ollama said nothing for/));
  });

  it('shows how far it is: over one line on a terminal, a line a quarter in a log', () => {
    assert.equal(progressLine('m', { done: 1.9 * GB, total: 4.9 * GB }, 24e6), 'm: 1.9 of 4.9 GB, 38%, 24 MB/s, 2 min left');
    assert.equal(progressLine('m', { done: 4.8 * GB, total: 4.9 * GB }, 24e6), 'm: 4.8 of 4.9 GB, 97%, 24 MB/s, 4 s left');
    assert.equal(progressLine('m', { done: 0, total: 4.9 * GB }, null), 'm: 0.0 of 4.9 GB, 0%');
    assert.equal(progressLine('m', { done: 4.9 * GB, total: 4.9 * GB }, 24e6), 'm: 4.9 of 4.9 GB, 100%, 24 MB/s');
    let at = 0;
    const out: string[] = [], tty = pullShown('m', { tty: true, write: (s) => out.push(s), now: () => at });
    for (let i = 0; i <= 40; i++, at += 100) tty.on({ done: i * 0.1 * GB, total: 4 * GB });
    tty.end();
    assert.ok(out.length < 20, `${out.length} writes`);
    assert.ok(out.slice(0, -1).every((s) => s.startsWith('\r')) && out.at(-1) === '\n');
    assert.match(out.at(-2)!, /4\.0 of 4\.0 GB, 100%/);
    const log: string[] = [], quiet = pullShown('m', { tty: false, write: (s) => log.push(s), now: () => (at += 1000) });
    quiet.on({ done: 1000, total: 1000 });
    for (let i = 0; i <= 100; i++) quiet.on({ done: i * 0.04 * GB, total: 4 * GB });
    quiet.end();
    assert.deepEqual(log.map((l) => /(\d+)%/.exec(l)![1]), ['25', '50', '75', '100']);
  });
});

describe('orrery join and an Ollama with no model in it', () => {
  const empty = () => Promise.reject(new NoUpstream('no models yet', 'Ollama', 'http://127.0.0.1:11434/v1')), found: Found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['llama3.1:8b'] };
  const room = { memoryBytes: 16 * GiB, freeBytes: 200 * GB, everyMs: 1 };

  it('has it download one and goes on, with nothing left to do in another window', async () => {
    const said: string[] = [], pulled: string[] = [];
    let has = false;
    assert.equal(await modelServer(() => (has ? Promise.resolve(found) : empty()), { ...room, say: (l) => said.push(l), pull: async (at) => { pulled.push(at); return (has = true); } }), found);
    assert.deepEqual(pulled, ['http://127.0.0.1:11434/v1']);
    assert.deepEqual(said, ['Ollama serves llama3.1:8b now. Going on']);
  });

  it('asks once: after a no, or a download that failed, it says how to do it by hand and waits', async () => {
    const said: string[] = [];
    let looks = 0, asked = 0;
    await modelServer(() => (++looks > 5 ? Promise.resolve(found) : empty()), { ...room, say: (l) => said.push(l), pull: async () => { asked++; return false; } });
    assert.equal(asked, 1);
    assert.deepEqual(said, [modelAsk('Ollama', room), 'Ollama serves llama3.1:8b now. Going on']);
  });

  it('leaves one thing to do where there is no server yet, and says when the disk is too full', () => {
    const one = modelAsk(null, { ...room, pulls: true });
    assert.match(one, /One thing to do:\n\n {2}install Ollama \(ollama\.com\) and open it\n\nLeave this open\. Once Ollama runs, this has it download llama3\.1:8b, about 4\.9 GB/);
    assert.doesNotMatch(one, /another window/);
    assert.match(modelAsk(null, room), /2\. in another window: ollama pull llama3\.1:8b/, 'where nobody can be asked, as before');
    const full = modelAsk('Ollama', { memoryBytes: 16 * GiB, freeBytes: 1.3 * GB, pulls: true });
    assert.ok(full.startsWith(noRoom(1.3 * GB)) && /1\.3 GB free/.test(full) && /ollama pull llama3\.2:3b/.test(full), full);
  });

  it('says how to start an Ollama that is installed and does not run', () => {
    const on = (os: string, env: NodeJS.ProcessEnv, ...there: string[]) => ollamaStart({ os, env, has: (p) => there.includes(p) });
    const here = 'C:\\Users\\a\\AppData\\Local', app = `${here}\\Programs\\Ollama\\ollama app.exe`;
    assert.equal(on('win32', { LOCALAPPDATA: here, Path: 'C:\\x' }, app), 'open Ollama from the Start menu');
    assert.match(on('win32', { LOCALAPPDATA: here, Path: 'C:\\x;D:\\tools' }, 'D:\\tools\\ollama.exe')!, /^ollama serve\b/);
    assert.equal(on('darwin', { PATH: '/usr/local/bin' }, '/Applications/Ollama.app', '/usr/local/bin/ollama'), 'open -a Ollama', 'the app before its command');
    assert.equal(on('darwin', { PATH: '/opt/homebrew/bin' }, '/opt/homebrew/opt/ollama', '/opt/homebrew/bin/ollama'), 'brew services start ollama');
    assert.equal(on('linux', { PATH: '/usr/local/bin:/usr/bin' }, '/etc/systemd/system/ollama.service', '/usr/local/bin/ollama'), 'sudo systemctl enable --now ollama');
    assert.match(on('linux', { PATH: '/usr/bin::/usr/local/bin' }, '/usr/local/bin/ollama')!, /^ollama serve\b/);
    for (const os of ['win32', 'darwin', 'linux']) assert.equal(on(os, { PATH: '/usr/bin' }), null, os);
    assert.equal(on('linux', {}, 'ollama'), null, 'no PATH is not this folder');

    const one = modelAsk(null, { ...room, pulls: true, start: 'open -a Ollama' });
    assert.match(one, /Ollama is installed here and does not run\. One thing to do:\n\n {2}open -a Ollama\n\nLeave this open/);
    assert.doesNotMatch(one, /ollama\.com/, 'nobody is sent to install what they have');
    assert.match(modelAsk(null, { ...room, start: 'open -a Ollama' }), /does not run\. With its 16 GB of memory:\n\n {2}1\. open -a Ollama\n {2}2\. in another window: ollama pull/);
  });

  it('finds Ollama where OLLAMA_HOST puts it', () => {
    const at = (OLLAMA_HOST?: string) => knownUpstreams({ OLLAMA_HOST })[0][1];
    assert.equal(at(), KNOWN_UPSTREAMS[0][1]);
    assert.equal(at(''), KNOWN_UPSTREAMS[0][1]);
    assert.equal(at('0.0.0.0'), 'http://127.0.0.1:11434/v1');
    assert.equal(at('0.0.0.0:11500'), 'http://127.0.0.1:11500/v1');
    assert.equal(at(':11500'), 'http://127.0.0.1:11500/v1');
    assert.equal(at('[::]:11434'), 'http://127.0.0.1:11434/v1');
    assert.equal(at('192.168.10.5'), 'http://192.168.10.5:11434/v1');
    assert.equal(at('http://10.0.0.5:11434'), 'http://10.0.0.5:11434/v1');
    assert.equal(at('https://ollama.example.com'), 'https://ollama.example.com/v1');
    assert.equal(at('not a host'), KNOWN_UPSTREAMS[0][1]);
    assert.deepEqual(knownUpstreams({ OLLAMA_HOST: ':11500' }).slice(1), KNOWN_UPSTREAMS.slice(1));
  });
});

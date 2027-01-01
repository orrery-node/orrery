import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { about, Failed, inShort, linesOf, requestsIn, Results, runBatch, veiled, type BatchOptions } from '../src/batch.ts';

const at = mkdtempSync(join(tmpdir(), 'orrery-batch-'));
after(() => rmSync(at, { recursive: true, force: true }));
let n = 0;
const file = (text: string, name = `r${++n}.jsonl`): string => { const p = join(at, name); writeFileSync(p, text); return p; };
const chat = (id: string, content: unknown, more: object = {}) => ({ custom_id: id, method: 'POST', url: '/v1/chat/completions', body: { model: 'muse', messages: [{ role: 'user', content }], ...more } });
const lines = (...rows: unknown[]): string => rows.map((r) => `${JSON.stringify(r)}\n`).join('');
type Line = { id: string; custom_id: string; response: { status_code: number; request_id: string; body: { choices: { message: { content: string } }[]; error?: { message: string } } } | null; error: { code: string; message: string } | null };
const out = (path: string): Line[] => readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Line);

type Asked = { url: string; body: { model: string; messages: { role: string; content: string }[]; stream?: boolean }; headers: IncomingHttpHeaders };
const open: Server[] = [];
after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });
/** A router on this computer. What it answers with is the words of an answer, a status, or a whole body. */
const router = async (says: (a: Asked, n: number) => string | number | object) => {
  const seen: Asked[] = [];
  const s = createServer((req, res) => {
    if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'muse' }] }));
    let body = '';
    req.on('data', (d) => (body += d)).on('end', () => {
      const a = { url: req.url!, body: JSON.parse(body), headers: req.headers } as Asked;
      seen.push(a);
      // As the router does: a job begins with its budget.
      const jobless = a.headers['x-orrery-task'] && !a.headers['x-orrery-task-budget'];
      const r = jobless ? 400 : says(a, seen.length), node = seen.length % 2 ? 'Porch%20Node' : 'Attic%20Node';
      if (typeof r === 'number') return void res.writeHead(r, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: r === 404 ? `no provider on the network serves ${a.body.model}` : r === 402 ? 'the budget for this job is spent' : `trouble ${r}` } }));
      res.writeHead(200, { 'content-type': 'application/json', 'x-orrery-cost': '0.000100', 'x-orrery-provider-name': node }).end(JSON.stringify(typeof r === 'string' ? { id: 'chatcmpl-1', object: 'chat.completion', model: a.body.model, choices: [{ index: 0, message: { role: 'assistant', content: r }, finish_reason: 'stop' }], usage: { cost: 0.0001 } } : r));
    });
  });
  open.push(s);
  await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
  return { seen, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, server: s };
};
const go = async (o: Partial<BatchOptions> & { file: string; router: string }) => {
  const rows: string[] = [], shown: string[] = [];
  const r = await runBatch({ out: `${o.file}.out`, atOnce: 1, pauseMs: 0, ...o }, { row: (l, t) => void rows.push(`${l}: ${t}`), line: (a, id, t) => void shown.push([a, id, t].join(' | ')) });
  return { ...r, rows, shown };
};

describe('a file of requests', () => {
  it('is read as OpenAI\u2019s Batch API takes it, and one that cannot be asked is named with its line', () => {
    const good = requestsIn(file(`\ufeff${lines(chat('a', 'hi', { stream: true, stream_options: { include_usage: true }, temperature: 0 }))}\r\n${JSON.stringify({ custom_id: 'b', url: '/v1/embeddings', body: { model: 'e', input: 'x' } })}`));
    assert.deepEqual(good, [{ line: 1, id: 'a', url: '/v1/chat/completions', body: { model: 'muse', messages: [{ role: 'user', content: 'hi' }], temperature: 0 } }, { line: 3, id: 'b', url: '/v1/embeddings', body: { model: 'e', input: 'x' } }]);
    assert.equal(requestsIn(file(lines({ custom_id: 'a', body: { messages: [{ role: 'user', content: 'x' }] } })), 'muse')[0].body.model, 'muse');
    const bad: [string, RegExp][] = [
      ['[\n', /line 1 of r\d+\.jsonl opens a list\. A batch has one request on each line/], [`${lines(chat('a', 'x'))}{"custom_id":`, /line 2 of r\d+\.jsonl is not a JSON object\. Nothing was sent/],
      [lines({ body: {} }), /line 1 .* has no custom_id/], [lines(chat('a', 'x'), chat('b', 'x'), chat('a', 'y')), /line 3 .* has the custom_id "a", and so has line 1/],
      [lines({ ...chat('a', 'x'), method: 'GET' }), /has the method "GET", and a batch takes POST/], [lines({ ...chat('a', 'x'), url: '/v1/images/generations' }), /asks for \/v1\/images\/generations, and a batch takes \/v1\/chat\/completions, \/v1\/embeddings and \/v1\/responses/],
      [lines({ custom_id: 'a' }), /has no body/], [lines({ custom_id: 'a', body: { model: 'm', messages: [] } }), /has no messages in its body/], [lines({ custom_id: 'a', url: '/v1/embeddings', body: { model: 'm' } }), /has no input in its body/],
      [lines({ custom_id: 'a', body: { messages: [{}] } }), /names no model\. Put one in its body, or name one for all of them with --model/], ['\n\n', /has no requests in it/],
    ];
    for (const [text, why] of bad) assert.throws(() => requestsIn(file(text)), why);
    assert.throws(() => requestsIn(join(at, 'none.jsonl')), /could not be opened/);
  });

  it('is read a piece at a time: a line, and a letter, may lie across two pieces', () => {
    const long = ['a'.repeat((1 << 20) - 1), '\u00e9\u{1f511}'.repeat(400_000), '', 'end'];
    assert.deepEqual([...linesOf(file(long.join('\n')))], long);
    assert.deepEqual([...linesOf(file('x\n'))], ['x']);
  });
});

describe('the requests of a batch', () => {
  it('are each asked once, and the answers land in one file the way that API writes it', async () => {
    const r = await router((a) => `to ${a.body.messages[0].content}`), f = file(lines(...['one', 'two', 'three'].map((w) => chat(`id-${w}`, w))));
    const got = await go({ file: f, router: r.url, budget: '0.05' });
    assert.deepEqual([got.requests, got.answered, got.failed, got.left, got.paid, got.nodes, got.stopped], [3, 3, 0, 0, '0.000300', 2, null]);
    const all = out(`${f}.out`);
    assert.deepEqual(all.map((l) => [l.custom_id, l.response!.status_code, l.response!.body.choices[0].message.content, l.error]), [['id-one', 200, 'to one', null], ['id-two', 200, 'to two', null], ['id-three', 200, 'to three', null]]);
    assert.ok(all.every((l) => /^batch_req_[0-9a-f]{24}$/.test(l.id) && /^req_[0-9a-f]{24}$/.test(l.response!.request_id)));
    assert.ok(r.seen.every((a) => a.headers['x-orrery-task-budget'] === '0.05' && /^batch-[0-9a-f]{8}$/.test(String(a.headers['x-orrery-task'])) && a.headers['x-orrery-task'] === r.seen[0].headers['x-orrery-task'] && !JSON.stringify(a.body).includes('id-')), 'one job, and no node is told the custom_id');
    assert.deepEqual(got.rows, ['requests: 3. Each is sealed and asked on its own, one after the other', 'paid: $0.000300 from your wallet, to 2 computers. None of them read more than 2 of the 3', `answers: ${f}.out, 3 answers`]);
    assert.deepEqual(got.shown, ['1 of 3 | id-one | to one', '2 of 3 | id-two | to two', '3 of 3 | id-three | to three']);
    assert.ok(!existsSync(`${f}.out.part`));
  });

  it('are no job at the router without a budget, and private all the same', async () => {
    const r = await router(() => 'yes'), sent = async (o: Partial<BatchOptions>) => { const f = file(lines(chat('a', 'a'))), got = await go({ file: f, router: r.url, ...o }); assert.equal(got.answered, 1); return Object.fromEntries(Object.entries(r.seen.at(-1)!.headers).filter(([k]) => k.startsWith('x-orrery-') && k !== 'x-orrery-task')); };
    assert.deepEqual(await sent({}), {});
    assert.deepEqual(await sent({ isPrivate: true }), { 'x-orrery-route': 'privacy' });
    assert.deepEqual(await sent({ isPrivate: true, budget: '0.01' }), { 'x-orrery-task-budget': '0.01', 'x-orrery-task-private': '1' });
  });

  it('that have an answer are not asked again; the ones that failed, and one that was cut off, are', async () => {
    const f = file(lines(chat('a', 'a'), chat('b', 'b'), chat('c', 'c'))), first = await router((a) => (a.body.messages[0].content === 'b' ? 400 : a.body.messages[0].content));
    const one = await go({ file: f, router: first.url });
    assert.deepEqual([one.answered, one.failed, first.seen.length], [2, 1, 3], 'a request the router turns away as it is is not sent twice');
    assert.deepEqual(out(`${f}.out`).map((l) => [l.custom_id, l.response!.status_code]), [['a', 200], ['c', 200], ['b', 400]]);
    assert.equal(out(`${f}.out`)[2].response!.body.error!.message, 'trouble 400');
    assert.ok(one.rows.includes('failed: b: trouble 400') && one.rows.includes(`answers: ${f}.out, 2 answers and 1 failure`), one.rows.join('\n'));
    appendFileSync(`${f}.out`, '{"id":"batch_req_1","custom_id":"b","resp');
    const then = await router((a) => a.body.messages[0].content), two = await go({ file: f, router: then.url });
    assert.deepEqual([two.had, two.answered, then.seen.map((a) => a.body.messages[0].content)], [2, 1, ['b']]);
    assert.deepEqual(out(`${f}.out`).map((l) => [l.custom_id, l.response!.status_code]), [['a', 200], ['c', 200], ['b', 200]]);
    const three = await go({ file: f, router: then.url });
    assert.deepEqual([three.had, three.answered, then.seen.length, three.rows[0]], [3, 0, 1, `requests: 3, and r${n}.jsonl.out has the answers to all of them already`]);
  });

  it('stop where the budget ends, and the same command goes on from there', async () => {
    const f = file(lines(...Array.from({ length: 9 }, (_, i) => chat(`${i}`, `${i}`)))), poor = await router((a, k) => (k > 4 ? 402 : a.body.messages[0].content));
    const one = await go({ file: f, router: poor.url, budget: '0.0004' });
    assert.deepEqual([one.answered, one.failed, one.left, one.stopped, poor.seen.length, out(`${f}.out`).length], [4, 0, 5, 'the budget for this job is spent', 5, 4], 'what was not asked is no failure');
    const more = await router((a) => a.body.messages[0].content), two = await go({ file: f, router: more.url });
    assert.deepEqual([two.had, two.answered, two.stopped, out(`${f}.out`).map((l) => l.custom_id).join('')], [4, 5, null, '012345678']);
  });

  it('for a model nobody serves are sent once and not a thousand times, and --model asks another', async () => {
    const f = file(lines(...Array.from({ length: 6 }, (_, i) => chat(`${i}`, 'x', { model: i % 3 ? 'gpt-9-mini' : 'muse' })))), r = await router((a) => (a.body.model === 'muse' ? 'yes' : 404));
    const got = await go({ file: f, router: r.url });
    assert.deepEqual([got.answered, got.failed, r.seen.filter((a) => a.body.model !== 'muse').length], [2, 4, 1]);
    assert.ok(got.rows.includes('failed: 4 requests: no provider on the network serves gpt-9-mini. --model <id> asks another one for all of them'), got.rows.join('\n'));
    const all = await go({ file: f, router: r.url, model: 'muse' });
    assert.deepEqual([all.had, all.answered, all.failed], [2, 4, 0]);
  });

  it('get one more try when no answer came, and are written down as failed after that', async () => {
    const f = file(lines(chat('a', 'a'), chat('b', 'b'))), r = await router((a, k) => (a.body.messages[0].content === 'a' && k < 3 ? 503 : a.body.messages[0].content === 'b' ? 502 : 'late'));
    const got = await go({ file: f, router: r.url });
    assert.deepEqual([got.answered, got.failed, r.seen.map((a) => a.body.messages[0].content).join('')], [1, 1, 'abab']);
    assert.deepEqual(out(`${f}.out`).map((l) => [l.custom_id, l.response!.status_code]), [['a', 200], ['b', 502]]);
    const gone = await router(() => ({})), dead = file(lines(chat('a', 'a')));
    await new Promise<void>((done) => gone.server.close(() => done()));
    const none = await go({ file: dead, router: gone.url });
    assert.equal(none.failed, 1);
    assert.deepEqual([out(`${dead}.out`)[0].response, out(`${dead}.out`)[0].error], [null, { code: 'no_answer', message: `the router at ${gone.url} stopped answering` }]);
  });

  it('go a few at a time, and a long file shows how far it is and not every answer', async () => {
    let now = 0, most = 0;
    const s = createServer((req, res) => { req.resume(); most = Math.max(most, ++now); setTimeout(() => { now--; res.writeHead(200, { 'x-orrery-cost': '0.000001' }).end('{"choices":[{"message":{"content":"x"}}]}'); }, 5); });
    open.push(s);
    await new Promise<void>((up) => s.listen(0, '127.0.0.1', up));
    const got = await go({ file: file(lines(...Array.from({ length: 60 }, (_, i) => chat(`${i}`, 'x')))), router: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, atOnce: 4 });
    assert.deepEqual([got.answered, most, got.shown.length], [60, 4, 0]);
    assert.equal(got.rows.filter((l) => l.startsWith('answered: ')).length, 10);
    assert.ok(got.rows.includes('answered: 30 of 60, $0.000030'), got.rows.join('\n'));
  });

  it('keep the names in them here with --keep-names, and the answers have them back', async () => {
    const letter = 'Write to Tomasz Nowak at tomasz@kestrel.example about the $40.', r = await router((a) => `Dear ${/Person \w/.exec(JSON.stringify(a.body))![0]}, you owe $40.`);
    const f = file(lines(chat('a', letter), { custom_id: 'b', body: { model: 'muse', messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'What about Nowak?' }, { role: 'assistant', content: 'Who?' }, { role: 'user', content: [{ type: 'text', text: letter }] }] } }));
    const got = await go({ file: f, router: r.url, keepNames: true });
    assert.deepEqual(out(`${f}.out`).map((l) => l.response!.body.choices[0].message.content), ['Dear Tomasz Nowak, you owe $40.', 'Dear Tomasz Nowak, you owe $40.']);
    for (const a of r.seen) assert.doesNotMatch(JSON.stringify(a.body), /Tomasz|Nowak|tomasz@/, 'somebody named at the end is known at the beginning too');
    assert.ok(r.seen.every((a) => a.body.messages.filter((m) => m.role === 'system').length === 1 && /stand-ins such as Person/.test(a.body.messages[0].content)));
    assert.match(r.seen[1].body.messages[0].content, /^Be brief\.\n\n/);
    assert.ok(got.rows.some((l) => /^kept here: \d names and numbers\. The nodes read stand-ins$/.test(l)), got.rows.join('\n'));
    // What opens a wallet stops the whole file before its first line goes, and a stand-in takes its place.
    const phrase = 'legal winner thank year wave sausage worth useful legal winner thank yellow', opens = file(lines(chat('a', 'hi'), chat('b', `My wallet says ${phrase}. Is it safe?`)));
    await assert.rejects(go({ file: opens, router: r.url }), /^Error: line 2 has what looks like a wallet\u2019s 12-word recovery phrase in it\. Whoever reads it can empty the wallet, so nothing was sent\. Take it out, or add --keep-names, and \[key 1\] goes in its place$/);
    assert.equal(r.seen.length, 2);
    const beside = await router((a) => (/\[key 1\]/.test(JSON.stringify(a.body)) ? 'Move it.' : 'Hello.'));
    await go({ file: opens, router: beside.url, keepNames: true });
    assert.deepEqual(out(`${opens}.out`).map((l) => l.response!.body.choices[0].message.content).sort(), ['Hello.', 'Move it.']);
    assert.doesNotMatch(JSON.stringify(beside.seen), /sausage|yellow/);
    const drawn = file(lines(chat('p', [{ type: 'text', text: 'who?' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }])));
    await assert.rejects(go({ file: drawn, router: r.url, keepNames: true }), /line 1 has a picture or a sound in it, and --keep-names finds names in text only\. Nothing was sent/);
    assert.equal(r.seen.length, 2);
    const plain = veiled({ model: 'm', messages: [{ role: 'user', content: 'two and two' }] });
    assert.deepEqual([plain.kept, (plain.body.messages as unknown[]).length], [0, 1]);
  });

  it('are looked up with --check, and the answers with something new in them are named', async () => {
    const r = await router((a) => ({ choices: [{ message: { content: 'x' } }], orrery: { check: { looked_up: 1, second_look: a.body.messages[0].content === 'b' ? [{ kind: 'amount', said: '$1,424.00', says: 'is not in what was sent', at: 0 }] : [] } } }));
    const f = file(lines(chat('a', 'a'), chat('b', 'b'))), got = await go({ file: f, router: r.url, check: true });
    assert.ok(r.seen.every((a) => a.headers['x-orrery-check'] === '1'));
    assert.ok(got.rows.includes('look at: 1 answer with something in it that is not in what was sent. b: $1,424.00'), got.rows.join('\n'));
    await assert.rejects(go({ file: file(lines({ custom_id: 'e', url: '/v1/embeddings', body: { model: 'e', input: 'x' } })), router: r.url, check: true }), /line 1 asks for \/v1\/embeddings, and --check goes with \/v1\/chat\/completions\. Nothing was sent/);
  });

  it('do not write over what is not theirs', async () => {
    const f = file(lines(chat('a', 'x'))), r = await router(() => 'x');
    await assert.rejects(go({ file: f, out: f, router: r.url }), /--out names the file with the requests in it/);
    for (const [text, why] of [['vendor,total\nHalo,$3\n', /is there already, and its line 1 is not an answer of a batch/], [lines({ custom_id: 'z', response: { status_code: 200, body: {} } }), /is there already with the answers to other requests/]] as const) {
      const theirs = file(text, `theirs${++n}`);
      await assert.rejects(go({ file: f, out: theirs, router: r.url }), why);
      assert.equal(readFileSync(theirs, 'utf8'), text);
    }
    assert.deepEqual([r.seen.length, readdirSync(at).filter((x) => x.endsWith('.part'))], [0, []]);
    assert.ok(new Results(join(at, 'not-yet'), new Set()).done.size === 0 && !existsSync(join(at, 'not-yet')));
  });

  it('say in a few words what came back, and what a failure means for the others', () => {
    assert.deepEqual([inShort({ choices: [{ message: { content: 'a\n b' } }] }), inShort({ choices: [{ message: { content: null, tool_calls: [{ function: { name: 'look' } }] } }] }), inShort({ data: [{ embedding: [1] }] }), inShort({ output: [{ content: [{ text: 'hi' }] }] })], ['a b', 'calls look', '1 vector', 'hi']);
    assert.deepEqual([402, 429, 400, 404, 503, null].map((s) => about(new Failed(s, null, ''))), ['every file', 'every file', 'this file', 'this file', 'who knows', 'who knows']);
  });
});

describe('orrery batch', () => {
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), tsx = import.meta.resolve('tsx');
  const run = (args: string[]) => new Promise<{ out: string; err: string; code: number | null }>((done) => {
    const p = spawn(process.execPath, ['--import', tsx, cli, 'batch', ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORRERY_HOME: join(at, 'home'), NO_COLOR: '1' } });
    let o = '', e = '';
    p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (e += d));
    p.on('close', (code) => done({ out: o, err: e.replace(/\n {12}(?=\S)/g, ' '), code }));
  });

  it('writes the answers beside the requests, and tells a program how it went', async () => {
    const r = await router((a) => (a.body.messages[0].content === 'no' ? 400 : 'yes')), f = file(lines(chat('a', 'x'), chat('b', 'no')), 'mail.jsonl');
    const got = await run([f, '--router', r.url, '--at-once', '2']);
    assert.deepEqual([got.code, got.out, out(join(at, 'mail.results.jsonl')).length], [1, '', 2], got.err);
    assert.match(got.err, /requests\s+2\. Each is sealed and asked on its own, 2 at a time\n/);
    assert.match(got.err, /failed\s+b: trouble 400\n/);
    const json = await run([f, '--router', r.url, '--json', '--model', 'muse', '--out', join(at, 'j.jsonl')]);
    assert.deepEqual([json.code, JSON.parse(json.out), json.err], [1, { requests: 2, had: 0, answered: 1, failed: 1, left: 0, paid: '0.000100', nodes: 1, out: join(at, 'j.jsonl'), stopped: null }, '']);
  });

  it('says what is missing before anything is sent', async () => {
    const r = await router(() => 'x'), f = file(lines(chat('a', 'x')));
    const wrong: [string[], RegExp][] = [[[], /name the file with the requests in it: .*batch requests\.jsonl/], [[f, f], /one file of requests at a time/], [[f, '--budget', 'lots'], /--budget takes the most this run may cost/], [[f, '--at-once', '40'], /--at-once takes a number from 1 to 16/], [[f, '--out', '--json'], /--out needs something after it/], [[f, '--private'], /no model on this router has a node in an enclave it verified yet/]];
    for (const got of await Promise.all(wrong.map(async ([args, why]) => ({ why, ...(await run([...args, '--router', r.url])) })))) assert.ok(got.code === 1 && got.why.test(got.err), `${got.why}: ${got.err}`);
    const alone = await run([f, '--router', 'http://127.0.0.1:9']);
    assert.match(alone.err, /no router answers at http:\/\/127\.0\.0\.1:9\. Start yours with/);
    assert.equal(r.seen.length, 0);
  });
});

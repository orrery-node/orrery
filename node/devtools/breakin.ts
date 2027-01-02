// Breaks into the site. Questions are asked the way a browser asks them, and while they are on their way everything the
// site's process has in memory is written to a file and searched for them.
//   npx tsx devtools/breakin.ts [questions]        (from node/, with the packages of node/ and web/ installed)
// Each question and each answer holds a word nobody else uses, made for this run. The same search is then done while
// questions come in that nobody sealed, which shows that it finds what is there.
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';
import { askSealed } from '../../web/src/lib/asksealed.ts';

export type Searched = { questions: number; answers: number; boxes: number; /** Internet addresses that the questions came from. */ visitors: number; bytes: number; buffers: number };
export type BreakIn = { asked: number; sealed: Searched; after: Searched; open: Searched; answered: number };

const LETTERS = 'bcdfghjklmnpqrstvwxz';
const word = () => Array.from({ length: 16 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const bodyOf = async (req: IncomingMessage) => { let s = ''; for await (const c of req) s += c; return s; };
const gate = () => { let open!: () => void; const wait = new Promise<void>((go) => { open = go; }); return { open, wait }; };
const until = async (ok: () => boolean, what: string, ms = 60_000) => { for (const t0 = Date.now(); !ok(); await new Promise((go) => setTimeout(go, 20))) if (Date.now() - t0 > ms) throw new Error(`waited too long for ${what}`); };

export async function breakIn(asked: number, say: (line: string) => void = () => undefined): Promise<BreakIn> {
  const work = mkdtempSync(join(tmpdir(), 'orrery-breakin-')), here = fileURLToPath(new URL('..', import.meta.url));
  const q = Array.from({ length: asked }, word), a = Array.from({ length: asked }, word), q2 = Array.from({ length: asked }, word), a2 = Array.from({ length: asked }, word);
  const answerTo = (text: string): string => { const i = q.findIndex((w) => text.includes(w)), j = q2.findIndex((w) => text.includes(w)); return i >= 0 ? a[i]! : j >= 0 ? a2[j]! : 'nobody'; };
  const boxes: string[] = [];
  let hold = gate(), reading = 0;

  // The computer that answers: it opens the box, starts its answer, and waits there until the site was searched.
  const nodeKey = Keypair.generate(), wire = { ...newEnclaveKey(), mlkem: mlkemKey() };
  let owed = 0n;
  const node = createServer((req, res) => void (async () => {
    const json = (status: number, v: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); }, path = new URL(req.url!, 'http://node').pathname, body = await bodyOf(req);
    if (path === '/v1/wire') return json(200, { key: hex(wire.publicKey), sig: hex(signerOf(nodeKey)(wireMessage(wire.publicKey))), mlkem: wire.mlkem.ek.toString('base64'), mlkemSig: hex(signerOf(nodeKey)(mlkemMessage(wire.publicKey, wire.mlkem.ek))) });
    if (path === '/health') return json(200, { ok: true });
    if (path === '/orrery/channel') return json(200, { voucher: null, paid: String(owed), owed: String(owed) });
    if (path === '/orrery/voucher') return json(200, {});
    const sealed = openRequest(wire, JSON.parse(body) as SealedBox), frame = (v: unknown) => `data: ${encrypt(sealed.key, padFrame(JSON.stringify(v))).toString('base64')}\n\n`;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(frame({ choices: [{ delta: { role: 'assistant', content: `It is about ${answerTo(sealed.plaintext.toString('utf8'))}` } }] }));
    reading += 1;
    await hold.wait;
    res.write(frame({ choices: [{ delta: { content: ', and that is all.' } }] }));
    owed += 1n;
    res.end(`event: orrery\n${frame({ inputTokens: 100, outputTokens: 20, cost: '1' })}data: [DONE]\n\n`);
  })().catch((e) => { res.statusCode = 500; res.end(String(e)); }));

  // What the site's router would do with a question that came in the clear.
  const plain = createServer((req: IncomingMessage, res: ServerResponse) => void (async () => {
    const body = await bodyOf(req);
    res.writeHead(200, { 'content-type': 'text/event-stream', 'x-orrery-provider': 'here' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `It is about ${answerTo(body)}` } }] })}\n\n`);
    reading += 1;
    await hold.wait;
    res.end('data: [DONE]\n\n');
  })().catch(() => res.end()));
  const listen = (s: typeof node, port: number) => new Promise<number>((up, no) => s.once('error', no).listen(port, '127.0.0.1', () => up((s.address() as AddressInfo).port)));
  const endpoint = `http://127.0.0.1:${await listen(node, 0)}`, router = await listen(plain, 0), model = 'llama-3.3-70b';

  const site = spawn(process.execPath, ['--heap-snapshot-string-limit=100000000', '--import', 'tsx', 'devtools/breakin-site.ts'], {
    cwd: here, stdio: ['ignore', 'pipe', 'pipe'],
    env: { DEMO_PORT: String(router), PATH: process.env.PATH, HOME: work, TMPDIR: work, ORRERY_HOME: work, TSX_TSCONFIG_PATH: fileURLToPath(new URL('../../web/tsconfig.json', import.meta.url)), BREAKIN_NODE: JSON.stringify({ address: Keypair.generate().publicKey.toBase58(), wire: hex(wire.publicKey), nodeKey: hex(nodeKey.publicKey.toBytes()), endpoint, model, name: 'A computer down the hall' }) },
  });
  let errors = '';
  site.stderr.on('data', (d) => (errors += String(d)));
  if (process.env.BREAKIN_LOG) site.stderr.pipe(process.stderr);
  try {
    const at = await new Promise<string>((up, no) => {
      site.once('exit', (c) => no(new Error(`the site stopped (${c}): ${errors.slice(-2000)}`)));
      createInterface({ input: site.stdout }).on('line', (l) => { if (l.startsWith('READY ')) up(`http://127.0.0.1:${l.slice(6)}`); });
    });
    const from = (i: number) => ({ 'user-agent': 'Mozilla/5.0', 'content-type': 'application/json', 'cf-connecting-ip': `192.0.2.${1 + Math.floor(i / 4)}` });
    const visitors = [...new Set(q.map((_, i) => from(i)['cf-connecting-ip']))];
    const search = async (name: string, qs: string[], as: string[]): Promise<Searched> => {
      const to = join(work, name), got = (await (await fetch(`${at}/dump?to=${encodeURIComponent(to)}`)).json()) as { buffers: number; bytes: number }, files = [readFileSync(`${to}.heap`), readFileSync(`${to}.buffers`)];
      const there = (w: string) => files.some((f) => f.includes(w) || f.includes(Buffer.from(w, 'utf16le')));
      const out = { questions: qs.filter(there).length, answers: as.filter(there).length, boxes: boxes.filter((b) => there(b.slice(40, 120))).length, visitors: visitors.filter((v) => there(`${v}"`) || there(`${v} `)).length, bytes: got.bytes, buffers: got.buffers };
      for (const f of ['heap', 'buffers']) rmSync(`${to}.${f}`);
      return out;
    };

    say(`${asked} questions go in, each sealed in the browser that asks it`);
    const heard: string[] = Array.from({ length: asked }, () => '');
    const all = q.map((w, i) => askSealed(`My landlord is called ${w}. May he keep my deposit?`, model, (e) => { if (e.t === 'text') heard[i] += e.d; }, (url, init) => {
      const b = JSON.parse(init.body) as { sealed?: { box: string } };
      if (b.sealed) boxes.push(b.sealed.box);
      return fetch(`${at}${url}`, { ...init, headers: { ...init.headers, ...from(i) } });
    }));
    void Promise.allSettled(all);
    await Promise.race([until(() => boxes.length >= asked && reading >= Math.min(asked, 16), 'the questions to be on their way'), ...all.map((p) => p.then(() => new Promise<never>(() => undefined)))]);
    say('and while they are being answered, everything the site has in memory is written to a file');
    const sealed = await search('sealed', q, a);
    hold.open();
    await Promise.all(all);
    const after = await search('after', q, a), answered = heard.filter((t, i) => t.includes(a[i]!)).length;

    // The other way round, to see that the search finds what is there.
    hold = gate();
    reading = 0;
    const clear = q2.map((w, i) => fetch(`${at}/api/try`, { method: 'POST', headers: { ...from(i), 'cf-connecting-ip': `198.51.100.${1 + Math.floor(i / 4)}` }, body: JSON.stringify({ prompt: `My landlord is called ${w}. May he keep my deposit?`, live: true }) }).then((r) => r.text()));
    await until(() => reading >= Math.min(asked, 16), 'the questions in the clear');
    say(`the same search again, with ${asked} questions that nobody sealed`);
    const open = await search('open', q2, a2);
    hold.open();
    await Promise.allSettled(clear);
    return { asked, sealed, after, open, answered };
  } finally {
    site.kill();
    for (const s of [node, plain]) { s.closeAllConnections(); s.close(); }
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await breakIn(Math.max(1, Math.min(200, Number(process.argv[2] ?? 50))), (l) => console.log(l)), mb = (n: number) => `${(n / 1e6).toFixed(0)} MB`;
  console.log('');
  console.log(`  sealed in the browser     ${r.sealed.questions} of ${r.asked} questions found in ${mb(r.sealed.bytes)}   ${r.sealed.answers} answers   ${r.sealed.boxes} boxes it can't open`);
  console.log(`  after the answers         ${r.after.questions} of ${r.asked} questions found in ${mb(r.after.bytes)}   ${r.after.answers} answers   ${r.after.boxes} boxes`);
  console.log(`  sent in the clear         ${r.open.questions} of ${r.asked} questions found in ${mb(r.open.bytes)}`);
  if (process.env.BREAKIN_JSON) console.log(JSON.stringify(r));
  process.exit(r.sealed.questions || r.sealed.answers || r.after.questions || r.after.answers ? 1 : 0);
}

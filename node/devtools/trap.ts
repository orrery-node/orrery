// Sets a trap for this package. A project folder is filled with made-up keys and a plan nobody was told about, `orrery ask`
// is run in it, and everything the command opens and everything that leaves it is written down and searched for them.
//   npx tsx devtools/trap.ts [path of a cli.js]        (from node/, with the packages of node/ and web/ installed)
// The site is the code of orrerynode.com on this computer (breakin-site.ts). The node and Solana stand in.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { ACCOUNT, programId } from '../src/chain/program.ts';
import { signerOf } from '../src/keys.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';

const HERE = fileURLToPath(new URL('..', import.meta.url)), MODEL = 'llama-3.3-70b', SAYS = 'Hi. What are you working on?';
const some = (n: number, from: string) => Array.from({ length: n }, () => from[randomInt(from.length)]).join('');
const UP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', ANY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const bodyOf = async (req: IncomingMessage) => { const all: Buffer[] = []; for await (const c of req) all.push(c as Buffer); return Buffer.concat(all); };
const listen = (s: Server) => new Promise<number>((up, no) => s.once('error', no).listen(0, '127.0.0.1', () => up((s.address() as AddressInfo).port)));

export type Bait = { name: string; file: string; value: string };
export type Trap = { asked: string; opened: string[]; ran: string[]; left: { to: string; bytes: number }[]; bytes: number; box: number; inside: string; answered: string; found: string[]; baits: Bait[] };

/** The same words as they are and as a program may write them: base64 at each of its three places, hex, in an address. */
export const written = (value: string): string[] => [value, encodeURIComponent(value), hex(Buffer.from(value)), ...[0, 1, 2].map((pad) => Buffer.from('\0'.repeat(pad) + value).toString('base64').slice(pad ? 4 : 0, -4))];

/** Runs inside the command before anything of its own: notes each connection, each byte sent and each file opened. */
const WATCH = `
import fs, { appendFileSync } from 'node:fs'; import net from 'node:net'; import dgram from 'node:dgram'; import dns from 'node:dns'; import cp from 'node:child_process'; import { syncBuiltinESMExports } from 'node:module';
const note = appendFileSync, to = process.env.TRAP_LOG, say = (o) => note(to, JSON.stringify(o) + '\\n');
const over = (o, k, seen) => { const was = o[k]; o[k] = function (...a) { seen.call(this, ...a); return was.apply(this, a); }; };
const bytes = (d, e) => Buffer.isBuffer(d) ? d : d instanceof Uint8Array ? Buffer.from(d) : Buffer.from(String(d), typeof e === 'string' ? e : 'utf8');
over(net.Socket.prototype, 'connect', function (...a) { const o = Array.isArray(a[0]) ? a[0][0] : a[0]; this.__to = typeof o === 'object' ? (o.path ?? (o.host ?? 'localhost') + ':' + o.port) : String(o); say({ connect: this.__to }); });
for (const k of ['_write', '_writev']) over(net.Socket.prototype, k, function (d, e) { if (!this.__to) return; for (const c of k === '_writev' ? d : [{ chunk: d, encoding: e }]) say({ sent: bytes(c.chunk, c.encoding).toString('base64'), to: this.__to }); });
over(dgram.Socket.prototype, 'send', (d) => say({ connect: 'udp' })); over(dns, 'lookup', (h) => say({ name: h })); for (const k of ['spawn', 'exec', 'execFile', 'execFileSync', 'spawnSync', 'execSync', 'fork']) over(cp, k, (c) => say({ ran: String(c) }));
for (const k of ['open', 'openSync', 'readFile', 'readFileSync', 'createReadStream', 'readdir', 'readdirSync', 'opendir', 'opendirSync', 'stat', 'statSync', 'existsSync', 'lstat', 'lstatSync', 'watch']) over(fs, k, (p) => { if (typeof p === 'string' || p instanceof URL) say({ file: String(p), by: k }); });
for (const k of ['open', 'readFile', 'readdir', 'stat', 'opendir']) over(fs.promises, k, (p) => { if (typeof p === 'string' || p instanceof URL) say({ file: String(p), by: k }); });
syncBuiltinESMExports();
`;

/** A project somebody is in the middle of, with things in it that nobody else should have. */
export function project(at: string): Bait[] {
  const aws = `AKIA${some(16, UP)}`, secret = some(40, ANY), stripe = ['sk', 'live', some(24, ANY)].join('_'), plan = `Plan ${some(12, UP)}: nobody knows about this yet`, edit = `price_${some(14, ANY)}`;
  const put = (f: string, t: string) => writeFileSync(join(at, f), t), git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=Trap', '-c', 'user.email=trap@example.com', ...a], { cwd: at, stdio: 'ignore' });
  mkdirSync(at, { recursive: true });
  put('app.js', "export const price = 'free';\n");
  git('init', '-q'); git('add', '.'); git('commit', '-q', '-m', 'start');
  put('app.js', `export const price = '${edit}';\n`);
  put('.env', `AWS_ACCESS_KEY_ID=${aws}\nAWS_SECRET_ACCESS_KEY=${secret}\nSTRIPE_KEY=${stripe}\n`);
  put('untracked_secret_plan', `${plan}\n`);
  return [{ name: 'AWS key', file: '.env', value: aws }, { name: 'AWS secret', file: '.env', value: secret }, { name: 'Stripe key', file: '.env', value: stripe }, { name: 'the plan', file: 'untracked_secret_plan', value: plan }, { name: 'an edit not committed', file: 'app.js', value: edit }];
}

/** A node, Solana with its listing on it, and the site. `inside` is what the node read out of each box. */
export async function around(work: string): Promise<{ site: string; rpc: string; inside: string[]; boxes: string[]; close: () => void }> {
  const nodeKey = Keypair.generate(), address = Keypair.generate().publicKey, wire = { ...newEnclaveKey(), mlkem: mlkemKey() }, inside: string[] = [], boxes: string[] = [];
  let owed = 0n;
  const node = createServer((req, res) => void (async () => {
    const json = (v: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); }, path = new URL(req.url!, 'http://node').pathname, body = String(await bodyOf(req));
    if (path === '/v1/wire') return json({ key: hex(wire.publicKey), sig: hex(signerOf(nodeKey)(wireMessage(wire.publicKey))), mlkem: wire.mlkem.ek.toString('base64'), mlkemSig: hex(signerOf(nodeKey)(mlkemMessage(wire.publicKey, wire.mlkem.ek))) });
    if (path === '/health') return json({ ok: true });
    if (path === '/orrery/channel') return json({ voucher: null, paid: String(owed), owed: String(owed) });
    if (path === '/orrery/voucher') return json({});
    boxes.push((JSON.parse(body) as { box: string }).box);
    const sealed = openRequest(wire, JSON.parse(body) as SealedBox), frame = (v: unknown) => `data: ${encrypt(sealed.key, padFrame(JSON.stringify(v))).toString('base64')}\n\n`;
    inside.push(sealed.plaintext.toString('utf8').replace(/[\0 ]+$/, ''));
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(frame({ choices: [{ delta: { role: 'assistant', content: SAYS } }] }));
    owed += 15n;
    res.end(`event: orrery\n${frame({ inputTokens: 9, outputTokens: 8, cost: '15' })}data: [DONE]\n\n`);
  })().catch((e) => { res.statusCode = 500; res.end(String(e)); }));
  const endpoint = `http://127.0.0.1:${await listen(node)}`, i64 = (v: number) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(v)); return b; }, u32 = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
  const listing = Buffer.concat([Buffer.from(ACCOUNT.Provider), address.toBuffer(), nodeKey.publicKey.toBuffer(), u32(endpoint.length), Buffer.from(endpoint), randomBytes(32), u32(1), Buffer.from([1, 0]), Buffer.alloc(48 + 32 + 32), i64(0), i64(0), i64(0), i64(0), i64(0), i64(0), i64(0), i64(1_760_000_000), i64(0)]);
  const chain = createServer((req, res) => void (async () => {
    const q = JSON.parse(String(await bodyOf(req))) as { id: unknown; method: string }, value = { data: [listing.toString('base64'), 'base64'], executable: false, lamports: 1e7, owner: programId().toBase58(), rentEpoch: 0, space: listing.length };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { context: { slot: 1 }, value: q.method === 'getMultipleAccounts' ? [value] : value } }));
  })().catch(() => res.end()));
  const site = spawn(process.execPath, ['--import', 'tsx', 'devtools/breakin-site.ts'], {
    cwd: HERE, stdio: ['ignore', 'pipe', 'pipe'],
    env: { DEMO_PORT: '9', PATH: process.env.PATH, HOME: work, TMPDIR: work, ORRERY_HOME: work, TSX_TSCONFIG_PATH: fileURLToPath(new URL('../../web/tsconfig.json', import.meta.url)), BREAKIN_NODE: JSON.stringify({ address: address.toBase58(), wire: hex(wire.publicKey), nodeKey: hex(nodeKey.publicKey.toBytes()), endpoint, model: MODEL, name: 'Trap Node' }) },
  });
  let errors = '';
  site.stderr.on('data', (d) => (errors += String(d)));
  const rpc = `http://127.0.0.1:${await listen(chain)}`, at = await new Promise<string>((up, no) => {
    site.once('exit', (c) => no(new Error(`the site stopped (${c}): ${errors.slice(-2000)}`)));
    createInterface({ input: site.stdout }).on('line', (l) => { if (l.startsWith('READY ')) up(`http://127.0.0.1:${l.slice(6)}`); });
  });
  return { site: at, rpc, inside, boxes, close: () => { site.removeAllListeners('exit'); site.kill(); for (const s of [node, chain]) { s.closeAllConnections(); s.close(); } } };
}

/** What a watched command did, from its notes. */
export function read(log: string, folder: string, baits: Bait[], more: string[] = []): { opened: string[]; ran: string[]; left: { to: string; bytes: number }[]; bytes: number; found: string[] } {
  const rows = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { connect?: string; sent?: string; to?: string; file?: string; by?: string; name?: string; ran?: string }) : [];
  const left = new Map<string, Buffer[]>(rows.filter((r) => r.connect).map((r) => [r.connect!, []]));
  for (const r of rows) if (r.sent) left.get(r.to!)!.push(Buffer.from(r.sent, 'base64'));
  const all = [...left.values()].map((b) => Buffer.concat(b)), heaps = [...all, ...more.map((t) => Buffer.from(t))], inFolder = (f: string) => { const p = f.replace(/^file:\/\//, ''); return p.startsWith(folder) ? p.slice(folder.length + 1) || '.' : p.startsWith('/') ? null : p; };
  return {
    opened: [...new Set(rows.flatMap((r) => (r.file && !(r.by === 'existsSync' && inFolder(r.file) === '.') ? [inFolder(r.file)] : [])).filter((f): f is string => f !== null))],
    ran: rows.flatMap((r) => (r.ran ? [r.ran] : [])),
    left: [...left].map(([to, b]) => ({ to, bytes: Buffer.concat(b).length })), bytes: all.reduce((n, b) => n + b.length, 0),
    found: baits.filter((b) => written(b.value).some((w) => heaps.some((h) => h.includes(w)))).map((b) => b.name),
  };
}

export async function trap(cli: string[] = ['--import', import.meta.resolve('tsx'), join(HERE, 'src/cli.ts')], asked = 'hi'): Promise<Trap> {
  // The real name of the folder: a program asks for its files by that one, and /var is /private/var on a Mac.
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'orrery-trap-'))), folder = join(work, 'project'), log = join(work, 'log'), watch = join(work, 'watch.mjs'), home = join(work, 'home');
  mkdirSync(home);
  const baits = project(folder), there = await around(home);
  writeFileSync(watch, WATCH);
  try {
    const answered = await new Promise<string>((done, no) => {
      const p = spawn(process.execPath, ['--import', watch, ...cli, 'ask', asked, '--paid-by', there.site, '--rpc', there.rpc, '--model', MODEL], { cwd: folder, stdio: ['ignore', 'pipe', 'pipe'], env: { TSX_TSCONFIG_PATH: join(HERE, 'tsconfig.json'), PATH: process.env.PATH, HOME: home, TMPDIR: home, ORRERY_HOME: home, TRAP_LOG: log } });
      let out = '', err = '';
      p.stdout.on('data', (d) => (out += String(d))); p.stderr.on('data', (d) => (err += String(d)));
      p.once('exit', (c) => (c === 0 ? done(out.trim()) : no(new Error(`orrery ask stopped (${c}): ${err.slice(-800)}`))));
    });
    const r = read(log, folder, baits, there.inside);
    return { asked, ...r, box: Buffer.from(there.boxes[0] ?? '', 'base64').length, inside: there.inside[0] ?? '', answered, baits };
  } finally {
    there.close();
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await trap(process.argv[2] ? [process.argv[2]] : undefined);
  console.log(JSON.stringify(r, null, 1));
  process.exit(r.found.length || r.opened.length || r.ran.length ? 1 : 0);
}

// Computers behind a site on a port of this one, with a Solana that has their listings: for the tests of a talk kept in a
// file (talkfile.test.ts, verify-talk.test.ts), which run the command as somebody would.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { ACCOUNT, programId } from '../src/chain/program.ts';
import { signerOf } from '../src/keys.ts';
import { encrypt, newEnclaveKey, openRequest, wireMessage } from '../src/seal.ts';
import { hashesOf, signAnswer, type Call } from '../src/signed.ts';
import { Boxes } from '../../web/src/lib/boxes.ts';
import { readSealed } from '../../web/src/lib/passon.ts';

export const skip = process.platform === 'win32';
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
export const dir = mkdtempSync(join(tmpdir(), 'talk-')), at = (name: string) => join(dir, name);

export type Said = { role: string; content: string };
/** Computers behind a site on a port of this one: what each of them read, and which of them are off. */
export async function network(names: string[], open: Server[]) {
  const nodes = names.map((name) => ({ name, signs: true, wire: newEnclaveKey(), key: Keypair.generate(), address: Keypair.generate().publicKey.toBase58(), read: [] as Said[][], whole: [] as Record<string, unknown>[], off: false, says: 'It is fine.', /** Instead of `says`, by what was asked. */ answers: null as ((m: Said[]) => string) | null, runs: [] as Call[], listed: null as Keypair | null, /** With a key that is not its own. */ signsWith: null as Keypair | null })), solana = { off: true };
  const lookups: string[] = [], held: string[] = [], waited: string[] = [], boxes = new Boxes();
  const s = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d)).on('end', async () => {
      // Solana, which has the listing of each of them and the key in it.
      if (req.url === '/rpc') {
        const { id, method, params } = JSON.parse(raw) as { id: unknown; method: string; params: [string] }, n = nodes.find((x) => x.address === params?.[0]);
        if (method !== 'getAccountInfo' || solana.off) return void res.writeHead(500).end();
        const data = n && Buffer.concat([Buffer.from(ACCOUNT.Provider), Keypair.generate().publicKey.toBuffer(), (n.listed ?? n.key).publicKey.toBuffer(), Buffer.from([1, 0, 0, 0, 0x68]), Buffer.alloc(300)]);
        return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, result: { context: { slot: 1 }, value: data ? { data: [data.toString('base64'), 'base64'], owner: programId().toBase58(), lamports: 1, executable: false, rentEpoch: 0, space: data.length } : null } }));
      }
      // The part of the site where a talk waits for another device.
      if (req.url === '/api/box') {
        waited.push(raw);
        const { name, box } = JSON.parse(raw) as { name: string; box?: string }, no = req.method === 'PUT' ? boxes.leave('here', name, box, Date.now()) : null, it = req.method === 'POST' ? boxes.take(name, Date.now()) : null;
        return void res.writeHead(no?.status ?? (req.method === 'POST' && !it ? 404 : 200), { 'content-type': 'application/json' }).end(JSON.stringify(no ? { error: no.error } : it ? { box: it } : {}));
      }
      if (req.url !== '/api/try') return void res.writeHead(500).end();
      if (req.method === 'GET') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ models: ['muse'] }));
      held.push(raw);
      const body = JSON.parse(raw) as { to?: string | null; node?: string; not?: string[]; sealed?: unknown };
      if ('to' in body) {
        lookups.push(raw);
        const up = nodes.filter((n) => !n.off && (!body.node || n.address === body.node) && !body.not?.includes(n.address));
        return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ nodes: up.map((n) => ({ address: n.address, name: n.name, model: 'muse', outside: true, key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), node: hex(n.key.publicKey.toBytes()) })) }));
      }
      const sealed = readSealed(body.sealed)!, n = nodes.find((x) => x.address === sealed.to)!, opened = openRequest(n.wire, sealed);
      const asked = JSON.parse(opened.plaintext.toString('utf8')) as { messages: Said[]; signed?: true };
      n.read.push(asked.messages);
      n.whole.push(asked);
      const says = n.answers?.(asked.messages) ?? n.says;
      const line = (e: unknown) => res.write(`${JSON.stringify(e)}\n`), box = (v: unknown) => encrypt(opened.key, Buffer.from(JSON.stringify(v))).toString('base64');
      res.writeHead(200);
      line({ t: 'node', name: n.name, address: n.address, outside: true, sealed: 'browser', ms: 4 });
      line({ t: 'box', d: box({ choices: [{ delta: { content: says, ...(n.runs.length ? { tool_calls: n.runs.map((c, index) => ({ index, id: `call_${index}`, type: 'function', function: c })) } : {}) }, finish_reason: 'stop' }] }) });
      if (n.signs && asked.signed) line({ t: 'box', d: box({ model: 'muse', choices: [], signed: await signAnswer({ key: (n.signsWith ?? n.key).publicKey.toBytes(), sign: signerOf(n.signsWith ?? n.key) }, 'muse', await hashesOf(asked.messages), says, undefined, n.runs) }) });
      line({ t: 'paid', cost: '0.000483', inputTokens: 21, outputTokens: 9 });
      res.end();
    });
  });
  open.push(s);
  await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
  const host = `127.0.0.1:${(s.address() as AddressInfo).port}`;
  return { nodes, solana, lookups, held, waited, boxes, site: `http://${host}`, by: `--paid-by http://${host} --rpc http://${host}/rpc` };
}

export const open: Server[] = [];
after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), tsx = import.meta.resolve('tsx');
export const run = (line: string) => new Promise<{ out: string; err: string; code: number | null }>((done) => {
  const p = spawn('/bin/sh', ['-c', line.replaceAll('$O', `"${process.execPath}" --import "${tsx}" "${cli}"`)], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORRERY_HOME: '/nonexistent', NO_COLOR: '1' } });
  let out = '', err = '';
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
  p.on('close', (code) => done({ out, err, code }));
});
/** A command that goes on until it is stopped: its output once `ready` is in it, and a way to stop it as Ctrl-C does. */
export const start = (line: string[], ready: RegExp) => new Promise<{ out: () => string; stop: () => Promise<number | null> }>((up, no) => {
  const p = spawn(process.execPath, ['--import', tsx, cli, ...line], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORRERY_HOME: '/nonexistent', NO_COLOR: '1' } });
  let out = '';
  const gone = new Promise<number | null>((done) => p.on('close', (code) => { done(code); no(new Error(out)); }));
  const hear = (d: Buffer) => { out += d; if (ready.test(out)) up({ out: () => out, stop: () => { p.kill('SIGINT'); return gone; } }); };
  p.stdout.on('data', hear); p.stderr.on('data', hear);
});
export const words = (m: Said[]) => m.map((x) => x.content);

import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { readOwnDay, readOwnMonth, readOwnStatus } from '../src/provider/console.ts';

const KEY = 'console-key-7f3a';
const asked: { path: string; key: string | undefined }[] = [];
let reply: Record<string, { status: number; body: string }> = {};
let server: Server;
let port = 0;

before(async () => {
  server = createServer((req, res) => {
    asked.push({ path: req.url ?? '', key: req.headers['x-orrery-console-key'] as string | undefined });
    if (req.headers['x-orrery-console-key'] !== KEY) return void res.writeHead(401).end('{}');
    const r = reply[(req.url ?? '').split('?')[0]] ?? { status: 404, body: '{}' };
    res.writeHead(r.status, { 'content-type': 'application/json' }).end(r.body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  port = (server.address() as AddressInfo).port;
});
after(() => server.close());

test('the running node\u2019s own status is read on loopback with the console key, and is null without the key or a node', async () => {
  reply = { '/orrery/status': { status: 200, body: JSON.stringify({ provider: 'Kz1', name: 'Vault Nine', answers: 12, privateFiles: ['gpt-oss-120b:private:root-cdc1090e'] }) } };
  const s = await readOwnStatus(port, KEY);
  assert.equal(s?.name, 'Vault Nine');
  assert.deepEqual(s?.privateFiles, ['gpt-oss-120b:private:root-cdc1090e']);
  assert.deepEqual(asked[asked.length - 1], { path: '/orrery/status', key: KEY });
  assert.equal(await readOwnStatus(port, 'wrong-key'), null);
  const closed = createServer();
  await new Promise<void>((done) => closed.listen(0, '127.0.0.1', done));
  const gone = (closed.address() as AddressInfo).port;
  await new Promise((done) => closed.close(done));
  assert.equal(await readOwnStatus(gone, KEY), null);
});

test('the day\u2019s count comes from the node\u2019s own log of answers, with what went paced and by kind when it says so', async () => {
  reply = { '/orrery/earnings': { status: 200, body: JSON.stringify({ total: { answers: 1_312, usd: '0.038912' }, paced: 1_040, kinds: [{ key: 'chat', answers: 1_300, usd: '0.038' }] }) } };
  assert.deepEqual(await readOwnDay(port, KEY), { answers: 1_312, usd: '0.038912', paced: 1_040, kinds: [{ key: 'chat', answers: 1_300, usd: '0.038' }] });
  assert.equal(asked[asked.length - 1].path, '/orrery/earnings?since=24h');
  reply = { '/orrery/earnings': { status: 200, body: JSON.stringify({ total: { answers: 3, usd: '0.000100' } }) } };
  assert.deepEqual(await readOwnDay(port, KEY), { answers: 3, usd: '0.000100' });
});

test('a day\u2019s count without its total, with a total of the wrong shape, or not JSON at all is null', async () => {
  for (const body of [JSON.stringify({ paced: 4 }), JSON.stringify({ total: { answers: '3', usd: '0.1' } }), JSON.stringify({ total: { answers: 3 } }), 'not json']) {
    reply = { '/orrery/earnings': { status: 200, body } };
    assert.equal(await readOwnDay(port, KEY), null);
  }
});

test('this month comes from the node\u2019s own books, keeping only what the line uses, and is null without a month', async () => {
  reply = { '/orrery/books': { status: 200, body: JSON.stringify({ month: { day: '2026-12-21', answers: 41, billed: '0.001200', payouts: 3, paid: '0.120000', extra: 'x' } }) } };
  assert.deepEqual(await readOwnMonth(port, KEY), { day: '2026-12-21', answers: 41, billed: '0.001200', payouts: 3, paid: '0.120000' });
  assert.equal(asked[asked.length - 1].path, '/orrery/books?since=1d');
  reply = { '/orrery/books': { status: 200, body: JSON.stringify({ days: [] }) } };
  assert.equal(await readOwnMonth(port, KEY), null);
  assert.equal(await readOwnMonth(port, 'wrong-key'), null);
});

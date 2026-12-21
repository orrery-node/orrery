import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { askSeen } from '../src/seen.ts';

const hits: string[] = [];
const servers: Server[] = [];
const at: Record<string, string> = {};
const serve = async (name: string, answer: (path: string) => { status: number; body: string }) => {
  const s = createServer((req, res) => { hits.push(`${name} ${req.url}`); const a = answer(req.url ?? ''); res.writeHead(a.status, { 'content-type': 'application/json' }).end(a.body); });
  await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
  servers.push(s);
  at[name] = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};
const seenBody = JSON.stringify({ address: '203.0.113.9', socket: '203.0.113.9', forwarded: [] });

before(async () => {
  await serve('old', () => ({ status: 404, body: '{}' }));
  await serve('odd', () => ({ status: 200, body: JSON.stringify({ address: 'not an address', socket: '', forwarded: [] }) }));
  await serve('kestrel', (p) => (p === '/v1/seen' ? { status: 200, body: seenBody } : { status: 404, body: '{}' }));
  await serve('late', () => ({ status: 200, body: seenBody }));
});
after(() => servers.forEach((s) => s.close()));

test('the address a node sees comes from the first node in turn that answers GET /v1/seen as a node should', async () => {
  hits.length = 0;
  const r = await askSeen([{ name: 'Old', endpoint: at.old }, { name: 'Odd', endpoint: at.odd }, { name: 'Kestrel', endpoint: `${at.kestrel}/` }, { name: 'Late', endpoint: at.late }], 4);
  assert.deepEqual(r, { name: 'Kestrel', seen: { address: '203.0.113.9', socket: '203.0.113.9', forwarded: [] } });
  assert.deepEqual(hits, ['old /v1/seen', 'odd /v1/seen', 'kestrel /v1/seen']);
});

test('no node among the first tries answers, so nothing is said, and the nodes after them are never asked', async () => {
  hits.length = 0;
  assert.equal(await askSeen([{ name: 'Old', endpoint: at.old }, { name: 'Odd', endpoint: at.odd }, { name: 'Kestrel', endpoint: at.kestrel }], 2), null);
  assert.deepEqual(hits, ['old /v1/seen', 'odd /v1/seen']);
  assert.equal(await askSeen([], 3), null);
});

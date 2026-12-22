import assert from 'node:assert/strict';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { healthUrl, publicIp, seenFromOutside, seenSentence, turns } from '../../web/src/lib/outside.ts';

const here = { allow: () => true, timeoutMs: 400 };
const open: { close(): unknown }[] = [];
after(() => open.forEach((s) => s.close()));
const listen = async (s: net.Server) => {
  open.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};
const PROVIDER = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const answering = (status: number, body: string, seen: http.IncomingMessage[] = []) =>
  listen(http.createServer((q, r) => {
    seen.push(q);
    r.writeHead(status, { 'content-type': 'application/json', location: 'http://127.0.0.1:1/health' }).end(body);
  }));

test('only addresses anyone on the internet can use are asked', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '100.63.255.255', '2606:4700::1111']) assert.equal(publicIp(ip), true, ip);
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '192.0.2.1', '198.18.0.1',
    '::1', '::', 'fe80::1', 'fd00::1', 'fc00::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '2001:db8::1', '2002:7f00:1::', 'ff02::1', 'not an address', '']) assert.equal(publicIp(ip), false, ip);
});

test('what is typed becomes the address of a node\u2019s /health', () => {
  const at = (t: string) => healthUrl(t)?.href ?? null;
  assert.equal(at('gpu.example.com'), 'https://gpu.example.com/health');
  assert.equal(at('  https://gpu.example.com/ '), 'https://gpu.example.com/health');
  assert.equal(at('http://gpu.example.com:7272'), 'http://gpu.example.com:7272/health');
  assert.equal(at('https://example.com/node/'), 'https://example.com/node/health');
  assert.equal(at('https://gpu.example.com/health'), 'https://gpu.example.com/health');
  for (const bad of ['', '   ', 'ftp://example.com', 'file:///etc/hosts', 'https://a:b@example.com', 'https://example.com/?x=1', 'https://example.com/#x', 'https://example.com:22', 'a b', 'https://example.com/%41', `https://${'a'.repeat(220)}.com`]) assert.equal(at(bad), null, bad);
});

test('a running node is seen with its models, and is asked once with a plain GET', async () => {
  const seen: http.IncomingMessage[] = [];
  const at = await answering(200, JSON.stringify({ ok: true, upstream: 'up', provider: PROVIDER, models: 2 }), seen);
  const s = await seenFromOutside(healthUrl(at)!, here);
  assert.equal(s.kind, 'node');
  assert.deepEqual(seen.map((q) => [q.method, q.url]), [['GET', '/health']]);
  assert.equal(seen[0].headers['x-orrery-own-check'], '1', 'the node does not take it for a router');
  assert.equal(seenSentence(s).ok, true);
  assert.match(seenSentence(s).text, /^Routers can reach it\. .* with 2 models, and its model server is up\.$/);
});

test('a node whose model server is down is told apart from an address that does not work', async () => {
  const at = await answering(200, JSON.stringify({ ok: true, upstream: 'down', provider: PROVIDER, models: 1 }));
  const said = seenSentence(await seenFromOutside(healthUrl(at)!, here));
  assert.equal(said.ok, false);
  assert.match(said.text, /^The address works: .*model server is not answering/);
});

test('anything that is not a node is named as something else, and a redirect is not followed', async () => {
  for (const [status, body] of [[200, '<html></html>'], [404, '{}'], [502, 'bad gateway'], [302, ''], [200, '{"ok":true}'], [200, JSON.stringify({ ok: true, provider: '<b>x</b>' })], [500, JSON.stringify({ ok: true, provider: PROVIDER })]] as const) {
    const seen: http.IncomingMessage[] = [];
    const at = await answering(status, body, seen);
    assert.deepEqual(await seenFromOutside(healthUrl(at)!, here), { kind: 'other', status }, `${status} ${body}`);
    assert.equal(seen.length, 1);
  }
  const long = await answering(200, 'x'.repeat(400_000));
  assert.deepEqual(await seenFromOutside(healthUrl(long)!, here), { kind: 'other', status: 200 });
});

test('no answer, a closed port and a cut connection each say what they are', async () => {
  const quiet = await listen(net.createServer(() => undefined));
  assert.deepEqual(await seenFromOutside(healthUrl(quiet)!, here), { kind: 'silent' });
  const cut = await listen(net.createServer((c) => c.once('data', () => c.destroy())));
  assert.deepEqual(await seenFromOutside(healthUrl(cut)!, here), { kind: 'cut' });
  const half = await listen(net.createServer((c) => c.once('data', () => c.write('HTTP/1.1 200 OK\r\ncontent-length: 90\r\n\r\n{"ok"', () => c.destroy()))));
  assert.deepEqual(await seenFromOutside(healthUrl(half)!, here), { kind: 'cut' });
  const gone = net.createServer();
  await new Promise<void>((r) => gone.listen(0, '127.0.0.1', r));
  const port = (gone.address() as AddressInfo).port;
  await new Promise((r) => gone.close(r));
  assert.deepEqual(await seenFromOutside(healthUrl(`http://127.0.0.1:${port}`)!, here), { kind: 'refused' });
  const plain = await answering(200, '{}');
  assert.deepEqual(await seenFromOutside(healthUrl(plain.replace('http:', 'https:'))!, here), { kind: 'no_tls' });
});

test('an address inside a network is refused before anything is sent, by number and by name', async () => {
  const seen: http.IncomingMessage[] = [];
  const at = await answering(200, '{}', seen);
  assert.deepEqual(await seenFromOutside(healthUrl(at)!), { kind: 'private' });
  assert.deepEqual(await seenFromOutside(healthUrl(at.replace('127.0.0.1', 'localhost'))!), { kind: 'private' });
  assert.deepEqual(await seenFromOutside(healthUrl(at.replace('127.0.0.1', '2130706433'))!), { kind: 'private' });
  assert.deepEqual(await seenFromOutside(healthUrl(at.replace('127.0.0.1', '[::ffff:127.0.0.1]'))!), { kind: 'private' });
  assert.equal(seen.length, 0);
});

test('checks are limited by place, by day and at the same time', () => {
  const t0 = Date.parse('2026-12-22T10:00:00Z');
  const gate = turns({ each: 2, windowMs: 600_000, perDay: 5, atOnce: 2 });
  const go = (who: string, at: number) => { const t = gate(who, at); return 'no' in t ? t.no : t; };
  const a = go('a', t0) as { done(): void };
  const b = go('b', t0) as { done(): void };
  assert.match(go('c', t0) as string, /running already/);
  a.done();
  a.done();
  const a2 = go('a', t0) as { done(): void };
  assert.match(go('c', t0) as string, /running already/, 'finishing twice frees one place, not two');
  b.done();
  a2.done();
  assert.match(go('a', t0 + 1) as string, /^2 checks in 10 minutes/);
  (go('a', t0 + 600_001) as { done(): void }).done();
  (go('d', t0 + 600_001) as { done(): void }).done();
  assert.match(go('e', t0 + 600_002) as string, /for today/);
  assert.equal(typeof go('e', Date.parse('2026-12-23T00:00:01Z')), 'object');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownAddresses, seenSays, type Seen } from '../src/seen.ts';
import type { Proxy } from '../src/proxy.ts';

const proxy: Proxy = { kind: 'socks5', host: '203.0.113.9', port: 1080, auth: null, user: null, pass: null, label: 'socks5://203.0.113.9:1080' };
const seen = (address: string, socket: string, forwarded: string[] = []): Seen => ({ address, socket, forwarded });
const own = ['198.51.100.20', '192.168.1.14'];

test('with no node that answers what it sees, nothing can be said either way', () => {
  assert.deepEqual(seenSays(null, null, proxy, own), { ok: null, detail: 'no node here answers GET /v1/seen, so none could say what address it sees (older nodes do not)' });
  assert.equal(seenSays('Kestrel', null, null, own).ok, null);
});

test('without a proxy the address a node sees is the one this computer\u2019s requests leave from, with the rest of what reached it', () => {
  const r = seenSays('Kestrel', seen('198.51.100.20', '10.0.0.3', ['198.51.100.20', '10.0.0.3']), null, own);
  assert.equal(r.ok, null);
  assert.equal(r.detail, "Kestrel sees 198.51.100.20 (also in what reached it: 10.0.0.3); no proxy is set, so that is the address this computer's requests leave from (--proxy hides it)");
});

test('a proxy that passes this computer\u2019s address on in a header fails, and so does one that sends from this computer', () => {
  const header = seenSays('Kestrel', seen('198.51.100.20', '203.0.113.9', ['198.51.100.20']), proxy, own);
  assert.equal(header.ok, false);
  assert.match(header.detail, /^Kestrel sees 198\.51\.100\.20, which is this computer's own address: the proxy at socks5:\/\/203\.0\.113\.9:1080 passes it on in a header/);
  const direct = seenSays('Kestrel', seen('198.51.100.20', '198.51.100.20'), proxy, own);
  assert.equal(direct.ok, false);
  assert.match(direct.detail, /sends from this computer, so it hides nothing$/);
});

test('a node that sees only the proxy\u2019s own address passes; any other address is given for the reader to compare', () => {
  assert.deepEqual(seenSays('Kestrel', seen('203.0.113.9', '203.0.113.9'), proxy, own), { ok: true, detail: 'Kestrel sees 203.0.113.9, the address of the proxy at socks5://203.0.113.9:1080' });
  const exit = seenSays('Kestrel', seen('192.0.2.77', '192.0.2.77'), proxy, own);
  assert.equal(exit.ok, null);
  assert.equal(exit.detail, 'Kestrel sees 192.0.2.77, through the proxy at socks5://203.0.113.9:1080; if that is not your own address, nodes do not learn yours');
});

test('this computer\u2019s own addresses leave out loopback and any interface zone', () => {
  const mine = ownAddresses();
  assert.ok(!mine.includes('127.0.0.1') && !mine.includes('::1'));
  assert.ok(mine.every((a) => !a.includes('%') && !a.startsWith('::ffff:')));
});

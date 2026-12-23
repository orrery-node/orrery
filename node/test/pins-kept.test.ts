import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import { paidInside, pinsUnreadableLine, readPinFile, Registry, type ProviderEntry } from '../src/router/registry.ts';
import { ownerOnly } from './on-windows.ts';

const key = () => Keypair.generate().publicKey;
const homeWith = (pins: string | null, trips: object[] | null) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'orrery-pins-kept-')), 'router');
  mkdirSync(dir, { recursive: true });
  if (pins !== null) writeFileSync(join(dir, 'pins.json'), pins);
  if (trips !== null) writeFileSync(join(dir, 'trips.jsonl'), trips.map((t) => JSON.stringify(t)).join('\n') + '\n');
  return { dir, pins: join(dir, 'pins.json'), trips: join(dir, 'trips.jsonl') };
};
const withEntry = (r: Registry, address: string, nodeKey = key()) => {
  r.entries.set(address, { address, account: { nodeKey } } as unknown as ProviderEntry);
  return nodeKey.toBase58();
};

test('a pin file is read whole or said to be unreadable: cut off, or anything but a list of node keys', () => {
  const a = key().toBase58(), b = key().toBase58();
  const at = (body: string) => homeWith(body, null).pins;
  assert.deepEqual(readPinFile(at(JSON.stringify({ inside: [a, b, a] }))), { pins: new Set([a, b]), unreadable: false });
  assert.deepEqual(readPinFile(at(`{"inside":["${a}"`)), { pins: new Set(), unreadable: true }, 'cut off mid-write');
  assert.deepEqual(readPinFile(at('{"inside":"abc"}')), { pins: new Set(), unreadable: true }, 'a string is not a set of its letters');
  assert.deepEqual(readPinFile(at(JSON.stringify({ inside: [a, 'not-a-key', 7, null] }))), { pins: new Set([a]), unreadable: true }, 'the keys that read are kept');
  assert.deepEqual(readPinFile(at('null')), { pins: new Set(), unreadable: true });
  assert.deepEqual(readPinFile(at('[]')), { pins: new Set(), unreadable: true });
  assert.deepEqual(readPinFile(at('{}')), { pins: new Set(), unreadable: false }, 'a router that pinned nothing yet');
  assert.deepEqual(readPinFile(join(tmpdir(), 'no-such-orrery-pins.json')), { pins: new Set(), unreadable: false });
  assert.deepEqual(readPinFile(), { pins: new Set(), unreadable: false });
});

test('a router whose pin file is cut off keeps it aside, says so once, and keeps payment inside again for each node its record shows it paid inside', () => {
  const A = key().toBase58(), B = key().toBase58(), C = key().toBase58();
  const cut = `{"inside":["${key().toBase58()}"`;
  const h = homeWith(cut, [
    { at: 1, provider: A, inside: true },
    { at: 2, provider: A, inside: true },
    { at: 3, provider: B, inside: true },
    { at: 4, provider: C },
  ]);
  assert.deepEqual(paidInside(h.trips), new Set([A, B]));
  const r = new Registry({} as never, { allowDev: false, measurements: [] }, h.pins, undefined, undefined, h.trips);
  assert.equal(r.pinsLine, pinsUnreadableLine(h.pins, `${h.pins}.unreadable`, 2));
  assert.match(r.pinsLine!, /could not be read whole, so it is kept as .*pins\.json\.unreadable; this router's own record of answers shows 2 nodes it paid inside the seal, and it keeps payment inside for them again from its next read of the map, nothing sent in the clear$/);
  assert.equal(readFileSync(`${h.pins}.unreadable`, 'utf8'), cut, 'kept as it was found');
  assert.equal(existsSync(h.pins), false);

  const keyA = withEntry(r, A), keyB = withEntry(r, B), keyC = withEntry(r, C);
  assert.equal(r.pinned(A), false, 'not before the map names its key');
  r.keepOnRecord(A, keyA);
  r.keepOnRecord(B, keyB);
  r.keepOnRecord(C, keyC);
  assert.deepEqual([r.pinned(A), r.pinned(B), r.pinned(C)], [true, true, false], 'a node paid in the clear is not pinned from the record');
  const written = JSON.parse(readFileSync(h.pins, 'utf8')) as { inside: string[] };
  assert.deepEqual(new Set(written.inside), new Set([keyA, keyB]), 'written whole');
  ownerOnly(h.pins, 0o600, 'the list of nodes this router uses is its owner’s');
  assert.deepEqual(readdirSync(h.dir).filter((f) => f.endsWith('.tmp')), [], 'no half-written copy left beside it');
});

test('a router with no record to go by says it keeps to each node again from its next signed answer', () => {
  const h = homeWith('{"inside":["x"', null);
  const r = new Registry({} as never, { allowDev: false, measurements: [] }, h.pins, undefined, undefined, undefined);
  assert.match(r.pinsLine!, /; this router has no record of paying a node inside the seal, so it keeps to each node again from that node's next signed answer$/);
  const A = key().toBase58();
  r.keepOnRecord(A, withEntry(r, A));
  assert.equal(r.pinned(A), false);
});

test('a pin file that reads is kept as it is: nothing said, nothing moved, the record not consulted', () => {
  const nodeKey = key();
  const A = key().toBase58(), B = key().toBase58();
  const h = homeWith(JSON.stringify({ inside: [nodeKey.toBase58()] }), [{ at: 1, provider: B, inside: true }]);
  const r = new Registry({} as never, { allowDev: false, measurements: [] }, h.pins, undefined, undefined, h.trips);
  assert.equal(r.pinsLine, null);
  assert.equal(existsSync(`${h.pins}.unreadable`), false);
  withEntry(r, A, nodeKey);
  assert.equal(r.pinned(A), true);
  r.keepOnRecord(B, withEntry(r, B));
  assert.equal(r.pinned(B), false);
});

test('the read of the map keeps to the record before it decides whether to ask a node for its wire key, and the router passes its record and says the line', () => {
  const reg = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
  assert.match(reg, /this\.keepOnRecord\(address, p\.nodeKey\.toBase58\(\)\);\n(\s+\/\/.*\n)+\s+if \(p\.active && \(!same \|\| \(!entry\.wire && this\.pins\.has\(p\.nodeKey\.toBase58\(\)\)\)\)\) \{/);
  assert.match(reg, /writePrivate\(this\.pinPath, JSON\.stringify\(\{ inside: \[\.\.\.this\.pins\] \}, null, 1\)\);/);
  const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
  assert.match(cli, /home\('router', 'pins\.json'\), keepNone \? undefined : home\('router', 'watched\.json'\), keepNone \? undefined : home\('router', 'first-images\.json'\), keepNone \? undefined : home\('router', 'trips\.jsonl'\)\);/);
  assert.match(cli, /if \(registry\.pinsLine\) console\.log\(registry\.pinsLine\);/);
});

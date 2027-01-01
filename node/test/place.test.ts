// Who stands where: two nodes at one address count as one owner, also when both are reached through a third.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Keypair } from '@solana/web3.js';
import { FROM_HEADER, markIn, networkOf, placeOf } from '../src/place.ts';
import { dialedFrom } from '../src/provider/carry.ts';
import { ownersOf } from '../src/router/scatter.ts';

const key = () => Keypair.generate().publicKey.toBase58(), A = key(), B = key(), C = key();

describe('the place of a node', () => {
  it('is the same file on the site and in the package', () => {
    assert.equal(readFileSync(new URL('../src/place.ts', import.meta.url), 'utf8'), readFileSync(new URL('../../web/src/lib/place.ts', import.meta.url), 'utf8'));
  });
  it('is its address, whatever the port, and on this computer itself the port too', () => {
    assert.equal(placeOf('https://cellar.example:7400'), placeOf('http://cellar.example:7401/'));
    assert.notEqual(placeOf('http://127.0.0.1:1'), placeOf('http://127.0.0.1:2'));
    assert.equal(placeOf('no address at all'), 'no address at all');
  });
  it('is where it dialed in from when another node stands in front, and never the one in front', () => {
    const at = (k: string, from?: string) => placeOf(`https://front.example/n/${k}`, from);
    assert.notEqual(at(A), placeOf('https://front.example'));
    assert.equal(at(A), at(B), 'nobody says where either of them is, so they count as one');
    assert.equal(at(A, 'abcdefghijkl'), at(B, 'abcdefghijkl'));
    assert.notEqual(at(A, 'abcdefghijkl'), at(B, 'mnopqrstuvwx'));
    assert.equal(placeOf('https://front.example/nodes/x'), 'front.example', 'any other path is no node behind it');
  });
  it('takes a mark as its carrier writes it, and nothing else for one', () => {
    assert.equal(markIn('Ab_-45678901'), 'Ab_-45678901');
    for (const no of [null, undefined, '', 'short', 'thirteen-long', '203.0.113.7!', 'twelve\nlong1']) assert.equal(markIn(no), undefined, String(no));
    assert.equal(FROM_HEADER, 'x-orrery-from');
  });
});

describe('where a node dialed in from', () => {
  it('is the address of the connection, and nothing the caller says of itself', () => {
    const lies = { 'x-forwarded-for': '198.51.100.1', 'cf-connecting-ip': '198.51.100.2' };
    for (const edge of [false, true]) assert.equal(dialedFrom('203.0.113.7', lies, edge), networkOf('203.0.113.7'));
    assert.equal(dialedFrom('::ffff:203.0.113.7', lies), '203.0.113.7');
    assert.equal(dialedFrom('2001:db8:1:2:3:4:5:6', {}), dialedFrom('2001:db8:1:2::9', {}), 'one home has the whole block');
  });
  it('is what the machine in front of this one wrote down, where there is one', () => {
    for (const near of ['10.0.0.4', '127.0.0.1', '::1', '172.20.1.1', '192.168.0.9', '::ffff:10.1.2.3', 'fd00::1', '100.64.0.1']) assert.equal(dialedFrom(near, { 'x-forwarded-for': '198.51.100.1, 203.0.113.7' }), '203.0.113.7', near);
    assert.equal(dialedFrom('172.32.0.1', { 'x-forwarded-for': '203.0.113.7' }), '172.32.0.1', 'that one is on the internet');
  });
  it('believes cf-connecting-ip only where the host of this node writes it', () => {
    const h = { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '203.0.113.7, 198.51.100.9' };
    assert.equal(dialedFrom('10.0.0.4', h, true), '203.0.113.7');
    assert.equal(dialedFrom('10.0.0.4', h), '198.51.100.9');
  });
});

describe('the owners of nodes behind another one', () => {
  const of = (...n: [string, string, string, string?][]) => ownersOf(n.map(([address, wallet, endpoint, from]) => ({ address, wallet, endpoint, ...(from ? { from } : {}) })));
  const at = (k: string) => `https://front.example/n/${k}`, count = (m: Map<string, string>) => new Set(m.values()).size;
  it('are told apart by where they dialed in from, and from the one in front', () => {
    assert.equal(count(of(['f', 'w0', 'https://front.example'], ['a', 'w1', at(A), 'mark-one-abc'], ['b', 'w2', at(B), 'mark-two-abc'])), 3);
    assert.equal(count(of(['f', 'w0', 'https://front.example'], ['a', 'w1', at(A), 'mark-one-abc'], ['b', 'w2', at(B), 'mark-one-abc'])), 2, 'two wallets at one address');
    assert.equal(count(of(['a', 'w1', at(A), 'mark-one-abc'], ['b', 'w1', at(B), 'mark-two-abc'])), 1, 'one wallet at two');
  });
  it('count as one while one of them has no mark, which could stand beside any other', () => {
    assert.equal(count(of(['f', 'w0', 'https://front.example'], ['a', 'w1', at(A), 'mark-one-abc'], ['b', 'w2', at(B), 'mark-two-abc'], ['c', 'w3', at(C)])), 2);
  });
});

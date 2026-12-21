import assert from 'node:assert/strict';
import { test } from 'node:test';
import { derInt, valueAfter } from '../src/tee/der.ts';

const OID = '2b0601040181e40f01';
const oid = (body: string) => `06${(body.length / 2).toString(16).padStart(2, '0')}${body}`;
const hex = (s: string) => Buffer.from(s, 'hex');

test('reads the value that follows an object identifier when its tag matches', () => {
  const raw = hex(`3010${oid(OID)}0403aabbcc`);
  assert.equal(valueAfter(raw, OID, 0x04)?.toString('hex'), 'aabbcc');
});

test('steps over the critical flag an extension may carry between its id and its value', () => {
  const raw = hex(`3013${oid(OID)}0101ff0403aabbcc`);
  assert.equal(valueAfter(raw, OID, 0x04)?.toString('hex'), 'aabbcc');
});

test('gives nothing when the identifier is not there or the value has another tag', () => {
  const raw = hex(`3010${oid(OID)}0403aabbcc`);
  assert.equal(valueAfter(raw, '2b0601040181e40f02', 0x04), null);
  assert.equal(valueAfter(raw, OID, 0x02), null);
});

test('reads a value whose length is in the long form', () => {
  const body = 'ab'.repeat(200);
  const raw = hex(`${oid(OID)}0481c8${body}`);
  assert.equal(valueAfter(raw, OID, 0x04)?.length, 200);
  const two = hex(`${oid(OID)}04820104${'cd'.repeat(260)}`);
  assert.equal(valueAfter(two, OID, 0x04)?.length, 260);
  assert.equal(valueAfter(two, OID, 0x04)?.toString('hex'), 'cd'.repeat(260));
});

test('gives nothing when the length runs past the end of what was read', () => {
  assert.equal(valueAfter(hex(`${oid(OID)}0405aabb`), OID, 0x04), null);
  assert.equal(valueAfter(hex(`${oid(OID)}0481ffaabb`), OID, 0x04), null);
});

test('reads an unsigned integer of any length, and nothing as zero', () => {
  assert.equal(derInt(hex('')), 0);
  assert.equal(derInt(hex('00ff')), 255);
  assert.equal(derInt(hex('0102')), 258);
  assert.equal(derInt(hex('01000000')), 16_777_216);
});

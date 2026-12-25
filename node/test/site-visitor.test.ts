import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { networkOf, visitorOf } from '../../web/src/lib/visitor.ts';
import { turns } from '../../web/src/lib/outside.ts';
import { visitorOf as deskVisitor } from '../src/desk/desk.ts';

const from = (h: Record<string, string>) => visitorOf(new Headers(h));

describe('who a request to the site is from', () => {
  it('is the address the edge wrote, whatever list came with the request', () => {
    assert.equal(from({ 'cf-connecting-ip': '203.0.113.7' }), '203.0.113.7');
    assert.equal(from({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '6.6.6.6, 203.0.113.7, 10.0.0.2' }), '203.0.113.7');
    assert.equal(from({ 'cf-connecting-ip': ' 203.0.113.7 ', 'x-real-ip': '6.6.6.6', 'true-client-ip': '6.6.6.6' }), '203.0.113.7');
  });

  it('is the last entry of the list when the edge said nothing, never the first', () => {
    assert.equal(from({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' }), '203.0.113.7');
    assert.equal(from({ 'x-forwarded-for': '203.0.113.7' }), '203.0.113.7');
    assert.equal(from({ 'cf-connecting-ip': '', 'x-forwarded-for': '203.0.113.7' }), '203.0.113.7');
    assert.equal(from({}), 'local');
  });

  it('is one home for a whole IPv6 block, the way a desk counts it', () => {
    assert.equal(from({ 'cf-connecting-ip': '2001:db8:1:2:aaaa::1' }), from({ 'cf-connecting-ip': '2001:0DB8:1:2:bbbb:cccc:0:9' }));
    assert.notEqual(from({ 'cf-connecting-ip': '2001:db8:1:2::1' }), from({ 'cf-connecting-ip': '2001:db8:1:3::1' }));
    for (const a of ['203.0.113.7', '::ffff:203.0.113.7', '2001:db8::1', '[2001:db8:1:2:3:4:5:6]', 'fe80::1%en0', '::1']) assert.equal(networkOf(a), deskVisitor(a), a);
  });

  it('keeps one count for someone who writes a new address on every request', () => {
    const gate = turns({ each: 6, windowMs: 600_000, perDay: 300, atOnce: 4 }), now = Date.UTC(2026, 11, 24, 12);
    const said = Array.from({ length: 9 }, (_, i) => {
      const t = gate(from({ 'x-forwarded-for': `198.51.100.${i}`, 'cf-connecting-ip': '203.0.113.7' }), now + i);
      if ('done' in t) t.done();
      return 'done' in t;
    });
    assert.deepEqual(said, [true, true, true, true, true, true, false, false, false]);
  });

  it('is read in one place: no route looks at these headers by itself', () => {
    const api = new URL('../../web/src/app/', import.meta.url);
    const routes = readdirSync(api, { recursive: true, encoding: 'utf8' }).filter((f) => /(^|\/)route\.ts$/.test(f));
    const by = (re: RegExp) => routes.filter((f) => re.test(readFileSync(new URL(f, api), 'utf8')));
    assert.deepEqual(by(/x-forwarded-for|cf-connecting-ip|x-real-ip|true-client-ip/i), []);
    assert.equal(by(/visitorOf\(req\.headers\)/).length, 11);
  });
});

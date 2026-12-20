import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ROUTER_PORT } from '../src/brand.ts';
import { parseModel } from '../src/router/policy.ts';
import { IN_CODE, IN_CODE_KINDS, IN_CODE_LOCAL, IN_CODE_NOTE, SEALED_HEADER, SEALED_KINDS } from '../../web/src/lib/private-in-code.ts';

// The private inference page shows how your own code refuses an answer that was not sealed. What it promises is held
// here to the router: the header is set only with the enclave the router verified, it is never read from a node's
// answer, and the request in the example goes to the router's own port on the privacy route.
const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');

describe('the private inference page on checking an answer in your own code', () => {
  it('names the header the router sets with the enclave it verified, and only then', () => {
    const at = server.indexOf('const enclaveHeaders');
    assert.ok(at > 0);
    const line = server.slice(at, server.indexOf('\n', at));
    assert.match(line, /= enclave \? \{ 'x-orrery-sealed': '1', 'x-orrery-enclave': enclave\.kind/);
    assert.match(line, /\} : \{\};$/);
    assert.equal(server.split(`'${SEALED_HEADER}'`).length - 1, 1);
    assert.ok(IN_CODE.includes(`r.headers.get('${SEALED_HEADER}') !== '1'`));
  });

  it('never takes the header from a node', () => {
    assert.doesNotMatch(server, /headers\.get\('x-orrery-sealed'\)/);
    assert.doesNotMatch(server, /headers\.forEach|for \(const \[[a-z]+, [a-z]+\] of r\.headers/);
    assert.match(IN_CODE_NOTE, /never passes one on from a node/);
  });

  it('sends the example to the router\'s port on the privacy route', () => {
    assert.ok(IN_CODE.includes(`fetch('http://localhost:${ROUTER_PORT}/v1/chat/completions'`));
    const model = /model: '([^']+)'/.exec(IN_CODE)![1];
    assert.deepEqual(parseModel(model, 'price'), { model: 'llama-3.3-70b', route: 'privacy' });
    for (const h of ['x-orrery-enclave', 'x-orrery-enclave-checked']) assert.ok(server.includes(`'${h}': enclave.`), h);
  });

  it('says an answer from this computer is marked local and carries no seal', () => {
    const local = server.slice(server.indexOf("'x-orrery-local': '1'") - 200, server.indexOf("'x-orrery-local': '1'") + 400);
    assert.ok(local.includes("'x-orrery-route': 'local'"));
    assert.ok(!local.includes('x-orrery-sealed'));
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.match(cli, /--local <url>\s+answer from the model server on this computer/);
    assert.match(IN_CODE_LOCAL, /orrery router --local <url>\) carries x-orrery-local: 1/);
  });

  it('names every other kind of work :private seals, each a route the router serves through the same path as chat', () => {
    assert.deepEqual(SEALED_KINDS.map((k) => k.path), ['/v1/embeddings', '/v1/rerank', '/v1/audio/speech', '/v1/images/generations']);
    for (const k of SEALED_KINDS) {
      const at = server.indexOf(`req.method === 'POST' && (url.pathname === '${k.path}'`);
      assert.ok(at > 0, k.path);
      const handler = /return await this\.([a-z]+)\(req, res\)/.exec(server.slice(at, server.indexOf('\n', at)))?.[1];
      assert.ok(handler, k.path);
      const from = server.indexOf(`  private async ${handler}(`);
      assert.ok(from > 0, handler);
      const body = server.slice(from, server.indexOf('\n  }\n', from));
      assert.match(body, /return this\.serve\(\{ \.\.\.a, stream: false \}, req, res, \{ kind: '[a-z]+'/, k.path);
      assert.ok(IN_CODE_KINDS.includes(`${k.what} on ${k.path}`), k.path);
    }
    assert.match(IN_CODE_KINDS, /^Not only chat\. With :private on the model name, /);
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /\{IN_CODE_FORMATS\}<\/p>\n\s+<p className="prv__fail">\{IN_CODE_KINDS\}<\/p>/);
  });

  it('shows it on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /Check it in your code/);
    assert.match(page, /\{IN_CODE_NOTE\}/);
    assert.match(page, /\{IN_CODE\}/);
    assert.match(page, /\{IN_CODE_LOCAL\}/);
  });
});

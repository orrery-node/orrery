import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { IN_CODE_FORMATS, SEALED_HEADER } from '../../web/src/lib/private-in-code.ts';

// The private inference page says :private seals the same on /v1/messages and /v1/responses. Held here to the router:
// both are served by the same path a chat completion is, which sets the header with the enclave it verified, and the
// rehearsal asks both with :private and checks the seal.
const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
const body = (name: string) => {
  const at = server.indexOf(`private async ${name}(req: IncomingMessage, res: ServerResponse) {`);
  assert.ok(at > 0, name);
  return server.slice(at, server.indexOf('\n  }\n', at));
};

describe('the private inference page on :private in other API shapes', () => {
  it('names both shapes and the same header', () => {
    assert.match(IN_CODE_FORMATS, /an Anthropic client on \/v1\/messages and an OpenAI Responses client on \/v1\/responses/);
    assert.ok(IN_CODE_FORMATS.includes(`the same ${SEALED_HEADER}: 1, streamed or not`));
    assert.match(IN_CODE_FORMATS, /refused, in the shape that client reads, with nothing sent\.$/);
  });

  it('is so in the router: both go through the one path that seals and sets the header', () => {
    assert.match(body('messages'), /return this\.serve\(toOpenAI\(a\), req, res, \{ kind: 'anthropic'/);
    assert.match(body('responses'), /this\.serve\(/);
    assert.match(server, /url\.pathname\.startsWith\('\/v1\/messages'\)\) return send\(res, e\.status \?\? 500, anthropicError\(/);
  });

  it('is checked in the rehearsal and shown on the page', () => {
    const e2e = readFileSync(new URL('../devtools/e2e.ts', import.meta.url), 'utf8');
    assert.ok(e2e.includes("check(':private seals the same on /v1/messages and /v1/responses:"));
    assert.ok(e2e.includes("post('/v1/messages', { model: 'qwen3-32b:private'"));
    assert.ok(e2e.includes("post('/v1/responses', { model: 'qwen3-32b:private'"));
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /\{IN_CODE\}<\/pre>\n\s*<p className="prv__fail">\{IN_CODE_FORMATS\}<\/p>/);
  });
});

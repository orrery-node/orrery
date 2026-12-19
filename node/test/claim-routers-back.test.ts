import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { DEFAULT_REFRESH_SECS } from '../src/router/server.ts';
import { ROUTER_READ_SECS, routersBackLine } from '../src/provider/claim-renew.ts';

// A node in an enclave that replaces a claim naming another key or report says, right after, when sealed prompts come
// back: from each router's next read of the map. For a new key, what a request sealed to the old one meets until then.
describe('a node that replaced its enclave claim says when routers seal to it again', () => {
  it('names the router\'s own default read of the map', () => {
    assert.equal(ROUTER_READ_SECS, DEFAULT_REFRESH_SECS);
  });

  it('for a new key, says a request sealed to the old one is refused before anything is owed', () => {
    assert.equal(routersBackLine('key'), 'routers seal :private requests to this node again from their next read of the map, every 60 seconds unless a router sets --refresh; until then a request sealed to the old key is refused with 409 enclave_key before anything is owed');
    assert.equal(routersBackLine('report'), 'routers seal :private requests to this node again from their next read of the map, every 60 seconds unless a router sets --refresh');
  });

  it('is said after the replaced line and only when a claim was replaced, and matches what the node and router do', () => {
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    const registry = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
    assert.match(node, /const line = step\.stale \? replacedLine\(\{ stale: step\.stale, until, tx \}\) : renewedLine\(\{ was: end, until, tx \}\);\n\s+this\.log\(line\);\n\s+if \(step\.stale\) this\.log\(routersBackLine\(step\.stale\)\);/);
    assert.match(node, /return fail\(res, 409, 'enclave_key', ENCLAVE_KEY_REFUSAL\);/);
    assert.match(server, /this\.timer = setInterval\(\(\) => \{\n\s+void this\.o\.registry\.refresh\(\)/);
    assert.match(registry, /entry\.tee = await this\.checkTee\(entry\);/);
  });
});

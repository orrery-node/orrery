import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { INSIDE_ONLY_SKIPPED, InsideOnlyNodes, insideOnlyLine, PaidInHeadersRefused, paysInside } from '../src/router/inside-only.ts';

const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');

// A node with "paymentInsideOnly": true turns away a request paid in headers (403 payment_inside_only). The router asks
// the next node and does not count it against the node; until its next read of the map it sends that node nothing more
// paid in headers, and still sends it what is paid inside the seal.
describe('a router whose request paid in headers comes back 403 payment_inside_only', () => {
  it('pays inside only to a node whose signed wire key says it reads payment there, on a sealed request', () => {
    assert.equal(paysInside({ wire: Buffer.alloc(32), wireInside: true }, false), true);
    assert.equal(paysInside({ wire: null, wireInside: true }, true), true);
    assert.equal(paysInside({ wire: null, wireInside: true }, false), false);
    assert.equal(paysInside({ wire: Buffer.alloc(32), wireInside: false }, true), false);
    assert.equal(paysInside({ wire: Buffer.alloc(32) }, false), false);
  });

  it('skips that node for requests paid in headers until the next read of the map, and never for one paid inside', () => {
    const n = new InsideOnlyNodes();
    assert.equal(n.marked('Iron', 100), false);
    assert.equal(n.skips('Iron', 100, false), false);
    n.mark('Iron', 100);
    assert.equal(n.marked('Iron', 100), true);
    assert.equal(n.skips('Iron', 100, false), true);
    assert.equal(n.skips('Iron', 100, true), false);
    assert.equal(n.skips('Vault', 100, false), false);
    assert.equal(n.marked('Iron', 200), false);
    assert.equal(n.skips('Iron', 200, false), false);
    n.mark('Iron', 200);
    assert.equal(n.skips('Iron', 200, false), true);
  });

  it('says what happened in the words the nodes tried are listed in, and keeps the code a client already matches', () => {
    const e = new PaidInHeadersRefused();
    assert.ok(e instanceof Error);
    assert.ok(e.message.startsWith('provider answered 403 (payment_inside_only)'));
    assert.match(e.message, /nothing more paid in headers goes to it until the next read of the map/);
    assert.equal(insideOnlyLine('Ironbridge Compute'), 'Ironbridge Compute takes payment only inside the seal (403 payment_inside_only) and this request paid in headers: the next node is asked, nothing more paid in headers goes to Ironbridge Compute until the next read of the map, and nothing is counted against the node');
    assert.equal(INSIDE_ONLY_SKIPPED, 'takes payment only inside the seal; nothing paid in headers goes to it until the next read of the map');
  });

  it('is wired into the router: the refusal is marked and thrown, the loop goes on without counting it, and status shows it', () => {
    const refusal = server.indexOf("if (r.status === 403 && code === 'payment_inside_only' && !inside) {");
    assert.ok(refusal > 0);
    const block = server.slice(refusal, refusal + 400);
    assert.match(block, /this\.insideOnly\.mark\(address, this\.o\.registry\.refreshedAt\);/);
    assert.match(block, /throw new PaidInHeadersRefused\(\);/);
    assert.ok(refusal > server.indexOf("code === 'sealed_only'"), 'after the sealed retry, so a node that is sealed only is resent sealed first');
    assert.match(server, /const inside = paysInside\(cand\.entry, cand\.sealed\);/);
    const caught = server.indexOf('if (err instanceof PaidInHeadersRefused) {');
    const counted = server.indexOf('this.stats.fail(cand.entry.address);');
    assert.ok(caught > 0 && counted > caught, 'caught before a failure is counted');
    assert.match(server.slice(caught, caught + 300), /allAway = false;\s+continue;/);
    const skip = server.indexOf('if (this.insideOnly.skips(cand.entry.address, this.o.registry.refreshedAt, paysInside(cand.entry, cand.sealed))) {');
    assert.ok(skip > 0 && skip < caught, 'skipped before the request is sent');
    assert.match(server.slice(skip, skip + 300), /INSIDE_ONLY_SKIPPED/);
    assert.match(server, /\.\.\.\(this\.insideOnly\.marked\(e\.address, this\.o\.registry\.refreshedAt\) \? \{ paidInHeadersRefused: true \} : \{\}\),/);
  });
});

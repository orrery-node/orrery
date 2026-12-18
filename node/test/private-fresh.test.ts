import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ROUTER_PORT } from '../src/brand.ts';
import { MAX_CHECK_AGE_HEADER, tooOldLine } from '../src/router/check-age.ts';
import { FRESH_CMD, FRESH_HEADER, FRESH_REFUSED, FRESH_SECS } from '../../web/src/lib/private-fresh.ts';

// The private inference page shows how a request asks for a more recent enclave check. The header and the refusal are
// held here to the router's own: the name it reads and the sentence it says when no enclave was checked in time.
describe('the private inference page on asking for a more recent check', () => {
  it('names the header the router reads, on a request to the router\'s own port', () => {
    assert.equal(FRESH_HEADER, MAX_CHECK_AGE_HEADER);
    assert.ok(FRESH_CMD.startsWith(`curl localhost:${ROUTER_PORT}/v1/chat/completions -H '${MAX_CHECK_AGE_HEADER}: ${FRESH_SECS}'`));
  });

  it('quotes the refusal the router gives, word for word', () => {
    const now = Date.parse('2026-12-18T19:00:00.000Z');
    const vault = { entry: { address: 'VaultNineAddress1111111111111111', manifest: { name: 'Vault Nine' }, tee: { verified: true }, teeAt: now - 20_000 } };
    assert.equal(FRESH_REFUSED, tooOldLine('llama-3.3-70b', 10, [vault], now, 60));
  });

  it('shows it on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /Ask for a more recent check/);
    assert.match(page, /\{FRESH_CMD\}/);
    assert.match(page, /\{FRESH_REFUSED\}/);
  });
});

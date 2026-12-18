import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_REFRESH_SECS } from '../src/router/server.ts';
import { privateChangeLines, type EnclaveAtStart } from '../src/router/private-start.ts';
import { STALE_AFTER_READS, staleAfterMs, staleReason } from '../src/router/stale-check.ts';
import { LET_GO, REFRESH_SECS, STALE_READS } from '../../web/src/lib/private-letgo.ts';

// The private inference page counts a map that cannot be read among the ways a router lets go of a node: its numbers
// are the router's own limit, and its line is what the router logs then.
describe('the private inference page on a router that cannot read the map', () => {
  const row = LET_GO.find((r) => r.when.startsWith('Your router cannot read the map'));

  it('gives the router\'s own limit on how old a check may be', () => {
    assert.ok(row);
    assert.equal(STALE_READS, STALE_AFTER_READS);
    assert.equal(STALE_READS * REFRESH_SECS * 1000, staleAfterMs(DEFAULT_REFRESH_SECS));
    assert.match(row!.stops, /older than 5 reads of the map: 5 minutes at the default --refresh/);
  });

  it('quotes the line the router writes then, word for word', () => {
    const vault: EnclaveAtStart = { address: 'Vault111', name: 'Vault Nine', models: ['llama-3.3-70b'], tee: { verified: true } };
    const now = Date.parse('2026-12-18T15:30:00.000Z');
    assert.equal(row!.says, privateChangeLines([vault], [{ ...vault, tee: { verified: false, reason: staleReason(360_000, now) } }])[0]);
  });
});

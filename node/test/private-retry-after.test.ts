import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ENCLAVE_KEY_MOVED, nextReadSecs } from '../src/router/enclave-moved.ts';
import { DEFAULT_REFRESH_SECS } from '../src/router/server.ts';

// A :private request refused while a node of its model waits for its recheck after 409 enclave_key says when to ask
// again: Retry-After, the seconds until the router's next read of the map checks that node again.
describe('Retry-After on a :private refusal while a node waits for its recheck', () => {
  const read = Date.UTC(2026, 11, 19, 15, 0, 0);

  it('counts the seconds to the next read of the map, rounded up', () => {
    assert.equal(nextReadSecs(read, 60, read + 15_500), 45);
    assert.equal(nextReadSecs(read, 60, read), 60);
    assert.equal(nextReadSecs(read, 60, read + 59_999), 1);
    assert.equal(nextReadSecs(read, 300, read + 60_000), 240);
  });

  it('says a whole period when the read is overdue, as when the map could not be read', () => {
    assert.equal(nextReadSecs(read, 60, read + 60_000), 60);
    assert.equal(nextReadSecs(read, 60, read + 10 * 60_000), 60);
    assert.equal(nextReadSecs(0, DEFAULT_REFRESH_SECS, read), DEFAULT_REFRESH_SECS);
  });

  it('is put on every :private refusal, only while a node of the model waits, from what the router holds', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    const at = server.indexOf('  private refusedPrivate(model: string, e: Unserved): Unserved {');
    assert.ok(at > 0);
    const body = server.slice(at, server.indexOf('\n  }\n', at));
    assert.match(body, /const recheck: Record<string, string> = this\.o\.registry\.offers\(model\)\.some\(\(o\) => o\.entry\.tee\?\.reason === ENCLAVE_KEY_MOVED\)\n\s+\? \{ 'retry-after': String\(nextReadSecs\(this\.o\.registry\.refreshedAt, this\.o\.refreshSecs \?\? DEFAULT_REFRESH_SECS, Date\.now\(\)\)\) \}\n\s+: \{\};/);
    assert.match(body, /\{ \.\.\.e\.headers, \.\.\.recheck, /);
    assert.doesNotMatch(body, /getAccountInfo|connection|fetch/);
    const registry = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
    assert.match(registry, /this\.refreshedAt = Date\.now\(\);/);
    assert.match(registry, /reason: ENCLAVE_KEY_MOVED, enclaveKey: e\.tee\.enclaveKey \};/);
    assert.match(ENCLAVE_KEY_MOVED, /checked again on the next read of the map$/);
  });
});

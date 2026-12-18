import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_CHECK_AGE_HEADER, checkedWithin, parseMaxCheckAge, tooOldLine } from '../src/router/check-age.ts';

// A request can ask for a fresher check than the router's own limit: x-orrery-max-check-age sends it sealed, and only
// to an enclave the router checked within that many seconds, or not at all, saying which enclave came closest.
describe('a request that sets how recent the enclave check behind it must be', () => {
  const now = Date.parse('2026-12-18T16:30:00.000Z');
  const entry = (name: string, verified: boolean, agoMs?: number) => ({
    entry: { address: `${name.replace(/\s/g, '')}Address11111111111111111111`, manifest: { name }, tee: { verified }, teeAt: agoMs === undefined ? undefined : now - agoMs },
  });

  it('reads whole seconds from 1 to a day, with or without an s, and refuses anything else', () => {
    assert.equal(MAX_CHECK_AGE_HEADER, 'x-orrery-max-check-age');
    assert.equal(parseMaxCheckAge(undefined), null);
    assert.equal(parseMaxCheckAge('30'), 30);
    assert.equal(parseMaxCheckAge(' 45s '), 45);
    assert.equal(parseMaxCheckAge('86400'), 86_400);
    for (const bad of ['0', '-5', '1.5', 'soon', '', '86401']) {
      assert.throws(() => parseMaxCheckAge(bad), /x-orrery-max-check-age is a whole number of seconds from 1 to 86400, such as 30, and nothing was sent/);
    }
  });

  it('keeps only enclaves that passed a check made within the limit', () => {
    const fresh = entry('Vault Nine', true, 12_000);
    const edge = entry('Halo', true, 30_000);
    const old = entry('Ironbridge', true, 41_000);
    const failed = entry('Quarry', false, 1_000);
    const never = entry('Ember', true);
    assert.deepEqual(checkedWithin([fresh, edge, old, failed, never], 30, now).map((o) => o.entry.manifest.name), ['Vault Nine', 'Halo']);
    assert.deepEqual(checkedWithin([old, failed, never], 30, now), []);
  });

  it('says which enclave was checked last, how long ago, and how often the router checks', () => {
    const offers = [entry('Ironbridge', true, 95_000), entry('Vault Nine', true, 41_000), entry('Quarry', false, 1_000)];
    assert.equal(tooOldLine('llama-3.3-70b', 30, offers, now, 60),
      'no enclave serving llama-3.3-70b was checked by this router in the last 30 s (x-orrery-max-check-age); the most recent, Vault Nine, was checked 41 s ago. This router checks every enclave each time it reads the map, every 60 s, and nothing was sent');
    assert.equal(tooOldLine('llama-3.3-70b', 30, [entry('Quarry', false, 1_000)], now, 60),
      'no enclave serving llama-3.3-70b was checked by this router in the last 30 s (x-orrery-max-check-age); this router checks every enclave each time it reads the map, every 60 s, and nothing was sent');
  });
});

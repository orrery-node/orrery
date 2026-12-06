import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { asksKeepPlace } from '../src/router/policy.ts';

describe('orrery router --keep-place', () => {
  it('asks for the place on every request when the router was started with it, unless the request says 0', () => {
    assert.equal(asksKeepPlace(undefined, true), true);
    assert.equal(asksKeepPlace('', true), true);
    assert.equal(asksKeepPlace('1', true), true);
    assert.equal(asksKeepPlace('0', true), false);
    assert.equal(asksKeepPlace(' 0 ', true), false);
  });

  it('without it, only a request that says 1 asks', () => {
    assert.equal(asksKeepPlace('1', false), true);
    assert.equal(asksKeepPlace(['1'], false), true);
    assert.equal(asksKeepPlace(undefined, false), false);
    assert.equal(asksKeepPlace('0', false), false);
    assert.equal(asksKeepPlace('yes', false), false);
  });
});

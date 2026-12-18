import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { DEFAULT_REFRESH_SECS } from '../src/router/server.ts';
import { STALE_AFTER_READS, staleAfterMs } from '../src/router/stale-check.ts';
import { MAX_CHECK_AGE_HEADER, MAX_CHECK_AGE_LIMIT } from '../src/router/check-age.ts';
import { READS_QUIET_AFTER_MS } from '../src/provider/reach.ts';
import { CLOCK } from '../../web/src/lib/private-clock.ts';

// The private inference page puts every clock behind a sealed prompt in one table. Each number is held to the code.
describe('the private inference page on how recent every check is', () => {
  const when = (start: string) => CLOCK.find((r) => r.what.startsWith(start))!.when;

  it('gives the router\'s default refresh and how many reads a check may miss', () => {
    assert.ok(when('Your router reads the map').startsWith(`every ${DEFAULT_REFRESH_SECS} s,`));
    const min = staleAfterMs(DEFAULT_REFRESH_SECS) / 60_000;
    assert.ok(when('A check too old').startsWith(`older than ${STALE_AFTER_READS} reads of the map: ${min} min at the default`));
  });

  it('gives the range a request may ask for and when a node notices', () => {
    assert.equal(when('A request that asks'), `${MAX_CHECK_AGE_HEADER}, from 1 s to ${MAX_CHECK_AGE_LIMIT.toLocaleString('en-US')} s`);
    assert.ok(when('A node in an enclave').startsWith(`its log says so after ${READS_QUIET_AFTER_MS / 60_000} min without a read`));
  });

  it('says a claim stops counting from its last second, as the router\'s registry does', () => {
    const registry = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
    assert.match(registry, /lapseClaims\(now = Date\.now\(\)\)/);
    assert.equal(when('A claim on chain'), 'from that second, not at the next read');
  });

  it('shows the table on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /How recent every check is/);
    assert.match(page, /CLOCK\.map/);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { MAX_CHECK_AGE_HEADER, MAX_CHECK_AGE_LIMIT } from '../src/router/check-age.ts';
import { PAYMENT_HEADER } from '../src/router/payment-ask.ts';
import { PRIVATE_HEADERS } from '../../web/src/lib/docs-private-headers.ts';

// /docs lists the request headers that keep a request private. Each must be one the router reads today.
describe('the docs on headers that keep a request private', () => {
  const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
  const names = PRIVATE_HEADERS.map((h) => h.header.split(':')[0]);

  it('names only headers the router reads', () => {
    assert.deepEqual(names, ['x-orrery-route', MAX_CHECK_AGE_HEADER, 'x-orrery-enclave-image', 'x-orrery-enclave-key', PAYMENT_HEADER, 'x-orrery-task-private', 'x-orrery-task-images', 'x-orrery-receipt']);
    for (const name of names.filter((h) => h !== MAX_CHECK_AGE_HEADER && h !== PAYMENT_HEADER)) assert.ok(server.includes(`req.headers['${name}']`), name);
    assert.ok(server.includes('req.headers[MAX_CHECK_AGE_HEADER]'));
    assert.ok(server.includes('req.headers[PAYMENT_HEADER]'));
    assert.ok(server.includes("req.headers['x-orrery-task']"));
  });

  it('gives the range the router takes for the check age', () => {
    const age = PRIVATE_HEADERS.find((h) => h.header.startsWith(MAX_CHECK_AGE_HEADER))!;
    assert.ok(age.does.includes(`(1 to ${MAX_CHECK_AGE_LIMIT.toLocaleString('en-US')})`));
  });

  it('shows them on the docs page under models and routes', () => {
    const page = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    const routes = page.indexOf('id="routes"');
    const pay = page.indexOf('id="pay"');
    const at = page.indexOf('PRIVATE_HEADERS.map');
    assert.ok(routes > 0 && at > routes && at < pay);
  });
});

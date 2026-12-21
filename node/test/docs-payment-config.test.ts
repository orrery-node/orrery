import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { PAYMENT_ROWS } from '../../web/src/lib/docs-payment-config.ts';
import { draftConfig } from '../src/provider/init.ts';
import { paymentInsideOnlyCheck, paymentInsideOnlyStatusSentence } from '../src/provider/payment-inside-only.ts';

// The docs list the provider.json settings that keep which channel pays a node inside the seal. Each row is held to what
// the node, provider init, provider check and the router do.
describe('the docs on keeping payment inside the seal on a node', () => {
  const nodeTs = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
  const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
  const row = (key: string) => PAYMENT_ROWS.find((r) => r.key === key)!.does;
  const found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['llama3.1:8b'] };

  it('names the two settings the node reads', () => {
    assert.deepEqual(PAYMENT_ROWS.map((r) => r.key), ['paymentInside', 'paymentInsideOnly']);
    assert.match(nodeTs, /\n {2}paymentInside\?: boolean;\n/);
    assert.match(nodeTs, /\n {2}paymentInsideOnly\?: boolean;\n/);
  });

  it('says paymentInside is listed in the price list, written by init, and needs a new registration', () => {
    assert.match(nodeTs, /inside: cfg\.paymentInside \? true : undefined,/);
    assert.match(nodeTs, /It changes the list: run\n {3}\* provider register again after setting it\./);
    assert.equal(draftConfig(found).paymentInside, true);
    assert.match(row('paymentInside'), /^true, as orrery provider init writes it: your price list on chain says/);
    assert.match(row('paymentInside'), /register again after setting it$/);
  });

  it('says paymentInsideOnly refuses payment in headers with its code, before anything is owed, and what a router does', () => {
    assert.match(nodeTs, /return fail\(res, 403, 'payment_inside_only', PAYMENT_INSIDE_ONLY_REFUSAL\);/);
    assert.match(row('paymentInsideOnly'), /refused with payment_inside_only before it is served or owed, and the router that sent it asks another node; current routers do not count that against your node/);
    assert.match(server, /if \(r\.status === 403 && code === 'payment_inside_only' && !inside\) \{/);
    const caught = server.indexOf('if (err instanceof PaidInHeadersRefused) {');
    assert.ok(caught > 0 && caught < server.indexOf('this.stats.fail(cand.entry.address);'));
  });

  it('names the init flag, the status count and the check warning as the code has them', () => {
    assert.equal(draftConfig(found, { paymentInsideOnly: true }).paymentInsideOnly, true);
    assert.match(row('paymentInsideOnly'), /orrery provider init --payment-inside-only writes it beside paymentInside/);
    assert.match(paymentInsideOnlyStatusSentence({ inside: 2, headers: 1 }) ?? '', /^2 answers paid inside the seal since start; refused 1/);
    assert.match(row('paymentInsideOnly'), /orrery provider status counts the answers paid inside and the requests refused/);
    assert.equal(paymentInsideOnlyCheck({ paymentInsideOnly: true })?.ok, null);
    assert.match(row('paymentInsideOnly'), /Without paymentInside, orrery provider check warns$/);
  });

  it('is in the provider.json table on /docs, after the prompt cache row', () => {
    assert.match(page, /import \{ PAYMENT_ROWS \} from '@\/lib\/docs-payment-config';/);
    const salt = page.indexOf('<tr><td><code>upstream.cacheSalt</code></td>');
    const rows = page.indexOf('{PAYMENT_ROWS.map(({ key, does }) => (');
    assert.ok(salt > 0 && rows > salt && rows < page.indexOf('<tr><td><code>models[].id</code></td>'));
  });
});

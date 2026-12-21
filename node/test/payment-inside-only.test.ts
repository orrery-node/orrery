import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PAYMENT_INSIDE_ONLY_LINE,
  PAYMENT_INSIDE_ONLY_REFUSAL,
  paymentInsideOnlyCheck,
  paymentInsideOnlyLog,
  paymentInsideOnlyStatusSentence,
  paymentNamedInHeaders,
} from '../src/provider/payment-inside-only.ts';

test('paymentInsideOnly refuses only a request whose payment did not come inside the seal, and only when it is on', () => {
  assert.equal(paymentNamedInHeaders({ insideOnly: true, inside: false }), true);
  assert.equal(paymentNamedInHeaders({ insideOnly: true, inside: true }), false);
  assert.equal(paymentNamedInHeaders({ insideOnly: false, inside: false }), false);
  assert.equal(paymentNamedInHeaders({ inside: false }), false);
  assert.match(PAYMENT_INSIDE_ONLY_REFUSAL, /^this node takes payment only inside the seal, so nothing in front of it sees which channel pays: /);
  assert.ok(PAYMENT_INSIDE_ONLY_REFUSAL.includes('orrery router 0.1.16'));
  assert.ok(PAYMENT_INSIDE_ONLY_LINE.startsWith('payment inside only: '));
  assert.equal(paymentInsideOnlyLog(true), 'refused a request that named its channel in headers (payment inside only)');
  assert.equal(paymentInsideOnlyLog(false), 'refused a request that named its channel in headers and came in the clear (payment inside only)');
});

test('provider status and the console say what a node with paymentInsideOnly answered and refused since start', () => {
  assert.equal(paymentInsideOnlyStatusSentence(null), null);
  assert.equal(paymentInsideOnlyStatusSentence(undefined), null);
  assert.equal(paymentInsideOnlyStatusSentence({ inside: 0, headers: 0 }), '0 answers paid inside the seal since start, nothing refused');
  assert.equal(paymentInsideOnlyStatusSentence({ inside: 1, headers: 0 }), '1 answer paid inside the seal since start, nothing refused');
  assert.equal(paymentInsideOnlyStatusSentence({ inside: 1_204, headers: 1 }), '1,204 answers paid inside the seal since start; refused 1 that named its channel in headers before anything was owed: routers before 0.1.16 send it there, and the router that sent it went to another node');
  assert.equal(paymentInsideOnlyStatusSentence({ inside: 3, headers: 2 }), '3 answers paid inside the seal since start; refused 2 that named their channel in headers before anything was owed: routers before 0.1.16 send it there, and the router that sent them went to another node');
});

test('provider check says when paymentInsideOnly is on, and when the price list does not list paymentInside with it', () => {
  assert.equal(paymentInsideOnlyCheck({}), null);
  assert.equal(paymentInsideOnlyCheck({ paymentInside: true }), null);
  const on = paymentInsideOnlyCheck({ paymentInsideOnly: true, paymentInside: true })!;
  assert.equal(on.ok, true);
  assert.equal(on.what, 'payment inside only');
  const half = paymentInsideOnlyCheck({ paymentInsideOnly: true })!;
  assert.equal(half.ok, null);
  assert.ok(half.detail.includes('set "paymentInside": true and run orrery provider register again'));
});

test('the node refuses before anything is owed, counts both, and status, check, cli and the console say it', () => {
  const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
  const refuse = node.indexOf("return fail(res, 403, 'payment_inside_only', PAYMENT_INSIDE_ONLY_REFUSAL);");
  assert.ok(refuse > 0);
  assert.ok(refuse < node.indexOf("if (!address) return fail(res, 402, 'channel_required'"));
  assert.ok(node.indexOf('delete body.orrery;') < refuse);
  assert.ok(node.includes('paymentNamedInHeaders({ insideOnly: this.cfg.paymentInsideOnly, inside: !!inside })'));
  assert.ok(node.includes('if (this.cfg.paymentInsideOnly && inside) this.paymentInsideOnlyCount.inside += 1;'));
  assert.ok(node.includes('...(this.cfg.paymentInsideOnly ? { paymentInsideOnly: { ...this.paymentInsideOnlyCount } } : {}),'));
  assert.ok(node.includes('if (this.cfg.paymentInsideOnly) this.log(PAYMENT_INSIDE_ONLY_LINE);'));
  const check = readFileSync(new URL('../src/provider/check.ts', import.meta.url), 'utf8');
  assert.ok(check.includes('const payInOnly = paymentInsideOnlyCheck(cfg);'));
  const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
  assert.ok(cli.includes('`  payment inside only   ${paymentInsideOnlyStatusSentence(s.paymentInsideOnly)}`'));
  const consoleSrc = readFileSync(new URL('../src/provider/console.ts', import.meta.url), 'utf8');
  assert.ok(consoleSrc.includes('<p class="lede" id="payinonly" hidden></p>'));
  assert.ok(consoleSrc.includes('const paymentInsideOnlyStatusSentence=${paymentInsideOnlyStatusSentence.toString()};'));
  assert.ok(consoleSrc.includes("pioe.textContent=pio?'Payment inside only: '+pio+'.':'';"));
});

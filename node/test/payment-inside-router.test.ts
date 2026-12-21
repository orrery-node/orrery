import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { paymentInsideRefusal, paymentInsideStartLine, readsInside } from '../src/router/payment-ask.ts';

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('a router started with --payment-inside says so in its refusal, and the header\u2019s refusal reads as before', () => {
  assert.equal(paymentInsideRefusal('deepseek-v3', ['Ironbridge Compute'], 'router'),
    'this router sends only to a node that reads payment inside the seal (--payment-inside), and none serving deepseek-v3 does: Ironbridge Compute reads the channel and the voucher from headers, where whatever is in front of it sees which channel pays. Nothing was sent');
  assert.equal(paymentInsideRefusal('deepseek-v3', ['Ironbridge Compute']),
    'x-orrery-payment: inside asks for a node that reads payment inside the seal, and none serving deepseek-v3 does: Ironbridge Compute reads the channel and the voucher from headers, where whatever is in front of it sees which channel pays. Nothing was sent');
  assert.match(paymentInsideRefusal('m', ['A', 'B', 'C', 'D', 'E', 'F', 'G'], 'router'), /: A, B, C, D, E and 2 more read the channel and the voucher from headers, where whatever is in front of them sees/);
});

test('it says on start how many nodes on the map read payment inside the seal, and names the ones that get nothing from it', () => {
  const head = 'payment inside only: every request goes to a node that reads the channel and the voucher inside the seal, or is refused, so nothing in front of a node sees which channel pays';
  assert.equal(paymentInsideStartLine([{ name: 'Kestrel', inside: true }, { name: 'Halo', inside: true }]), `${head}. 2 of 2 nodes on the map read payment there`);
  assert.equal(paymentInsideStartLine([{ name: 'Kestrel', inside: true }, { name: 'Ironbridge Compute', inside: false }, { name: 'Halo', inside: true }]),
    `${head}. 2 of 3 nodes on the map read payment there; Ironbridge Compute reads it from headers and gets nothing from this router`);
  assert.equal(paymentInsideStartLine([{ name: 'A', inside: false }, { name: 'B', inside: false }]), `${head}. 0 of 2 nodes on the map read payment there; A, B read it from headers and get nothing from this router`);
  assert.equal(paymentInsideStartLine([{ name: 'Solo', inside: true }]), `${head}. 1 of 1 node on the map read payment there`);
  assert.equal(paymentInsideStartLine([]), `${head}. No node is on the map yet`);
});

test('the switch is wired from the command line and the environment into every request, and no header turns it off', () => {
  const cli = src('cli.ts');
  assert.ok(cli.includes("paymentInsideOnly: has('payment-inside') || process.env.ORRERY_PAYMENT_INSIDE === '1',"));
  assert.ok(cli.includes("console.log(paymentInsideStartLine(registry.usable().map((e) => ({ name: e.manifest?.name ?? e.address.slice(0, 8), inside: readsInside(e) }))));"));
  assert.match(cli, /--payment-inside {10}send every request only to a node that reads the channel and the voucher inside the seal, or refuse it; no header can turn it off \(env ORRERY_PAYMENT_INSIDE=1\)/);
  const server = src('router/server.ts');
  assert.ok(server.includes('paymentInsideOnly?: boolean;'));
  assert.ok(server.includes('    if (this.o.paymentInsideOnly) paymentInside = true;\n'));
  assert.ok(server.includes("this.o.paymentInsideOnly && req.headers[PAYMENT_HEADER] === undefined ? 'router' : 'header'"));
  assert.equal(readsInside({ wire: Buffer.alloc(32), wireInside: true }), true);
});

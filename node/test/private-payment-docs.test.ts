import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { PAYMENT_HEADER, parsePaymentAsk, paymentInsideRefusal } from '../src/router/payment-ask.ts';
import { PRIVATE_HEADERS } from '../../web/src/lib/docs-private-headers.ts';
import { RECEIPT } from '../../web/src/lib/private-receipt.ts';

const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');

test('/docs lists x-orrery-payment: inside beside the enclave key, in the form the router takes, and says what happens when no node reads payment inside', () => {
  const at = PRIVATE_HEADERS.findIndex((h) => h.header.startsWith(`${PAYMENT_HEADER}:`));
  assert.ok(at > 0, 'listed');
  assert.equal(PRIVATE_HEADERS[at - 1].header.split(':')[0], 'x-orrery-enclave-key');
  const [name, value] = PRIVATE_HEADERS[at].header.split(': ');
  assert.equal(name, PAYMENT_HEADER);
  assert.equal(parsePaymentAsk(value), true);
  assert.ok(server.includes('paymentInside = parsePaymentAsk(req.headers[PAYMENT_HEADER])'));
  const does = PRIVATE_HEADERS[at].does;
  assert.ok(does.startsWith('only to a node that reads the channel and the voucher inside the seal'));
  assert.ok(does.includes('nothing is sent'));
  assert.ok(paymentInsideRefusal('deepseek-v3', ['Ironbridge Compute']).endsWith('Nothing was sent'));
  assert.ok(paymentInsideRefusal('deepseek-v3', ['Ironbridge Compute']).includes('Ironbridge Compute'), 'the refusal names the nodes, as the page says');
});

test('/private lists x-orrery-payment with what a sealed answer tells you, by the two values the router sets', () => {
  const at = RECEIPT.findIndex((r) => r.where === PAYMENT_HEADER);
  assert.ok(at > 0, 'listed');
  assert.equal(RECEIPT[at - 1].where, 'x-orrery-enclave-checked');
  assert.equal(RECEIPT[at + 1].where, 'x-orrery-receipt: 1');
  const says = RECEIPT[at].says;
  assert.ok(says.startsWith('inside when '));
  assert.ok(says.includes(', headers when '));
  assert.ok(says.endsWith('Send x-orrery-payment: inside with a request to allow only the first.'));
  assert.equal(server.split("'x-orrery-payment': inside ? 'inside' : 'headers'").length - 1, 2, 'streamed and whole answers alike');
});

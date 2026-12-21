import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { PAYMENT_HEADER, parsePaymentAsk, paymentInsideRefusal, readsInside } from '../src/router/payment-ask.ts';

// x-orrery-payment: inside on a request keeps it to nodes that read the channel and the voucher inside the seal.
describe('a request that asks for its payment inside the seal', () => {
  it('is asked only with inside, in any case and spacing, and not at all without the header', () => {
    assert.equal(parsePaymentAsk(undefined), false);
    assert.equal(parsePaymentAsk('inside'), true);
    assert.equal(parsePaymentAsk(' Inside '), true);
  });

  it('refuses any other word before anything is sent, naming the one it takes', () => {
    for (const v of ['headers', 'yes', '1', '', 'inside,headers']) {
      assert.throws(() => parsePaymentAsk(v), (e: Error) => e.message.startsWith(`${PAYMENT_HEADER} takes inside: the request goes only to a node that reads the channel and the voucher inside the seal`) && e.message.endsWith('and nothing was sent'));
    }
  });

  it('counts a node as reading payment inside only while it shows a signed wire key that says so', () => {
    assert.equal(readsInside({ wire: new Uint8Array(32), wireInside: true }), true);
    assert.equal(readsInside({ wire: new Uint8Array(32), wireInside: false }), false);
    assert.equal(readsInside({ wire: new Uint8Array(32) }), false);
    assert.equal(readsInside({ wireInside: true }), false);
  });

  it('says, when none serving the model does, which nodes read it from headers and that nothing was sent', () => {
    assert.equal(paymentInsideRefusal('deepseek-v3', ['Ironbridge Compute']),
      'x-orrery-payment: inside asks for a node that reads payment inside the seal, and none serving deepseek-v3 does: Ironbridge Compute reads the channel and the voucher from headers, where whatever is in front of it sees which channel pays. Nothing was sent');
    assert.match(paymentInsideRefusal('m', ['A', 'B']), /: A, B read the channel and the voucher from headers, where whatever is in front of them sees/);
    assert.match(paymentInsideRefusal('m', ['A', 'B', 'C', 'D', 'E', 'F', 'G']), /: A, B, C, D, E and 2 more read the channel/);
  });

  it('is kept by the router before it picks a node, with the header sent back on the refusal', () => {
    const src = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(src, /paymentInside = parsePaymentAsk\(req\.headers\[PAYMENT_HEADER\]\);/);
    assert.match(src, /const reading = offers\.filter\(\(o\) => readsInside\(o\.entry\)\);/);
    assert.match(src, /503, 'no_provider', \{ \[PAYMENT_HEADER\]: 'inside' \}\);\n      offers = reading;/);
    assert.ok(src.indexOf('offers = reading;') < src.indexOf("const answering = offers.filter((o) => o.entry.upstream !== 'down');"));
  });
});

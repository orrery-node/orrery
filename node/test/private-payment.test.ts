import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { PAY_ENDS, PAY_NODE_SAYS, PAY_NOTE, PAY_ROUTER_SAYS, PAY_SAYS_NOTE } from '../../web/src/lib/private-payment.ts';
import { PAYMENT_HEADER, parsePaymentAsk, paymentInsideStartLine } from '../src/router/payment-ask.ts';
import { paymentInsideOnlyStatusSentence } from '../src/provider/payment-inside-only.ts';

// The private inference page on keeping payment inside the seal: one row for each end, each held to the code that does
// it, and the lines quoted from the rehearsal held to the code that says them.
describe('the private inference page on keeping payment inside the seal', () => {
  const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
  const nodeTs = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
  const row = (where: string) => PAY_ENDS.find((r) => r.where === where)!;

  it('has one row for a request, one for a router and one for a node, in that order', () => {
    assert.deepEqual(PAY_ENDS.map((r) => r.where), ['one request', 'your router', 'a node']);
    assert.ok(PAY_NOTE.includes('only the node opens them'));
  });

  it('names the header the router reads, with the value it takes', () => {
    const [name, value] = row('one request').set.split(': ');
    assert.equal(name, PAYMENT_HEADER);
    assert.equal(parsePaymentAsk(value), true);
    assert.ok(row('one request').does.includes('nothing sent'));
  });

  it('names the switch and the variable orrery router reads, and says no header turns it off', () => {
    assert.equal(row('your router').set, 'orrery router --payment-inside');
    assert.ok(cli.includes("has('payment-inside') || process.env.ORRERY_PAYMENT_INSIDE === '1'"));
    assert.ok(cli.split('\n').some((l) => l.trimStart().startsWith('--payment-inside ') && l.includes('no header can turn it off')));
    assert.ok(row('your router').does.includes('ORRERY_PAYMENT_INSIDE=1'));
    assert.ok(row('your router').does.includes('no header turns it off'));
  });

  it('names the provider.json settings the node reads', () => {
    assert.equal(row('a node').set, '"paymentInsideOnly": true');
    assert.ok(nodeTs.includes('  paymentInsideOnly?: boolean;\n'));
    assert.ok(nodeTs.includes('  paymentInside?: boolean;\n'));
    assert.ok(row('a node').does.includes('"paymentInside": true'));
    assert.ok(row('a node').does.includes('before anything is owed'));
  });

  it('quotes the router\u2019s start line and the node\u2019s status line as the code makes them', () => {
    // The nodes of the rehearsal still running by then: Kestrel is stopped early in it, for good.
    const nodes = ['Vault Nine', 'Halo Compute'].map((name) => ({ name, inside: true }));
    assert.equal(PAY_ROUTER_SAYS, paymentInsideStartLine([...nodes, { name: 'Ironbridge Compute', inside: false }]));
    assert.equal(PAY_NODE_SAYS, `  payment inside only   ${paymentInsideOnlyStatusSentence({ inside: 1, headers: 1 })}`);
    assert.ok(cli.includes('`  payment inside only   ${paymentInsideOnlyStatusSentence(s.paymentInsideOnly)}`'));
    assert.ok(PAY_SAYS_NOTE.includes('--payment-inside'));
  });

  it('shows the table and both lines on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /Keep payment inside the seal/);
    assert.match(page, /PAY_ENDS\.map/);
    assert.ok(page.includes('{`${PAY_ROUTER_SAYS}\\n\\n${PAY_NODE_SAYS}`}'));
    assert.ok(page.indexOf('Keep payment inside the seal') > page.indexOf('Serve sealed prompts'));
  });
});

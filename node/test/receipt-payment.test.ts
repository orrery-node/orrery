import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { paidInHeadersLines, renderReceipts, type Done } from '../src/agent.ts';
import { readReceipt, receiptFrame, type StreamReceipt } from '../src/router/streamreceipt.ts';

const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');

// A stream's headers leave before the router knows which node will finish it. Its receipt says how the request reached
// the node that did: the payment inside the sealed body or in headers, and the prompt sealed to the node's own key.
const vault = { node: 'Vault Nine', provider: 'VauLt9xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'gpt-oss-120b', ttftMs: 9 };
const iron = { node: 'Ironbridge Compute', provider: 'IronBxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', model: 'gpt-oss-120b', ttftMs: 11 };
const done = (n: number | null, receipt: StreamReceipt): Done => ({ step: n === null ? null : { n, size: n === 2 ? 'big' : 'small', what: 'x' }, model: 'gpt-oss-120b', text: 'ok', finish: 'stop', receipt });
const report = (rs: StreamReceipt[]) => ({ task: 'p', job: 'job', models: { small: 'gpt-oss-120b', big: 'gpt-oss-120b' }, plan: done(null, rs[0]), steps: rs.slice(1).map((r, i) => done(i + 1, r)), stopped: null });
const without = (r: StreamReceipt): StreamReceipt => { const { payment: _p, wire: _w, ...rest } = r; return rest; };

describe('a streamed receipt says how the request reached the node that finished it', () => {
  it('carries the payment and the node key seal, and reads back whole', () => {
    const r: StreamReceipt = { ...iron, cost: '0.000012', wire: true, payment: 'inside', resumed: [{ from: 'Kestrel', chars: 34 }] };
    assert.deepEqual(readReceipt(receiptFrame(r).trimEnd()), r);
    const h: StreamReceipt = { ...iron, cost: '0.000012', payment: 'headers' };
    assert.deepEqual(readReceipt(receiptFrame(h).trimEnd()), h);
  });

  it('is filled in by the router for the node that finished the stream, from the same values as its headers', () => {
    const inside = server.indexOf('const inside = paysInside(cand.entry, cand.sealed);');
    const wired = server.indexOf('wired = true;', inside);
    const frame = server.indexOf('res.write(receiptFrame({', wired);
    assert.ok(inside > 0 && wired > inside && frame > wired, 'the receipt is written in the same call that chose how to pay and seal');
    const block = server.slice(frame, server.indexOf('}));', frame));
    assert.match(block, /\.\.\.\(wired \? \{ wire: true as const \} : \{\}\), payment: inside \? 'inside' : 'headers',/);
    assert.match(server, /\.\.\.\(wired \? \{ 'x-orrery-wire': '1' \} : \{\}\), 'x-orrery-payment': inside \? 'inside' : 'headers'/);
  });

  it('orrery agent names each step whose node read the payment from headers, and the flag that keeps requests off such nodes', () => {
    const out = renderReceipts(report([{ ...vault, cost: '0.000007', payment: 'inside' }, { ...iron, cost: '0.000004', wire: true, payment: 'headers' }, { ...vault, cost: '0.000009', payment: 'inside' }]));
    const lines = out.split('\n');
    assert.ok(lines.includes('  1 small: Ironbridge Compute read the payment from headers, where anything in front of it can see which channel paid'));
    assert.ok(lines.includes('  orrery router --payment-inside sends every request only to nodes that read the payment inside the seal'));
    assert.equal(lines.filter((l) => l.includes('read the payment from headers')).length, 1);
    assert.ok(lines.indexOf('  orrery router --payment-inside sends every request only to nodes that read the payment inside the seal') < lines.findIndex((l) => / paid answers? from /.test(l)));
  });

  it('says nothing more when every answer was paid inside the seal, or when the receipts do not say', () => {
    const inside: StreamReceipt[] = [{ ...vault, cost: '0.000007', payment: 'inside' }, { ...vault, cost: '0.000008', wire: true, payment: 'inside' }];
    assert.equal(renderReceipts(report(inside)), renderReceipts(report(inside.map(without))));
    assert.deepEqual(paidInHeadersLines([['plan', inside[0]], ['1 small', null], ['2 big', undefined]]), []);
    assert.deepEqual(paidInHeadersLines([['plan', { ...vault, cost: '0.000007', payment: 'headers' }]]), [
      '  plan: Vault Nine read the payment from headers, where anything in front of it can see which channel paid',
      '  orrery router --payment-inside sends every request only to nodes that read the payment inside the seal',
    ]);
    assert.equal(paidInHeadersLines([['plan', { provider: 'P', model: 'm', cost: '0', ttftMs: 1, node: null, payment: 'headers' }]])[0], '  plan: its node read the payment from headers, where anything in front of it can see which channel paid');
  });

  it('is in the MCP agent tool\u2019s text too, which prints the same receipts', () => {
    const mcp = readFileSync(new URL('../src/mcp.ts', import.meta.url), 'utf8');
    assert.match(mcp, /renderReceipts\(/);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { draftConfig } from '../src/provider/init.ts';
import { paymentInsideOnlyCheck, paymentInsideOnlyInitNote } from '../src/provider/payment-inside-only.ts';

const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
const found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['llama3.1:8b', 'qwen2.5:7b'] };

// orrery provider init --payment-inside-only: a new node set up to take payment only inside the seal from the start.
describe('orrery provider init --payment-inside-only', () => {
  it('writes "paymentInsideOnly": true beside "paymentInside": true, and nothing of it without the flag', () => {
    const on = draftConfig(found, { paymentInsideOnly: true });
    assert.equal(on.paymentInside, true);
    assert.equal(on.paymentInsideOnly, true);
    const keys = Object.keys(on);
    assert.equal(keys.indexOf('paymentInsideOnly'), keys.indexOf('paymentInside') + 1);
    const off = draftConfig(found);
    assert.equal(off.paymentInside, true);
    assert.equal('paymentInsideOnly' in off, false);
    assert.equal('paymentInsideOnly' in draftConfig(found, { paymentInsideOnly: false }), false);
  });

  it('writes a config orrery provider check passes: the price list lists payment inside too, so routers keep to it from their first request', () => {
    const c = paymentInsideOnlyCheck(draftConfig(found, { paymentInsideOnly: true }));
    assert.equal(c?.ok, true);
    assert.equal(paymentInsideOnlyCheck(draftConfig(found)), null);
  });

  it('says what the setting does and how to take it out', () => {
    assert.equal(paymentInsideOnlyInitNote('provider.json'), 'payment inside only: this node serves a request only when its channel and voucher come inside the seal, and refuses one that names its channel in headers before anything is owed, so nothing in front of it learns which channel pays; routers before 0.1.16 go to another node (drop "paymentInsideOnly" in provider.json to serve them too)');
  });

  it('is a flag of provider init: in its usage, passed to the draft, and said once written', () => {
    assert.match(cli, /\$\{CLI\} provider init \[[^\n]*\[--payment-inside-only\]   find a local model server/);
    assert.match(cli, /holdersOnly: initHoldersOnly, paymentInsideOnly: has\('payment-inside-only'\) \}\);/);
    assert.match(cli, /if \(cfg\.paymentInsideOnly\) console\.log\(paymentInsideOnlyInitNote\(out\)\);/);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { enclaveReadLine, enclaveReadSentence } from '../src/provider/reach.ts';
import { sealedPathStatusSentence } from '../src/provider/sealed-path.ts';

// A node in an enclave shows on its console what orrery provider status says about it: where the prompts sealed to it
// go, and how often routers read its hardware report. Both sentences run inside the page, on their own.
describe('what a node console says about its enclave', () => {
  const now = Date.parse('2026-12-18T14:30:00.000Z');
  const inline = <T>(name: string, fn: T): T => new Function(`const ${name}=${String(fn)}; return ${name};`)() as T;

  it('counts the routers\' reads with the numbers provider status gives', () => {
    const r = { lastHour: 41, lastAt: now - 23_000, upMs: 3_600_000 };
    assert.equal(enclaveReadSentence(r, now), "Routers read this node's hardware report 41 times in the last hour, the last 23 s ago. They read it every time they read their map, and seal :private requests here only while it passes.");
    assert.ok(enclaveReadLine(r, now).endsWith('41 times in the last hour by routers reading the hardware report, the last 23 s ago'));
    assert.equal(enclaveReadSentence({ lastHour: 1, lastAt: now - 180_000, upMs: 3_600_000 }, now), "Routers read this node's hardware report 1 time in the last hour, the last 3 min ago. They read it every time they read their map, and seal :private requests here only while it passes.");
    assert.equal(enclaveReadSentence({ lastHour: 0, lastAt: null, upMs: 45_000 }, now), "No router has read this node's hardware report yet, 45 s since this node started.");
    assert.match(enclaveReadSentence({ lastHour: 0, lastAt: null, upMs: 3_600_000 }, now), /^No router read this node's hardware report in the last hour\. .* none seals :private requests to it\.$/);
    assert.equal(enclaveReadSentence(undefined, now), '');
  });

  it('runs both sentences on their own, as the console page inlines them', () => {
    const reads = inline('enclaveReadSentence', enclaveReadSentence);
    const path = inline('sealedPathStatusSentence', sealedPathStatusSentence);
    const r = { lastHour: 41, lastAt: now - 23_000, upMs: 3_600_000 };
    assert.equal(reads(r, now), enclaveReadSentence(r, now));
    assert.equal(path({ ok: true, host: '127.0.0.1' }), 'stay on this machine: the model server at 127.0.0.1 answers them inside what routers checked');
    assert.equal(path(null), null);
  });

  it('puts them on the page under the enclave claim', () => {
    const page = readFileSync(new URL('../src/provider/console.ts', import.meta.url), 'utf8');
    assert.ok(page.includes('<p class="lede" id="claim" hidden></p><p class="lede" id="heldkey" hidden></p><p class="lede" id="sealedpath" hidden></p><p class="lede" id="enclavereads" hidden></p>'));
    assert.ok(page.includes('const enclaveReadSentence=${enclaveReadSentence.toString()};'));
    assert.ok(page.includes("spe.textContent=sp?'Sealed prompts '+sp+'.':''"));
  });
});

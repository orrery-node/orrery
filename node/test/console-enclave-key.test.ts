import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { enclaveKeySentence, staleClaimCause } from '../src/provider/enclave-key.ts';

// The node console says what orrery provider status says of requests sealed to an enclave key the node does not hold,
// after its lines on the enclave, with the same code inlined into the page.
const NOW = Date.UTC(2026, 11, 19, 20, 30);
const claim = { until: NOW + 6 * 86_400_000, renew: true, stale: 'key' as const };
const misses = { count: 3, last: new Date(NOW - 40_000).toISOString() };

describe('the node console on requests sealed to an enclave key the node does not hold', () => {
  it('runs on its own, as the page inlines it, and says what provider status says', () => {
    const inlined = new Function(`const staleClaimCause=${staleClaimCause.toString()}; const enclaveKeySentence=${enclaveKeySentence.toString()}; return enclaveKeySentence;`)() as typeof enclaveKeySentence;
    assert.equal(inlined(misses, NOW, claim as never), enclaveKeySentence(misses, NOW, claim as never));
    assert.match(inlined(misses, NOW, claim as never)!, /^3 requests since start came sealed to an enclave key this node does not hold, the last 40 s ago: refused before anything was owed; this node's claim on chain still names the key it was sealed to/);
    assert.match(inlined(misses, NOW)!, /once they read it again$/);
    assert.equal(inlined({ count: 0, last: null }, NOW), null);
    assert.equal(inlined(undefined, NOW), null);
  });

  it('is on the page after the enclave lines, from the status the page reads', () => {
    const src = readFileSync(new URL('../src/provider/console.ts', import.meta.url), 'utf8');
    assert.ok(src.includes('<p class="lede" id="enclavereads" hidden></p><p class="lede" id="keymiss" hidden></p>'));
    assert.ok(src.includes('const staleClaimCause=${staleClaimCause.toString()};\nconst enclaveKeySentence=${enclaveKeySentence.toString()};'));
    assert.ok(src.includes("const km=enclaveKeySentence(s.enclaveKeyMisses,Date.now(),s.claim),kme=document.getElementById('keymiss');kme.textContent=km?'Enclave key: '+km+'.':'';kme.hidden=!km;"));
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /\.\.\.\(this\.enclave \? \{ enclaveKeyMisses: \{ \.\.\.this\.enclaveKeyMisses \} \} : \{\}\),/);
  });
});

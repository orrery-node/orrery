import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enclaveNote } from '../../web/src/lib/private-claims.ts';

const NOW = Date.parse('2026-12-16T15:00:00Z') / 1000;
const UNTIL = Date.parse('2027-01-15T00:00:00Z') / 1000;
const IMAGE = 'e2041c77' + '00'.repeat(42) + 'be99';

describe("a node's own page says what private inference it can take", () => {
  it('names the enclave, the image it booted, until when the claim holds and the models a :private request can come for', () => {
    assert.equal(
      enclaveNote({ teeKind: 2, image: IMAGE, expiresAt: UNTIL, models: ['qwen3-32b', 'gpt-oss-120b', 'qwen3-32b'] }, NOW),
      "This node claims an AMD SEV-SNP enclave that booted image e2041c77…be99, on chain until 2027-01-15. A :private request for gpt-oss-120b, qwen3-32b can come here sealed to the enclave's key, once a router has checked the node's hardware report on its own computer.",
    );
    assert.match(enclaveNote({ teeKind: 1, image: IMAGE, expiresAt: UNTIL, models: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] }, NOW), /an Intel TDX enclave .* for a, b, c, d, e, f and 2 more can come here/);
    assert.match(enclaveNote({ teeKind: 9, image: IMAGE, expiresAt: UNTIL, models: [] }, NOW), /^This node claims an enclave that booted image e2041c77…be99, on chain until 2027-01-15\. A :private request can come here/);
  });

  it('says a claim that has expired gets no :private request, the day it ended and the image it named', () => {
    assert.equal(
      enclaveNote({ teeKind: 2, image: IMAGE, expiresAt: Date.parse('2026-12-01T00:00:00Z') / 1000, models: ['qwen3-32b'] }, NOW),
      'This node claimed an AMD SEV-SNP enclave (image e2041c77…be99), but the claim on chain expired on 2026-12-01, so routers send it no :private request until it posts a new one.',
    );
    assert.match(enclaveNote({ teeKind: 2, image: IMAGE, expiresAt: NOW, models: [] }, NOW), /expired on 2026-12-16/);
  });

  it('says a node that claims no enclave never gets a :private request', () => {
    assert.equal(enclaveNote({ teeKind: 0, image: '00'.repeat(48), expiresAt: 0, models: ['deepseek-v3'] }, NOW), 'This node claims no enclave, so a :private request never comes here.');
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ENCLAVE_KEY_LOG, enclaveKeyLog, enclaveKeySentence, staleClaimCause } from '../src/provider/enclave-key.ts';
import type { ClaimState } from '../src/provider/claim-renew.ts';

const NOW = Date.parse('2026-12-19T10:30:00Z');
const claim = (o: Partial<ClaimState>): ClaimState => ({ until: NOW + 6 * 86_400_000, stale: null, renew: false, readAt: NOW - 600_000, ...o });

// A node in an enclave that refuses a request sealed to a key it does not hold says whose side it is on, from its own
// last read of its listing: a claim on chain still naming the old key keeps routers sealing to it until a new one is posted.
describe('a node says why requests come sealed to a key it does not hold', () => {
  it('blames its own claim when the last read found it naming another key, and says who posts the next one', () => {
    assert.equal(
      enclaveKeyLog(claim({ stale: 'key' })),
      "refused a request sealed to an enclave key this node does not hold: this node's claim on chain still names the key it was sealed to, so routers keep sealing to that one until a claim for this node's key is posted; post it with orrery provider attest",
    );
    assert.match(enclaveKeyLog(claim({ stale: 'key', renew: true })), /; this node posts it at its next read of its listing, within the hour$/);
  });

  it('says the router read an older report otherwise, as before', () => {
    for (const c of [null, undefined, claim({}), claim({ stale: 'report' }), claim({ stale: 'key', until: null })]) {
      assert.equal(enclaveKeyLog(c), ENCLAVE_KEY_LOG);
      assert.equal(staleClaimCause(c), null);
    }
  });

  it('puts the same cause in orrery provider status', () => {
    const m = { count: 3, last: new Date(NOW - 120_000).toISOString() };
    assert.equal(
      enclaveKeySentence(m, NOW, claim({ stale: 'key', renew: true })),
      "3 requests since start came sealed to an enclave key this node does not hold, the last 2 min ago: refused before anything was owed; this node's claim on chain still names the key it was sealed to, so routers keep sealing to that one until a claim for this node's key is posted; this node posts it at its next read of its listing, within the hour",
    );
    assert.match(enclaveKeySentence(m, NOW, claim({}))!, /; the routers that sent them seal to the key in this node's hardware report once they read it again$/);
    assert.match(enclaveKeySentence(m, NOW)!, /once they read it again$/);
  });

  it('reads nothing new to say it: the cause comes from the claim the node already read, and the status passes it on', () => {
    const src = readFileSync(new URL('../src/provider/enclave-key.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /await|fetch|Connection|getAccount/);
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /this\.log\(enclaveKeyLog\(this\.claimState\)\);\n\s+return fail\(res, 409, 'enclave_key', ENCLAVE_KEY_REFUSAL\);/);
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.match(cli, /enclaveKeySentence\(s\.enclaveKeyMisses, Date\.now\(\), s\.claim\)/);
  });
});

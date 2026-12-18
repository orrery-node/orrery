import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkedAgo, receiptSentence } from '../src/privacy.ts';

// Every answer sealed to an enclave carries when the router last checked that enclave (x-orrery-enclave-checked), and
// what orrery mcp tells an agent says how long before the answer that was.
describe('when the router last checked the enclave an answer was sealed to', () => {
  const at = Date.parse('2026-12-18T10:30:00.000Z');

  it('says it in seconds, then minutes, and nothing without a time', () => {
    assert.equal(checkedAgo('2026-12-18T10:29:37.000Z', at), '23 s');
    assert.equal(checkedAgo('2026-12-18T10:30:00.400Z', at), '0 s');
    assert.equal(checkedAgo('2026-12-18T10:25:00.000Z', at), '5 min');
    assert.equal(checkedAgo(null, at), null);
    assert.equal(checkedAgo('not a time', at), null);
  });

  it('puts it in the receipt sentence for a sealed answer, and leaves an older router\'s answer as it was', () => {
    const r: Parameters<typeof receiptSentence>[0] = { path: 'direct', seal: 'enclave', payment: 'inside', sent: 4096, withheld: [], paced: 0 };
    const said = receiptSentence(r, 'AMD SEV-SNP', checkedAgo('2026-12-18T10:29:37.000Z', at));
    assert.match(said, /^sealed to an enclave this computer verified \(AMD SEV-SNP\), last checked 23 s before this answer, payment inside the seal/);
    assert.match(receiptSentence(r, 'AMD SEV-SNP'), /^sealed to an enclave this computer verified \(AMD SEV-SNP\), payment inside the seal/);
  });
});

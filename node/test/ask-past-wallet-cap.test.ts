import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the ask tool says when a node let the answer in past its per-wallet cap for holding $OREY', () => {
  it('adds it to the words under the answer', async () => {
    const { holderAnswerText } = await import('../src/mcp.ts');
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-past-wallet-cap': '2' })), ' at your $OREY holder price (\u221235%), past the 2 requests a minute this node takes from other wallets');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '2000', 'x-orrery-ahead': '1', 'x-orrery-past-wallet-cap': '1200' })), ' at your $OREY holder price (\u221220%), ahead of 1 in line at a busy node, past the 1,200 requests a minute this node takes from other wallets');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-past-wallet-cap': '1' })), ' at your $OREY holder price (\u221235%), past the 1 request a minute this node takes from other wallets');
    assert.equal(holderAnswerText(h({ 'x-orrery-past-wallet-cap': '0' })), '');
    assert.equal(holderAnswerText(h({ 'x-orrery-past-wallet-cap': 'lots' })), '');
  });
});

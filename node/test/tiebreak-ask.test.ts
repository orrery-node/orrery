import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderAnswerText } from '../src/mcp.ts';

const headers = (o: Record<string, string>) => ({ get: (name: string) => o[name] ?? null });

describe('the ask tool on an answer from a node that won a tie for its operator holding $OREY', () => {
  it('says the node was asked first, and why', () => {
    assert.equal(holderAnswerText(headers({ 'x-orrery-operator-tiebreak': '1' })), ' from a node asked first because it tied at the top of the route and its operator holds $OREY');
    assert.equal(holderAnswerText(headers({ 'x-orrery-holder-off': '2000', 'x-orrery-operator-tiebreak': '1' })), ' at your $OREY holder price (−20%), from a node asked first because it tied at the top of the route and its operator holds $OREY');
  });
  it('says nothing of a tie the router did not report', () => {
    assert.equal(holderAnswerText(headers({ 'x-orrery-operator-tiebreak': '0' })), '');
    assert.equal(holderAnswerText(headers({})), '');
  });
});

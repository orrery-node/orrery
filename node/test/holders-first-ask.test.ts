import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderAnswerText } from '../src/mcp.ts';

const headers = (o: Record<string, string>) => ({ get: (name: string) => o[name] ?? null });

describe('the ask tool on an answer from a node open to $OREY holders first', () => {
  it('says the agent got in early, and until when', () => {
    assert.equal(holderAnswerText(headers({ 'x-orrery-holders-only': '1', 'x-orrery-holders-first-until': '2026-12-08T15:43:00.000Z' })), ' in early, while this node is open to $OREY holders first until 8 Dec 15:43 UTC');
    assert.equal(holderAnswerText(headers({ 'x-orrery-holder-off': '2000', 'x-orrery-holders-only': '1', 'x-orrery-holders-first-until': '2026-12-08T15:43:00.000Z' })), ' at your $OREY holder price (−20%), in early, while this node is open to $OREY holders first until 8 Dec 15:43 UTC');
  });
  it('still says a model kept for holders for good is kept for them', () => {
    assert.equal(holderAnswerText(headers({ 'x-orrery-holders-only': '1' })), ' from a model this node keeps for $OREY holders');
    assert.equal(holderAnswerText(headers({ 'x-orrery-holders-only': '1', 'x-orrery-holders-first-until': 'soon' })), ' from a model this node keeps for $OREY holders');
    assert.equal(holderAnswerText(headers({ 'x-orrery-holders-first-until': '2026-12-08T15:43:00.000Z' })), '');
  });
});

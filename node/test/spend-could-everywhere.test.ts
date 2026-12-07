import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { heldNote } from '../src/router/console.ts';
import { spendText } from '../src/mcp.ts';

const could = { answers: 1, line: 'One of these answers was paid in full at a node that charges $OREY holders up to 35% less: up to $0.000004 off at its holder price.' };
const held = { answers: 2, line: 'Holding $OREY took $0.000010 off 2 of these answers.' };
const total = { key: 'total', answers: 3, inputTokens: 30, outputTokens: 48, usd: '0.000036' };

describe('what the $OREY holder price would have taken off, wherever the spend is shown', () => {
  it('sits right under what holding took off in the console\'s 7-day note', () => {
    assert.equal(heldNote({ held, holderCould: could }), `${held.line} ${could.line}`);
    assert.equal(heldNote({ holderCould: could }), could.line);
    assert.equal(heldNote({ holderCould: { answers: 0, line: '' } }), '');
  });

  it('is in what the spend tool of orrery mcp tells an agent, under the held line', () => {
    const out = spendText({ since: '24h', by: 'model', rows: [{ ...total, key: 'gemma-3-27b' }], total, held, holderCould: could }).split('\n');
    assert.equal(out[out.indexOf(held.line) + 1], could.line);
    const alone = spendText({ since: '24h', by: 'model', rows: [{ ...total, key: 'gemma-3-27b' }], total, holderCould: could }).split('\n');
    assert.equal(alone[alone.length - 1], could.line);
  });
});

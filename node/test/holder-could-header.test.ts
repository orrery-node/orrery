import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderCouldText } from '../src/mcp.ts';

const headers = (h: Record<string, string>) => new Headers(h);

describe('the ask tool on an answer paid at list price at a node that lists a $OREY holder price', () => {
  it('says the node\'s top holder discount and what it would have taken off this answer', () => {
    assert.equal(
      holderCouldText(headers({ 'x-orrery-holder-could-off': '3500', 'x-orrery-holder-could-save': '0.000004' })),
      '; this node charges $OREY holders up to 35% less: up to $0.000004 off this answer',
    );
    assert.equal(
      holderCouldText(headers({ 'x-orrery-holder-could-off': '1250', 'x-orrery-holder-could-save': '0.0021' })),
      '; this node charges $OREY holders up to 12.5% less: up to $0.0021 off this answer',
    );
  });

  it('says nothing when the answer already had a holder price, or the node lists none, or the headers are not sane', () => {
    assert.equal(holderCouldText(headers({ 'x-orrery-holder-off': '2000', 'x-orrery-holder-could-off': '3500', 'x-orrery-holder-could-save': '0.000004' })), '');
    assert.equal(holderCouldText(headers({})), '');
    assert.equal(holderCouldText(headers({ 'x-orrery-holder-could-off': '3500' })), '');
    assert.equal(holderCouldText(headers({ 'x-orrery-holder-could-off': '0', 'x-orrery-holder-could-save': '0.000004' })), '');
    assert.equal(holderCouldText(headers({ 'x-orrery-holder-could-off': '10000', 'x-orrery-holder-could-save': '0.000004' })), '');
    assert.equal(holderCouldText(headers({ 'x-orrery-holder-could-off': '35.5', 'x-orrery-holder-could-save': '0.000004' })), '');
    assert.equal(holderCouldText(headers({ 'x-orrery-holder-could-off': '3500', 'x-orrery-holder-could-save': '0' })), '');
    assert.equal(holderCouldText(headers({ 'x-orrery-holder-could-off': '3500', 'x-orrery-holder-could-save': '1e-6' })), '');
  });
});

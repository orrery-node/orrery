import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { holderAnswerText } from '../src/mcp.ts';
import { tripKeptCap } from '../src/router/console.ts';
import { firstUntilOf, hoursUntilOf } from '../src/router/server.ts';

const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n] ?? null });
const hh = (n: number) => `${String(((n % 24) + 24) % 24).padStart(2, '0')}:00`;

describe('an answer a node gives in its holder hours', () => {
  it('is told apart from one from a node open to $OREY holders first, by when the hours end', () => {
    const now = Date.UTC(2026, 11, 10, 7, 30);
    const h = new Date(now).getUTCHours();
    const inHours = { listedManifest: { holderHours: { from: hh(h - 1), to: hh(h + 1) }, models: [{ id: 'phi-4-glass' }] } } as unknown as Parameters<typeof hoursUntilOf>[0];
    assert.equal(hoursUntilOf(inHours, 'phi-4-glass', now), '2026-12-10T08:00:00.000Z');
    assert.equal(firstUntilOf(inHours, 'phi-4-glass', now), null);
    const first = { listedManifest: { holdersFirstUntil: '2026-12-11T00:00:00.000Z', models: [{ id: 'qwen3-8b-dawn' }] } } as unknown as Parameters<typeof hoursUntilOf>[0];
    assert.equal(firstUntilOf(first, 'qwen3-8b-dawn', now), '2026-12-11T00:00:00.000Z');
    assert.equal(hoursUntilOf(first, 'qwen3-8b-dawn', now), null);
  });

  it('says it came in the node\'s holder hours, in the ask tool of orrery mcp and the router console', () => {
    const said = holderAnswerText(headers({ 'x-orrery-holder-off': '3500', 'x-orrery-holders-only': '1', 'x-orrery-holder-hours-until': '2026-12-10T08:00:00.000Z' }));
    assert.ok(said.includes(" in this node's holder hours, kept for $OREY holders until 10 Dec 08:00 UTC"), said);
    assert.ok(!said.includes('in early'), said);
    const early = holderAnswerText(headers({ 'x-orrery-holders-only': '1', 'x-orrery-holders-first-until': '2026-12-11T00:00:00.000Z' }));
    assert.ok(early.includes(' in early, while this node is open to $OREY holders first until 11 Dec 00:00 UTC'), early);
    assert.equal(tripKeptCap({ holdersOnly: true, hoursUntil: '2026-12-10T08:00:00.000Z' }), ' <span class=cap>in its holder hours, until 08:00 UTC</span>');
    assert.equal(tripKeptCap({ holdersOnly: true }), ' <span class=cap>a model kept for holders</span>');
  });
});

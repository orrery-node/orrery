import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderFirstLine, holderModelsSummary, holdersOnlyNote } from '../src/holder.ts';

describe('orrery models on models kept for $OREY holders', () => {
  it('says at how many of the nodes that serve a model it is kept for holders', () => {
    assert.equal(holdersOnlyNote(1, 1), '  \u00b7 for $OREY holders only (its node keeps it for them)');
    assert.equal(holdersOnlyNote(2, 2), '  \u00b7 for $OREY holders only (all 2 nodes keep it for them)');
    assert.equal(holdersOnlyNote(1, 3), '  \u00b7 kept for $OREY holders at 1 of 3 nodes');
    assert.equal(holdersOnlyNote(0, 3), '');
  });

  it('says until when, where a node that opens to holders first is what keeps it for them', () => {
    assert.equal(holdersOnlyNote(1, 1, '6 Dec 16:46 UTC'), '  \u00b7 for $OREY holders only until 6 Dec 16:46 UTC (its node keeps it for them)');
    assert.equal(holdersOnlyNote(2, 2, '6 Dec 16:46 UTC'), '  \u00b7 for $OREY holders only until 6 Dec 16:46 UTC (all 2 nodes keep it for them)');
    assert.equal(holdersOnlyNote(1, 3, '6 Dec 16:46 UTC'), '  \u00b7 kept for $OREY holders at 1 of 3 nodes, until 6 Dec 16:46 UTC');
    assert.equal(holdersOnlyNote(2, 3, '6 Dec 16:46 UTC'), '  \u00b7 kept for $OREY holders at 2 of 3 nodes, the first until 6 Dec 16:46 UTC');
    assert.equal(holdersOnlyNote(1, 1, null), '  \u00b7 for $OREY holders only (its node keeps it for them)');
  });
});

describe('orrery provider status on the models a node keeps for $OREY holders', () => {
  it('says what each answered for holders and turned away, and nothing for a node that keeps none', () => {
    assert.equal(holderFirstLine([{ model: 'gemma-3-27b-early', answered: 2, refused: 1 }]), 'kept for holders: gemma-3-27b-early answered 2 for $OREY holders, turned away 1 without the holder price (since the node started)');
    assert.equal(holderFirstLine([]), null);
    assert.equal(holderFirstLine(undefined), null);
  });
});

describe('the node console on the models it keeps for $OREY holders', () => {
  it('says what each answered for holders and turned away, as a sentence, and nothing for a node that keeps none', async () => {
    const { holderFirstSentence } = await import('../src/provider/console.ts');
    assert.equal(holderFirstSentence([{ model: 'gemma-3-27b-early', answered: 1, refused: 2 }]), 'Kept for $OREY holders: gemma-3-27b-early answered 1 for holders and turned away 2 without the holder price, since the node started.');
    assert.equal(holderFirstSentence([]), '');
    assert.equal(holderFirstSentence(undefined), '');
  });
});

describe('orrery spend on answers from models kept for $OREY holders', () => {
  it('counts them in the window and says so under the total', async () => {
    const { heldOnly, heldOnlyLine } = await import('../src/spend.ts');
    const now = 1_700_000_000_000;
    const trip = (at: number, holdersOnly?: boolean) => ({ at, model: 'm', provider: 'p', providerName: 'P', inputTokens: 1, outputTokens: 1, cost: '0.000001', ...(holdersOnly ? { holdersOnly } : {}) });
    const trips = [trip(now - 1_000, true), trip(now - 2_000), trip(now - 90_000_000, true)];
    assert.equal(heldOnly(trips as never, 86_400_000, now), 1);
    assert.equal(heldOnlyLine(1), 'One of these answers came from a model its node keeps for $OREY holders.');
    assert.equal(heldOnlyLine(3), '3 of these answers came from models their nodes keep for $OREY holders.');
    assert.equal(heldOnlyLine(0), '');
  });
});

describe('the router console under the 7-day spend', () => {
  it('says what holding took off and how many answers came from models kept for holders, or nothing', async () => {
    const { heldNote } = await import('../src/router/console.ts');
    assert.equal(heldNote({ held: { answers: 2, line: 'Holding $OREY took $0.000010 off 2 of these answers.' }, holdersOnly: { answers: 1, line: 'One of these answers came from a model its node keeps for $OREY holders.' } }), 'Holding $OREY took $0.000010 off 2 of these answers. One of these answers came from a model its node keeps for $OREY holders.');
    assert.equal(heldNote({ held: { answers: 0, line: '' } }), '');
    assert.equal(heldNote({}), '');
  });
});

describe('orrery doctor on the models nodes keep for $OREY holders', () => {
  it('names them, at how many nodes, and where this wallet gets in, or nothing', () => {
    assert.equal(holderModelsSummary([{ holdersOnly: { models: ['gemma-3-27b-early'], youGetIn: true } }, {}]), 'gemma-3-27b-early at 1 node; your wallet gets in at it');
    assert.equal(holderModelsSummary([{ holdersOnly: { models: ['a'], youGetIn: false } }, { holdersOnly: { models: ['b'], youGetIn: false } }]), 'a, b at 2 nodes; your wallet gets in at 0 of them');
    assert.equal(holderModelsSummary([]), '');
  });
});

describe('the router console beside where the wallet stands', () => {
  it('says how many models nodes keep for $OREY holders and where this wallet gets in, or nothing', async () => {
    const { holderModelsSentence } = await import('../src/router/console.ts');
    assert.equal(holderModelsSentence({ providers: [{ holdersOnly: { models: ['gemma-3-27b-early'], youGetIn: true } }, {}] }), 'Kept for $OREY holders on the map: 1 model at 1 node; this wallet gets in at it.');
    assert.equal(holderModelsSentence({ providers: [{ holdersOnly: { models: ['a', 'b'], youGetIn: true } }, { holdersOnly: { models: ['b'], youGetIn: false } }] }), 'Kept for $OREY holders on the map: 2 models at 2 nodes; this wallet gets in at 1 of them.');
    assert.equal(holderModelsSentence({ providers: [] }), '');
    assert.equal(holderModelsSentence({}), '');
  });
});

describe('a quote for a model some node keeps for $OREY holders', () => {
  it('says under the prices whether this wallet gets in there', async () => {
    const { holderQuoteLine } = await import('../src/router/policy.ts');
    assert.equal(holderQuoteLine('gemma-3-27b-early', 'Beacon Lanes', true), 'Beacon Lanes keeps gemma-3-27b-early for $OREY holders: your wallet gets in');
    assert.equal(holderQuoteLine('gemma-3-27b-early', 'Beacon Lanes', false), 'Beacon Lanes keeps gemma-3-27b-early for $OREY holders: your wallet does not get its holder price, so the router does not send this model there');
  });
});

describe('the console request list on a model kept for $OREY holders', () => {
  it('marks the request, and nothing else', async () => {
    const { tripKeptCap } = await import('../src/router/console.ts');
    assert.equal(tripKeptCap({ holdersOnly: true }), ' <span class=cap>a model kept for holders</span>');
    assert.equal(tripKeptCap({}), '');
  });
});

describe('a node\u2019s earnings on answers from models it keeps for $OREY holders', () => {
  it('counts them under the earnings', async () => {
    const { heldOnlyNodeLine } = await import('../src/spend.ts');
    assert.equal(heldOnlyNodeLine(1), 'One of these answers came from a model this node keeps for $OREY holders.');
    assert.equal(heldOnlyNodeLine(4), '4 of these answers came from models this node keeps for $OREY holders.');
    assert.equal(heldOnlyNodeLine(0), '');
  });
});

describe('the node console under a day of earnings', () => {
  it('says what went at the holder price and how many answers came from models kept for holders, or nothing', async () => {
    const { nodeHeldNote } = await import('../src/provider/console.ts');
    assert.equal(nodeHeldNote({ holders: { answers: 2, line: '2 of 5 answers went at your holder price, $0.000004 below your list prices' }, holdersOnly: { answers: 1, line: 'One of these answers came from a model this node keeps for $OREY holders.' } }), '2 of 5 answers went at your holder price, $0.000004 below your list prices. One of these answers came from a model this node keeps for $OREY holders.');
    assert.equal(nodeHeldNote({ holders: { answers: 1, line: 'one answer went at your holder price' } }), 'One answer went at your holder price.');
    assert.equal(nodeHeldNote({}), '');
  });
});

describe('the console beside a node that lists holder prices', () => {
  it('lists its tiers and the one this wallet gets there', async () => {
    const { holderTiersCap } = await import('../src/router/console.ts');
    const tiers = [{ share: 10, off: 2000 }, { share: 100, off: 3500 }];
    assert.equal(holderTiersCap({ holderTiers: tiers, yourOff: 3500 }), ' <span class=cap>$OREY holders \u221220% from 0.1% \u00b7 \u221235% from 1%, yours \u221235%</span>');
    assert.equal(holderTiersCap({ holderTiers: tiers, yourOff: 0 }), ' <span class=cap>$OREY holders \u221220% from 0.1% \u00b7 \u221235% from 1%, not yours yet</span>');
    assert.equal(holderTiersCap({}), '');
  });
});

describe('the console on a request a busy node let in ahead of the line', () => {
  it('says how many it went ahead of, and nothing otherwise', async () => {
    const { tripAheadCap } = await import('../src/router/console.ts');
    assert.equal(tripAheadCap({ ahead: 2 }), ' <span class=go>ahead of 2 in line</span>');
    assert.equal(tripAheadCap({ ahead: 0 }), '');
    assert.equal(tripAheadCap({}), '');
  });
});

describe('orrery spend on answers that went ahead of the line', () => {
  it('counts them and the places they skipped, in the window', async () => {
    const { wentAhead, wentAheadLine } = await import('../src/spend.ts');
    const now = Date.parse('2026-12-02T14:00:00Z');
    const base = { model: 'm', provider: 'p', providerName: 'P', inputTokens: 1, outputTokens: 1, cost: '0' };
    const trips = [{ ...base, at: now - 1_000, ahead: 2 }, { ...base, at: now - 2_000, ahead: 3 }, { ...base, at: now - 3_000 }, { ...base, at: now - 90_000_000, ahead: 4 }];
    assert.deepEqual(wentAhead(trips, 86_400_000, now), { answers: 2, places: 5 });
    assert.equal(wentAheadLine({ answers: 2, places: 5 }), '2 of these answers went ahead of 5 requests in line at busy nodes, for holding $OREY.');
    assert.equal(wentAheadLine({ answers: 1, places: 1 }), 'One of these answers went ahead of 1 request in line at a busy node, for holding $OREY.');
    assert.equal(wentAheadLine({ answers: 0, places: 0 }), '');
  });
});

describe('the console under the 7-day spend on answers that went ahead of the line', () => {
  it('ends with the spend line for them', async () => {
    const { heldNote } = await import('../src/router/console.ts');
    const line = 'One of these answers went ahead of 1 request in line at a busy node, for holding $OREY.';
    assert.equal(heldNote({ ahead: { answers: 1, line } }), line);
    assert.equal(heldNote({ held: { answers: 2, line: 'Held.' }, ahead: { answers: 1, line } }), `Held. ${line}`);
    const where = 'Where: Beacon Lanes (1 answer, ahead of 2 requests).';
    assert.equal(heldNote({ ahead: { answers: 1, line, atLine: where } }), `${line} ${where}`);
    assert.equal(heldNote({ ahead: { answers: 0, line: '', atLine: where } }), '');
    const rode = 'One of these answers came through a peer relay full for the day, which carried it for holding $OREY.';
    assert.equal(heldNote({ held: { answers: 2, line: 'Held.' }, holdersOnly: { answers: 1, line: 'Kept.' }, relayLane: { answers: 1, line: rode } }), `Held. ${rode} Kept.`);
    assert.equal(heldNote({ relayLane: { answers: 0, line: rode } }), '');
    assert.equal(heldNote({ ahead: { answers: 0, line: '' } }), '');
  });
});

describe('a node that keeps slots for $OREY holders', () => {
  it('is read from its /health, and only when it adds up', async () => {
    const { keptSlots } = await import('../src/router/registry.ts');
    assert.deepEqual(keptSlots({ slots: 2, holderSlots: 1 }), { kept: 1, of: 2 });
    assert.equal(keptSlots({ slots: 2, holderSlots: 3 }), undefined);
    assert.equal(keptSlots({ slots: 2, holderSlots: 0 }), undefined);
    assert.equal(keptSlots({ slots: '2', holderSlots: 1 }), undefined);
    assert.equal(keptSlots({}), undefined);
  });
  it('is named beside it in the console', async () => {
    const { holderSlotsCap } = await import('../src/router/console.ts');
    assert.equal(holderSlotsCap({ holderSlots: { kept: 1, of: 2 } }), ' <span class=cap>keeps 1 of 2 slots for $OREY holders</span>');
    assert.equal(holderSlotsCap({}), '');
  });
});

describe('orrery doctor and the MCP status tool on nodes that keep slots for $OREY holders', () => {
  it('name them, a few at a time', async () => {
    const { holderSlotsSummary } = await import('../src/holder.ts');
    assert.equal(holderSlotsSummary([{ name: 'Beacon Lanes', holderSlots: { kept: 1, of: 2 } }, { name: 'Halo Compute' }]), 'Beacon Lanes keeps 1 of 2 slots for $OREY holders');
    assert.equal(holderSlotsSummary([{ name: 'A', holderSlots: { kept: 1, of: 2 } }, { name: 'B', holderSlots: { kept: 2, of: 8 } }, { name: null, address: 'Zx9Abc12345', holderSlots: { kept: 1, of: 4 } }]), '3 nodes keep slots for $OREY holders: A (1 of 2), B (2 of 8) and 1 more');
    assert.equal(holderSlotsSummary([{ name: 'A' }]), '');
    assert.equal(holderSlotsSummary(undefined), '');
  });
});

describe('a node\'s earnings on the answers it gave $OREY holders ahead of the line', () => {
  it('counts them and the places they skipped', async () => {
    const { wentAheadNodeLine } = await import('../src/spend.ts');
    assert.equal(wentAheadNodeLine({ answers: 3, places: 4 }), '3 of these answers went to $OREY holders ahead of 4 requests in line.');
    assert.equal(wentAheadNodeLine({ answers: 1, places: 1 }), 'One of these answers went to a $OREY holder ahead of 1 request in line.');
    assert.equal(wentAheadNodeLine({ answers: 0, places: 0 }), '');
  });
});

describe('a quote at a node that keeps slots for $OREY holders', () => {
  it('says so, and whether this wallet can take them', async () => {
    const { holderSlotsQuoteLine } = await import('../src/router/policy.ts');
    assert.equal(holderSlotsQuoteLine('Beacon Lanes', { kept: 1, of: 2 }, true), 'Beacon Lanes keeps 1 of 2 slots for $OREY holders: your wallet can take them when the rest are busy');
    assert.equal(holderSlotsQuoteLine('Beacon Lanes', { kept: 1, of: 2 }, false), 'Beacon Lanes keeps 1 of 2 slots for $OREY holders: not open to your wallet yet');
  });
});

describe('provider init with slots kept for $OREY holders', () => {
  it('writes them into provider.json and says what they do', async () => {
    const { draftConfig, slotsNote } = await import('../src/provider/init.ts');
    const found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['llama3.1:8b'] } as Parameters<typeof draftConfig>[0];
    const cfg = draftConfig(found, { slots: 4, holderSlots: 1 }) as { slots?: number; holderSlots?: number };
    assert.equal(cfg.slots, 4);
    assert.equal(cfg.holderSlots, 1);
    assert.equal((draftConfig(found, {}) as { slots?: number }).slots, undefined);
    assert.equal(slotsNote(4, 1), 'slots: 4 answers at once, 1 of them kept for $OREY holders, who take it when the rest are busy');
    assert.equal(slotsNote(2), 'slots: 2 answers at once');
  });
});

describe('the node console on an answer it gave a holder ahead of the line', () => {
  it('marks it with the line it skipped', async () => {
    const { nodeAheadCap } = await import('../src/provider/console.ts');
    assert.equal(nodeAheadCap({ ahead: 2 }), ' <span class=go>ahead of 2 in line</span>');
    assert.equal(nodeAheadCap({}), '');
  });
});

describe('provider check on the slots kept for $OREY holders', () => {
  it('compares provider.json with what /health says', async () => {
    const { holderSlotsCheckLine } = await import('../src/provider/check.ts');
    assert.deepEqual(holderSlotsCheckLine(2, 1, { slots: 2, holderSlots: 1 }), { ok: true, what: 'holder slots', detail: '1 of 2 kept for $OREY holders, as /health says: routers name this node for it, and holders take it when the rest are busy' });
    assert.deepEqual(holderSlotsCheckLine(4, 1, { slots: 2 }), { ok: false, what: 'holder slots', detail: 'provider.json keeps 1 of 4 for $OREY holders, but /health says none: restart the node with this provider.json' });
    assert.equal(holderSlotsCheckLine(2, 1, null).ok, null);
  });
});

describe('the models tool on nodes that keep slots for $OREY holders', () => {
  it('counts them for a model and says whether this wallet takes them', async () => {
    const { holderSlotsModelText } = await import('../src/mcp.ts');
    assert.equal(holderSlotsModelText({ nodes: 1, open_to_you: 1 }), '  \u00b7  1 node keeps slots for $OREY holders: your wallet takes them');
    assert.equal(holderSlotsModelText({ nodes: 3, open_to_you: 2 }), '  \u00b7  3 nodes keep slots for $OREY holders: your wallet takes them at 2');
    assert.equal(holderSlotsModelText({ nodes: 2, open_to_you: 0 }), '  \u00b7  2 nodes keep slots for $OREY holders');
    assert.equal(holderSlotsModelText(undefined), '');
  });
});

describe('the router console on nodes that keep slots for $OREY holders', () => {
  it('says how many do and where this wallet takes them', async () => {
    const { holderSlotsSentence } = await import('../src/router/console.ts');
    assert.equal(holderSlotsSentence({ providers: [{ holderSlots: { kept: 1, of: 2 }, yourOff: 3500 }, {}] }), 'Slots kept for $OREY holders on the map: at 1 node; this wallet takes them there.');
    assert.equal(holderSlotsSentence({ providers: [{ holderSlots: { kept: 1, of: 2 }, yourOff: 3500 }, { holderSlots: { kept: 2, of: 8 } }] }), 'Slots kept for $OREY holders on the map: at 2 nodes; this wallet takes them at 1 of them.');
    assert.equal(holderSlotsSentence({ providers: [{ holderSlots: { kept: 1, of: 2 } }] }), 'Slots kept for $OREY holders on the map: at 1 node; this wallet takes them at none yet.');
    assert.equal(holderSlotsSentence({ providers: [{}] }), '');
  });
});

describe('orrery spend names the busy nodes that let this wallet ahead of the line', () => {
  it('counts answers and places by node, the most places first, three at most', async () => {
    const { wentAheadAt, wentAheadAtLine } = await import('../src/spend.ts');
    const now = 1_000_000_000;
    const trip = (providerName: string, ahead: number | undefined, at = now - 1_000) => ({ at, model: 'm', provider: 'P1111111', providerName, inputTokens: 1, outputTokens: 1, cost: '0.000001', ...(ahead ? { ahead } : {}) });
    const at = wentAheadAt([trip('Beacon Lanes', 1), trip('Beacon Lanes', 2), trip('Halo Compute', 1), trip('Halo Compute', undefined), trip('Old Node', 9, now - 90_000_000)], 86_400_000, now);
    assert.deepEqual(at, [{ name: 'Beacon Lanes', answers: 2, places: 3 }, { name: 'Halo Compute', answers: 1, places: 1 }]);
    assert.equal(wentAheadAtLine(at), 'Where: Beacon Lanes (2 answers, ahead of 3 requests), Halo Compute (1 answer, ahead of 1 request).');
    assert.equal(wentAheadAtLine([]), '');
    const four = ['A', 'B', 'C', 'D', 'E'].map((name, i) => ({ name, answers: 1, places: 9 - i }));
    assert.equal(wentAheadAtLine(four), 'Where: A (1 answer, ahead of 9 requests), B (1 answer, ahead of 8 requests), C (1 answer, ahead of 7 requests) and 2 more nodes.');
  });
});

describe('the router console marks a request a full peer relay carried for holding $OREY', () => {
  it('notes it on the request, and nothing otherwise', async () => {
    const { tripRelayLaneCap } = await import('../src/router/console.ts');
    assert.equal(tripRelayLaneCap({ relayLane: true }), ' <span class=go>past a full relay, for holding $OREY</span>');
    assert.equal(tripRelayLaneCap({}), '');
  });
});

describe('orrery spend counts the answers full peer relays carried for holding $OREY', () => {
  it('counts them in the window and says so under the total', async () => {
    const { rodeRelayLane, rodeRelayLaneLine } = await import('../src/spend.ts');
    const now = 1_000_000_000;
    const trip = (relayLane: boolean, at = now - 1_000) => ({ at, model: 'm', provider: 'P1111111', providerName: 'n', inputTokens: 1, outputTokens: 1, cost: '0.000001', ...(relayLane ? { relayLane } : {}) });
    assert.equal(rodeRelayLane([trip(true), trip(false), trip(true, now - 90_000_000)], 86_400_000, now), 1);
    assert.equal(rodeRelayLaneLine(1), 'One of these answers came through a peer relay full for the day, which carried it for holding $OREY.');
    assert.equal(rodeRelayLaneLine(3), '3 of these answers came through peer relays full for the day, which carried them for holding $OREY.');
    assert.equal(rodeRelayLaneLine(0), '');
  });
});

describe('the log of answers keeps the ones a full peer relay carried for holding $OREY', () => {
  it('writes relayLane and reads it back', async () => {
    const { appendTrip, readTrips } = await import('../src/spend.ts');
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-lane-')), 'trips.jsonl');
    appendTrip(path, { at: 1, model: 'm', provider: 'P', providerName: 'n', inputTokens: 1, outputTokens: 1, cost: '0.000001', relayLane: true });
    appendTrip(path, { at: 2, model: 'm', provider: 'P', providerName: 'n', inputTokens: 1, outputTokens: 1, cost: '0.000001' });
    assert.deepEqual(readTrips(path).map((t) => t.relayLane ?? false), [true, false]);
  });
});

describe('the ask tool says when a full peer relay carried the answer for holding $OREY', () => {
  it('adds it to the words under the answer', async () => {
    const { holderAnswerText } = await import('../src/mcp.ts');
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-relay-lane': '1' })), ' at your $OREY holder price (\u221235%), through a full peer relay that carried it for holding $OREY');
    assert.equal(holderAnswerText(h({ 'x-orrery-relay-lane': '0' })), '');
  });

  it('says when the answer came from a slot the node keeps for holders while every other slot was busy', async () => {
    const { holderAnswerText } = await import('../src/mcp.ts');
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-ahead': '1', 'x-orrery-kept-slot': '1' })), ' at your $OREY holder price (\u221235%), ahead of 1 in line at a busy node, in a slot this node keeps for $OREY holders while every other slot was busy');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-kept-slot': '1', 'x-orrery-relay-lane': '1' })), ' at your $OREY holder price (\u221235%), in a slot this node keeps for $OREY holders while every other slot was busy, through a full peer relay that carried it for holding $OREY');
    assert.equal(holderAnswerText(h({ 'x-orrery-kept-slot': '0' })), '');
  });
});

describe('a slot kept for $OREY holders, on the router', () => {
  it('marks a request a node answered in a slot it keeps for holders, and only that', async () => {
    const { tripHolderSlotCap } = await import('../src/router/console.ts');
    assert.equal(tripHolderSlotCap({ keptSlot: true }), ' <span class=go>in a slot kept for $OREY holders, the rest full</span>');
    assert.equal(tripHolderSlotCap({}), '');
    assert.equal(tripHolderSlotCap({ keptSlot: false }), '');
  });

  it('keeps the mark in the trip log', async () => {
    const { appendTrip, readTrips } = await import('../src/spend.ts');
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-kept-')), 'trips.jsonl');
    const base = { at: Date.now(), model: 'gemma-3-27b', provider: 'p', providerName: 'Beacon Lanes', inputTokens: 1, outputTokens: 1, cost: '0.000001' };
    appendTrip(path, { ...base, keptSlot: true } as Parameters<typeof appendTrip>[1]);
    appendTrip(path, base as Parameters<typeof appendTrip>[1]);
    const back = readTrips(path);
    assert.equal(back[0].keptSlot, true);
    assert.equal(back[1].keptSlot, undefined);
  });
});

describe('the router\u2019s books count the answers from slots kept for $OREY holders', () => {
  it('counts them in the window and says it under the total', async () => {
    const { keptSlotAnswers, keptSlotLine } = await import('../src/spend.ts');
    const now = Date.parse('2026-12-03T22:00:00Z');
    const base = { model: 'gemma-3-27b', provider: 'p', providerName: 'Beacon Lanes', inputTokens: 1, outputTokens: 1, cost: '0.000001' };
    const trips = [{ ...base, at: now - 60_000, keptSlot: true }, { ...base, at: now - 120_000 }, { ...base, at: now - 3 * 86_400_000, keptSlot: true }, { ...base, at: now - 30_000, keptSlot: true }];
    assert.equal(keptSlotAnswers(trips, 86_400_000, now), 2);
    assert.equal(keptSlotAnswers(trips, 7 * 86_400_000, now), 3);
    assert.equal(keptSlotLine(2), '2 of these answers came from slots busy nodes keep for $OREY holders, with every other slot taken.');
    assert.equal(keptSlotLine(1), 'One of these answers came from a slot a busy node keeps for $OREY holders, with every other slot taken.');
    assert.equal(keptSlotLine(0), '');
  });

  it('puts the line in the console\u2019s note under the 7-day spend and in the spend tool, before the relay line', async () => {
    const { heldNote } = await import('../src/router/console.ts');
    const { spendText } = await import('../src/mcp.ts');
    const kept = { answers: 1, line: 'One of these answers came from a slot a busy node keeps for $OREY holders, with every other slot taken.' };
    const relay = { answers: 1, line: 'One of these answers came through a peer relay full for the day, which carried it for holding $OREY.' };
    assert.equal(heldNote({ keptSlot: kept, relayLane: relay }), `${kept.line} ${relay.line}`);
    assert.equal(heldNote({ keptSlot: { answers: 0, line: '' } }), '');
    const total = { key: 'total', answers: 2, inputTokens: 2, outputTokens: 2, usd: '0.000002', cacheKept: 0 };
    assert.deepEqual(spendText({ since: '24h', by: 'model', rows: [], total, keptSlot: kept, relayLane: relay }).split('\n').slice(-2), [kept.line, relay.line]);
  });
});

describe('the bill for a job lists everything holding $OREY did for it', () => {
  it('prints each holder line the router counted for that job, and only the holder price from a router that gives no more', async () => {
    const { readBill, renderBill } = await import('../src/run.ts');
    const lines = ['Holding $OREY took $0.000008 off 2 of these answers: the nodes that served them charge holders 35% less.', '2 of these answers went ahead of 2 requests in line at busy nodes, for holding $OREY.\nWhere: Long Haul (2 answers, ahead of 2 requests).', 'One of these answers went back to a place a busy node kept for you between the steps of a job, for holding $OREY.'];
    const routerWith = (holder: boolean) => (async (u: string) => new Response(JSON.stringify(String(u).includes('/orrery/tasks') ? { tasks: [{ name: 'steps', budget: '0', spent: '0.000020', answers: 3 }] } : { task: 'steps', rows: [{ key: 'steps', answers: 3, inputTokens: 30, outputTokens: 12, usd: '0.000020' }], held: { answers: 2, usd: '0.000008', line: lines[0] }, ...(holder ? { holder: { line: 'What holding $OREY did for job steps in the last 7d, across its 3 answers:', lines } } : {}) }), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const full = renderBill(await readBill('http://127.0.0.1:1', 'steps', routerWith(true) as never), 'steps').split('\n');
    assert.deepEqual(full.slice(2, 6), ['  ' + lines[0], '  2 of these answers went ahead of 2 requests in line at busy nodes, for holding $OREY.', '  Where: Long Haul (2 answers, ahead of 2 requests).', '  ' + lines[2]]);
    const older = renderBill(await readBill('http://127.0.0.1:1', 'steps', routerWith(false) as never), 'steps').split('\n');
    assert.deepEqual(older.slice(2, 4), ['  ' + lines[0], '  each answer paid from your wallet to the node that served it']);
  });
});

describe('orrery provider earnings --holder puts everything holding did on a node in one place', () => {
  it('lists each kind of holder answer once, in the order earnings prints them, and nothing when there were none', async () => {
    const { holderNodeLines, holderNodeHeader, holderNodeNoneLine } = await import('../src/spend.ts');
    const now = Date.parse('2026-12-06T11:00:00Z');
    const base = { model: 'm', provider: 'p', providerName: 'Rack', inputTokens: 1, outputTokens: 1, cost: '0.000010' };
    const trips = [
      { ...base, at: now - 60_000, off: 3500, saved: '0.000004' },
      { ...base, at: now - 50_000, keptSlot: true },
      { ...base, at: now - 40_000, tiebreak: true },
      { ...base, at: now - 30_000 },
      { ...base, at: now - 9 * 86_400_000, keptSlot: true },
    ];
    assert.deepEqual(holderNodeLines(trips, 7 * 86_400_000, now), [
      'holder prices: 1 of 4 answers went to $OREY holders at 35% off, $0.000004 under your list prices',
      'One of these answers went to a $OREY holder from a slot this node keeps for holders, the rest full.',
      'One of these answers came here first because this node tied at the top of a route and you hold $OREY.',
    ]);
    assert.deepEqual(holderNodeLines([{ ...base, at: now - 1000 }], 7 * 86_400_000, now), []);
    assert.equal(holderNodeHeader('Beacon Lanes', '7d', 9), 'What holding $OREY did on Beacon Lanes in the last 7d, across its 9 answers:');
    assert.equal(holderNodeNoneLine('Beacon Lanes', '24h', 1), 'In the last 24h, none of the 1 answer Beacon Lanes served went to a $OREY holder, and none came to it for holding $OREY.');
  });
});

describe('orrery spend --holder puts everything holding did in one place', () => {
  it('lists each kind of holder answer once, in order, and nothing when there were none', async () => {
    const { holderLines, holderHeader } = await import('../src/spend.ts');
    const now = Date.parse('2026-12-06T09:00:00Z');
    const base = { model: 'm', provider: 'p', providerName: 'Rack', inputTokens: 1, outputTokens: 1, cost: '0.000010' };
    const trips = [
      { ...base, at: now - 60_000, off: 3500, saved: '0.000004' },
      { ...base, at: now - 50_000, keptSlot: true },
      { ...base, at: now - 40_000, placeResumed: true },
      { ...base, at: now - 30_000, placeResumed: true },
      { ...base, at: now - 9 * 86_400_000, relayLane: true },
    ];
    const lines = holderLines(trips, 7 * 86_400_000, now);
    assert.deepEqual(lines, [
      'Holding $OREY took $0.000004 off one of these answers: the node that served it charges holders 35% less.',
      'One of these answers came from a slot a busy node keeps for $OREY holders, with every other slot taken.',
      '2 of these answers went back to places busy nodes kept for you between the steps of a job, for holding $OREY.',
    ]);
    assert.deepEqual(holderLines([{ ...base, at: now - 1000 }], 7 * 86_400_000, now), []);
    assert.equal(holderHeader('7d', 58), 'What holding $OREY did for this router in the last 7d, across its 58 answers:');
    assert.equal(holderHeader('24h', 1), 'What holding $OREY did for this router in the last 24h, across its 1 answer:');
  });

  it('says which job when the view is for one job alone', async () => {
    const { holderHeader, holderNoneLine } = await import('../src/spend.ts');
    assert.equal(holderHeader('7d', 6, 'research-42'), 'What holding $OREY did for job research-42 in the last 7d, across its 6 answers:');
    assert.equal(holderNoneLine('7d', 2, 'research-42'), "In the last 7d, none of job research-42's 2 answers came cheaper, sooner or from a place kept for holding $OREY. orrery quote <model> shows where your wallet gets its holder price.");
    assert.equal(holderNoneLine('7d', 2), "In the last 7d, none of this router's 2 answers came cheaper, sooner or from a place kept for holding $OREY. orrery quote <model> shows where your wallet gets its holder price.");
  });

  it('gives an agent the same through the spend tool of orrery mcp, a week by default', async () => {
    const { handle } = await import('../src/mcp.ts');
    const { holderNoneLine } = await import('../src/spend.ts');
    const asked: string[] = [];
    const body = (holder: boolean) => ({ since: '7d', by: 'model', rows: [], total: { key: 'total', answers: 58, usd: '0.000400' }, ...(holder ? { holder: { line: 'What holding $OREY did for this router in the last 7d, across its 58 answers:', lines: ['one', 'two'] } } : {}) });
    let withHolder = true;
    const f = (async (u: string) => { asked.push(String(u)); return new Response(JSON.stringify(body(withHolder)), { status: 200, headers: { 'content-type': 'application/json' } }); }) as unknown as typeof fetch;
    const call = async () => ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { holder: true } } }, 'http://127.0.0.1:1', f, 't')) as { result: { content: { text: string }[] } }).result.content[0].text;
    assert.equal(await call(), 'What holding $OREY did for this router in the last 7d, across its 58 answers:\none\ntwo');
    assert.match(asked[0], /since=7d/);
    withHolder = false;
    assert.equal(await call(), holderNoneLine('7d', 58));
    assert.equal(holderNoneLine('24h', 1), "In the last 24h, none of this router's 1 answer came cheaper, sooner or from a place kept for holding $OREY. orrery quote <model> shows where your wallet gets its holder price.");
  });
});

describe('a node\u2019s books count the answers its operator\u2019s $OREY won it in a tie', () => {
  it('keeps the mark in the log, counts them in the window and says it under the earnings', async () => {
    const { appendTrip, readTrips, tiebreakAnswers, tiebreakNodeLine } = await import('../src/spend.ts');
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-tie-')), 'served.jsonl');
    const now = Date.parse('2026-12-06T07:00:00Z');
    const base = { model: 'mistral-small-twin', provider: 'p', providerName: 'p', inputTokens: 1, outputTokens: 1, cost: '0.000001' };
    appendTrip(path, { ...base, at: now - 60_000, tiebreak: true });
    appendTrip(path, { ...base, at: now - 30_000 });
    const back = readTrips(path);
    assert.equal(back[0].tiebreak, true);
    assert.equal(back[1].tiebreak, undefined);
    const trips = [...back, { ...base, at: now - 3 * 86_400_000, tiebreak: true }, { ...base, at: now - 10_000, tiebreak: true }];
    assert.equal(tiebreakAnswers(trips, 86_400_000, now), 2);
    assert.equal(tiebreakAnswers(trips, 7 * 86_400_000, now), 3);
    assert.equal(tiebreakNodeLine(2), '2 of these answers came here first because this node tied at the top of a route and you hold $OREY.');
    assert.equal(tiebreakNodeLine(1), 'One of these answers came here first because this node tied at the top of a route and you hold $OREY.');
    assert.equal(tiebreakNodeLine(0), '');
  });

  it('marks such an answer in the node console\u2019s list of answers', async () => {
    const { nodeTiebreakCap } = await import('../src/provider/console.ts');
    assert.equal(nodeTiebreakCap({ tiebreak: true }), ' <span class=go>won a tie on your $OREY</span>');
    assert.equal(nodeTiebreakCap({}), '');
    assert.equal(nodeTiebreakCap({ tiebreak: false }), '');
  });

  it('puts the line last in the node console\u2019s note', async () => {
    const { nodeHeldNote } = await import('../src/provider/console.ts');
    const slot = { answers: 1, line: 'One of these answers went to a $OREY holder from a slot this node keeps for holders, the rest full.' };
    const tie = { answers: 1, line: 'One of these answers came here first because this node tied at the top of a route and you hold $OREY.' };
    assert.equal(nodeHeldNote({ keptSlot: slot, tiebreak: tie }), `${slot.line} ${tie.line}`);
    assert.equal(nodeHeldNote({ tiebreak: tie }), tie.line);
    assert.equal(nodeHeldNote({ tiebreak: { answers: 0, line: '' } }), '');
  });
});

describe('the router\u2019s books count the answers that went back to a place kept for this wallet', () => {
  it('keeps the mark in the log, counts them in the window and says it under the total', async () => {
    const { appendTrip, readTrips, placeResumedAnswers, placeResumedLine } = await import('../src/spend.ts');
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-place-')), 'trips.jsonl');
    const now = Date.parse('2026-12-06T06:00:00Z');
    const base = { model: 'mistral-small-steps', provider: 'p', providerName: 'Long Haul', inputTokens: 1, outputTokens: 1, cost: '0.000001' };
    appendTrip(path, { ...base, at: now - 60_000, placeResumed: true });
    appendTrip(path, { ...base, at: now - 30_000 });
    const back = readTrips(path);
    assert.equal(back[0].placeResumed, true);
    assert.equal(back[1].placeResumed, undefined);
    const trips = [...back, { ...base, at: now - 3 * 86_400_000, placeResumed: true }, { ...base, at: now - 10_000, placeResumed: true }];
    assert.equal(placeResumedAnswers(trips, 86_400_000, now), 2);
    assert.equal(placeResumedAnswers(trips, 7 * 86_400_000, now), 3);
    assert.equal(placeResumedLine(2), '2 of these answers went back to places busy nodes kept for you between the steps of a job, for holding $OREY.');
    assert.equal(placeResumedLine(1), 'One of these answers went back to a place a busy node kept for you between the steps of a job, for holding $OREY.');
    assert.equal(placeResumedLine(0), '');
  });

  it('puts the line in the console\u2019s note and in the spend tool right after the kept-slot line', async () => {
    const { heldNote } = await import('../src/router/console.ts');
    const { spendText } = await import('../src/mcp.ts');
    const kept = { answers: 1, line: 'One of these answers came from a slot a busy node keeps for $OREY holders, with every other slot taken.' };
    const place = { answers: 1, line: 'One of these answers went back to a place a busy node kept for you between the steps of a job, for holding $OREY.' };
    assert.equal(heldNote({ keptSlot: kept, placeResumed: place }), `${kept.line} ${place.line}`);
    assert.equal(heldNote({ placeResumed: { answers: 0, line: '' } }), '');
    const total = { key: 'total', answers: 2, inputTokens: 2, outputTokens: 2, usd: '0.000002', cacheKept: 0 };
    assert.deepEqual(spendText({ since: '24h', by: 'model', rows: [], total, keptSlot: kept, placeResumed: place }).split('\n').slice(-2), [kept.line, place.line]);
  });
});

describe('the ask tool says what the holder price took off the answer', () => {
  it('adds the dollars the router says the holder price took off to the words under the answer', async () => {
    const { holderAnswerText } = await import('../src/mcp.ts');
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-holder-saved': '0.000004' })), ' at your $OREY holder price (\u221235%, $0.000004 off)');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-holder-saved': '0.000004', 'x-orrery-ahead': '2' })), ' at your $OREY holder price (\u221235%, $0.000004 off), ahead of 2 in line at a busy node');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500' })), ' at your $OREY holder price (\u221235%)');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-holder-saved': '0' })), ' at your $OREY holder price (\u221235%)');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-holder-saved': '<b>1</b>' })), ' at your $OREY holder price (\u221235%)');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-saved': '0.000004' })), '');
  });
});

describe('the router console on a request at your $OREY holder price', () => {
  it('says beside the request what the holder price took off that answer', async () => {
    const { tripOffCap } = await import('../src/router/console.ts');
    assert.equal(tripOffCap({ off: 3500, saved: '0.000004' }), ' <span class=go>holder \u221235%, $0.000004 off</span>');
    assert.equal(tripOffCap({ off: 2000 }), ' <span class=go>holder \u221220%</span>');
    assert.equal(tripOffCap({ off: 3500, saved: '<b>1</b>' }), ' <span class=go>holder \u221235%</span>');
    assert.equal(tripOffCap({ off: 3500, saved: '0' }), ' <span class=go>holder \u221235%</span>');
    assert.equal(tripOffCap({ off: 0, saved: '0.000004' }), '');
    assert.equal(tripOffCap({}), '');
  });
});

describe('the models tool on where your wallet gets its $OREY holder price', () => {
  it('says at how many nodes serving the model, and the most any takes off', async () => {
    const { holderPriceModelText } = await import('../src/mcp.ts');
    assert.equal(holderPriceModelText({ nodes: 2, best_off: 3500 }), '  \u00b7  your $OREY holder price at 2 nodes, up to \u221235%');
    assert.equal(holderPriceModelText({ nodes: 1, best_off: 2000 }), '  \u00b7  your $OREY holder price at 1 node, \u221220%');
    assert.equal(holderPriceModelText({ nodes: 0, best_off: 3500 }), '');
    assert.equal(holderPriceModelText({ nodes: 2, best_off: 0 }), '');
    assert.equal(holderPriceModelText(undefined), '');
  });
});

describe('the models tool asked for holder_perks', () => {
  it('keeps the models where the wallet gets something for holding $OREY, and counts them', async () => {
    const { givesHolderPerk, holderPerksHead } = await import('../src/mcp.ts');
    assert.equal(givesHolderPerk({ holder_price: { nodes: 1, best_off: 3500 } }), true);
    assert.equal(givesHolderPerk({ holders_only: { nodes: 1, open_to_you: 1 } }), true);
    assert.equal(givesHolderPerk({ holder_slots: { nodes: 2, open_to_you: 1 } }), true);
    assert.equal(givesHolderPerk({ holders_only: { nodes: 1, open_to_you: 0 }, holder_slots: { nodes: 1, open_to_you: 0 } }), false);
    assert.equal(givesHolderPerk({ holder_price: { nodes: 1, best_off: 0 } }), false);
    assert.equal(givesHolderPerk({}), false);
    assert.equal(holderPerksHead(1, 7), '1 of 7 models gives this wallet something for holding $OREY:');
    assert.equal(holderPerksHead(3, 7), '3 of 7 models give this wallet something for holding $OREY:');
    assert.equal(holderPerksHead(0, 1), 'none of the 1 model on the network gives this wallet anything for holding $OREY yet: no node gives it a holder price, lets it into a model kept for holders or keeps a slot it takes');
    assert.equal(holderPerksHead(0, 0), 'no models on the network right now');
  });
});

describe('/v1/models asked for holder_perks', () => {
  it('keeps the models where the wallet gets something for holding $OREY, with how many of all', async () => {
    const { keepHolderPerks } = await import('../src/holder.ts');
    const rows = [
      { id: 'a', holder_price: { nodes: 1, best_off: 3500 } },
      { id: 'b' },
      { id: 'c', holders_only: { nodes: 1, open_to_you: 1 } },
      { id: 'd', holders_only: { nodes: 2, open_to_you: 0 } },
    ];
    const out = keepHolderPerks(rows);
    assert.deepEqual(out.rows.map((r) => r.id), ['a', 'c']);
    assert.deepEqual(out.perks, { models: 2, of: 4 });
    assert.deepEqual(keepHolderPerks([]), { rows: [], perks: { models: 0, of: 0 } });
  });
});

describe('what a node gives $OREY holders, in provider status and its console', () => {
  it('says its holder prices, its place in line, the slots and the models it keeps for holders', async () => {
    const { nodeOffersSentence: said } = await import('../src/provider/console.ts');
    const tiers = [{ share: 1, off: 1_000 }, { share: 10, off: 2_000 }, { share: 100, off: 3_500 }];
    assert.equal(said({ tiers }), '\u221210% with 0.01% of $OREY\u2019s supply, \u221220% with 0.1%, \u221235% with 1%');
    assert.equal(said({ tiers: tiers.slice(1), slots: 1, holderSlots: null, models: [] }), '\u221220% with 0.1% of $OREY\u2019s supply, \u221235% with 1%; first in line when every slot is busy');
    assert.equal(said({ tiers: tiers.slice(2), slots: 2, holderSlots: 1, models: ['gemma-3-27b-early'] }), '\u221235% with 1% of $OREY\u2019s supply; first in line when every slot is busy, with 1 of 2 slots kept for them; gemma-3-27b-early for them alone');
    assert.equal(said({ tiers: [] }), '');
    assert.equal(said(null), '');
  });

  it('says that every model is for holders alone, and until when, while the node opens to holders first', async () => {
    const { nodeOffersSentence: said } = await import('../src/provider/console.ts');
    const tiers = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];
    assert.equal(said({ tiers, firstUntil: '2026-12-12T00:00:00.000Z' }), '\u221220% with 0.1% of $OREY\u2019s supply, \u221235% with 1%; every model for them alone until 12 Dec 00:00 UTC');
    assert.equal(said({ tiers, slots: 2, holderSlots: 1, models: ['gemma-3-27b-early'], firstUntil: '2026-12-07T09:05:30.000Z' }), '\u221220% with 0.1% of $OREY\u2019s supply, \u221235% with 1%; every model for them alone until 7 Dec 09:05 UTC; first in line when every slot is busy, with 1 of 2 slots kept for them; gemma-3-27b-early for them alone');
    assert.equal(said({ tiers, firstUntil: null }), '\u221220% with 0.1% of $OREY\u2019s supply, \u221235% with 1%');
  });
});

describe('--holder-models in /v1/models', () => {
  it('adds <model>:holder for each chat model with a holder price for this wallet, priced at the lowest of them', async () => {
    const { holderModelRows } = await import('../src/router/policy.ts');
    const rows = [
      { id: 'a', providers: 3, private_providers: 1, lan_providers: 1, lan_names: ['Lantern'], pricing: { prompt_per_million: 0.2, completion_per_million: 0.6 }, holder_price: { nodes: 2, best_off: 3500 } },
      { id: 'b', providers: 1, pricing: { prompt_per_million: 0.1, completion_per_million: 0.3 } },
      { id: 'c', providers: 1, kind: 'image', pricing: { prompt_per_million: 1, completion_per_million: 5 }, holder_price: { nodes: 1, best_off: 2000 } },
      { id: 'd', providers: 1, pricing: { prompt_per_million: 0.1, completion_per_million: 0.3 }, holder_price: { nodes: 1, best_off: 0 } },
    ];
    const out = holderModelRows(rows, new Map([['a', { input: 130_000, output: 390_000 }], ['c', { input: 800_000, output: 4_000_000 }]]));
    assert.deepEqual(out, [{ id: 'a:holder', providers: 2, pricing: { prompt_per_million: 0.13, completion_per_million: 0.39 }, holder_price: { nodes: 2, best_off: 3500 }, holder_only: true }]);
    assert.deepEqual(holderModelRows([], new Map()), []);
  });
});

describe('the router console on :holder', () => {
  it('names the models this wallet gets its holder price on and how to ask only those nodes', async () => {
    const { holderTagSentence: said } = await import('../src/router/console.ts');
    assert.equal(said({ holderPriceModels: ['gemma-3-27b'] }), 'This wallet gets its holder price on gemma-3-27b: add :holder to the model name (gemma-3-27b:holder) to ask only the nodes that give it.');
    assert.equal(said({ holderPriceModels: ['a', 'b', 'c'] }), 'This wallet gets its holder price on a, b and c: add :holder to the model name (a:holder) to ask only the nodes that give it.');
    assert.equal(said({ holderPriceModels: ['a', 'b', 'c', 'd', 'e', 'f'] }), 'This wallet gets its holder price on a, b, c, d, e and 1 more: add :holder to the model name (a:holder) to ask only the nodes that give it.');
    assert.equal(said({ holderPriceModels: [] }), '');
    assert.equal(said({}), '');
  });
  it('says when --holder-only already asks only those nodes for every request, and how to send one past it', async () => {
    const { holderTagSentence: said } = await import('../src/router/console.ts');
    assert.equal(said({ holderOnly: true, holderPriceModels: ['gemma-3-27b-early'] }), 'This router asks only the nodes that give this wallet its holder price, for every request (--holder-only): it gets one on gemma-3-27b-early; x-orrery-holder-only: 0 sends a request past it.');
    assert.equal(said({ holderOnly: true, holderPriceModels: ['a', 'b'] }), 'This router asks only the nodes that give this wallet its holder price, for every request (--holder-only): it gets one on a and b; x-orrery-holder-only: 0 sends a request past it.');
    assert.equal(said({ holderOnly: true, holderPriceModels: [] }), 'This router asks only the nodes that give this wallet its holder price, for every request (--holder-only), and none gives it one yet, so every request is refused; x-orrery-holder-only: 0 sends a request past it.');
    assert.equal(said({ holderOnly: false, holderPriceModels: ['a'] }), 'This wallet gets its holder price on a: add :holder to the model name (a:holder) to ask only the nodes that give it.');
  });
  it('a request refused under --holder-only says the router asks so for every request, and how to send one past it', async () => {
    const { holderOnlyRefusal } = await import('../src/router/policy.ts');
    assert.equal(holderOnlyRefusal('llama-3.3-70b', 'OREY', 2, ['gemma-3-27b-early'], true), holderOnlyRefusal('llama-3.3-70b', 'OREY', 2, ['gemma-3-27b-early']) + '; this router asks only those nodes for every request (--holder-only), and x-orrery-holder-only: 0 sends one past it');
    assert.ok(!holderOnlyRefusal('llama-3.3-70b', 'OREY', 2, ['gemma-3-27b-early']).includes('--holder-only'));
  });
});

describe('the top of the router console', () => {
  it('reads "holder only" when every request asks only nodes at the holder price', async () => {
    const { routeTile } = await import('../src/router/console.ts');
    assert.deepEqual(routeTile({ route: 'auto' }), ['auto', 'default route']);
    assert.deepEqual(routeTile({ route: 'auto', holderOnly: true }), ['holder only', 'every request at your $OREY holder price']);
    assert.deepEqual(routeTile({ route: 'auto', privateOnly: true }), ['private only', 'every request sealed']);
    assert.deepEqual(routeTile({ route: 'auto', privateOnly: true, holderOnly: true }), ['private only', 'every request sealed, at your $OREY holder price']);
  });
  it('says what holding $OREY took off today\'s answers beside what was spent, and nothing when none came at a holder price', async () => {
    const { heldTodayTile } = await import('../src/router/console.ts');
    assert.deepEqual(heldTodayTile({ heldToday: { answers: 6, usd: '0.000420' } }), ['$0.000420', 'off 6 answers today, for holding $OREY']);
    assert.deepEqual(heldTodayTile({ heldToday: { answers: 1, usd: '0.000070' } }), ['$0.000070', 'off one answer today, for holding $OREY']);
    assert.deepEqual(heldTodayTile({ heldToday: { answers: 1204, usd: '0.084280' } }), ['$0.084280', 'off 1,204 answers today, for holding $OREY']);
    assert.equal(heldTodayTile({}), null);
    assert.equal(heldTodayTile({ heldToday: { answers: 0, usd: '0.000000' } }), null);
  });
});

describe('the status tool of orrery mcp, under what was spent today', () => {
  it('says what holding $OREY took off today\'s answers, and nothing when none came at a holder price', async () => {
    const { heldTodayText } = await import('../src/mcp.ts');
    assert.equal(heldTodayText({ answers: 11, usd: '0.000048' }), "held today: holding $OREY took $0.000048 off 11 of today's answers (UTC)");
    assert.equal(heldTodayText({ answers: 1, usd: '0.000004' }), "held today: holding $OREY took $0.000004 off one of today's answers (UTC)");
    assert.equal(heldTodayText({ answers: 2048, usd: '0.120000' }), "held today: holding $OREY took $0.120000 off 2,048 of today's answers (UTC)");
    assert.equal(heldTodayText({ answers: 0, usd: '0.000000' }), '');
    assert.equal(heldTodayText(undefined), '');
  });
});

describe('orrery doctor on a router run with --holder-only', () => {
  it('names the models this wallet gets its holder price on, fails when there are none, and says nothing otherwise', async () => {
    const { holderOnlyDoctorLine } = await import('../src/doctor.ts');
    assert.deepEqual(holderOnlyDoctorLine({ holderOnly: true, holderPriceModels: ['gemma-3-27b', 'gemma-3-27b-early'] }), { ok: true, what: '  holder only', detail: 'every request asks only the nodes that give this wallet its $OREY holder price; it gets one on gemma-3-27b and gemma-3-27b-early' });
    assert.equal(holderOnlyDoctorLine({ holderOnly: true, holderPriceModels: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })?.detail.endsWith('it gets one on a, b, c, d, e and 2 more'), true);
    assert.deepEqual(holderOnlyDoctorLine({ holderOnly: true, holderPriceModels: [] }), { ok: false, what: '  holder only', detail: 'no node gives this wallet its $OREY holder price yet, so this router refuses every request: start it without --holder-only, or send x-orrery-holder-only: 0 with a request' });
    assert.equal(holderOnlyDoctorLine({ holderOnly: false, holderPriceModels: ['a'] }), null);
    assert.equal(holderOnlyDoctorLine(null), null);
  });
});

describe('the router says when a node starts giving this wallet its $OREY holder price', () => {
  it('names a node that now gives one or takes more off, and nothing for one that gives less, the same or none', async () => {
    const { holderPriceNews } = await import('../src/router/policy.ts');
    const now = new Map([
      ['b', { off: 3_500, name: 'Beacon Lanes', models: ['gemma-3-27b', 'gemma-3-27b-early'] }],
      ['h', { off: 3_500, name: 'Halo Compute', models: ['gemma-3-27b'] }],
      ['w', { off: 2_000, name: 'Walk-in Node', models: ['a', 'b', 'c', 'd', 'e'] }],
      ['i', { off: 0, name: 'Ironbridge Compute', models: ['llama-3.3-70b'] }],
      ['l', { off: 1_000, name: 'Lantern One-Slot', models: ['gemma-3-27b'] }],
    ]);
    assert.deepEqual(holderPriceNews(new Map([['h', 3_500], ['w', 1_000], ['l', 2_000]]), now, 'OREY'), [
      'Beacon Lanes now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b and gemma-3-27b-early',
      "Walk-in Node now takes \u221220% off for this wallet's $OREY, up from \u221210%, on a, b, c and 2 more",
    ]);
    assert.deepEqual(holderPriceNews(new Map([['b', 3_500], ['h', 3_500], ['w', 2_000], ['l', 1_000]]), now, 'OREY'), []);
  });
  it('names the models a new holder price lets this wallet into, the ones a node keeps for holders only', async () => {
    const { holderPriceNews } = await import('../src/router/policy.ts');
    const now = new Map([
      ['b', { off: 3_500, name: 'Beacon Lanes', models: ['gemma-3-27b', 'gemma-3-27b-early'], holdersOnly: ['gemma-3-27b-early'] }],
      ['v', { off: 2_000, name: 'Vault Nine', models: ['a', 'b', 'c'], holdersOnly: ['b', 'c'] }],
      ['h', { off: 3_500, name: 'Halo Compute', models: ['gemma-3-27b'], holdersOnly: [] }],
    ]);
    assert.deepEqual(holderPriceNews(new Map([['v', 1_000]]), now, 'OREY'), [
      'Beacon Lanes now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b and gemma-3-27b-early; with it, this wallet gets into gemma-3-27b-early, which it keeps for $OREY holders only',
      'Halo Compute now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b',
      "Vault Nine now takes \u221220% off for this wallet's $OREY, up from \u221210%, on a, b and c",
    ]);
  });
  it('puts the newest one in the console, with when it was seen', async () => {
    const { holderNewsSentence } = await import('../src/router/console.ts');
    const at = Date.UTC(2026, 11, 5, 9, 42, 17);
    assert.equal(holderNewsSentence({ holderNews: [{ at, line: 'Beacon Lanes now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b' }] }), 'Beacon Lanes now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b (09:42 UTC).');
    assert.equal(holderNewsSentence({ holderNews: [{ at, line: 'X' }, { at: at - 60_000, line: 'Y' }, { at: at - 120_000, line: 'Z' }] }), 'X (09:42 UTC, after 2 more since the router started).');
    assert.equal(holderNewsSentence({}), '');
    assert.equal(holderNewsSentence({ holderNews: [] }), '');
  });
});

describe('the status tool of orrery mcp, on new holder prices', () => {
  it('lists each node that started giving this wallet its $OREY holder price, newest first with the time seen, and nothing when none did', async () => {
    const { holderNewsText } = await import('../src/mcp.ts');
    const at = Date.UTC(2026, 11, 5, 9, 42, 17);
    assert.equal(holderNewsText([{ at, line: 'Beacon Lanes now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b' }, { at: at - 27 * 60_000, line: 'Lantern One-Slot now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b' }]),
      'new holder prices since the router started (newest first, UTC):\n  09:42  Beacon Lanes now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b\n  09:15  Lantern One-Slot now gives this wallet its $OREY holder price: \u221235% on gemma-3-27b');
    assert.equal(holderNewsText([]), '');
    assert.equal(holderNewsText(undefined), '');
  });
});

describe('/v1/models under --holder-only', () => {
  it('lists only the models this wallet gets its holder price on, counting those nodes and priced at the lowest of them', async () => {
    const { holderOnlyModelRows } = await import('../src/router/policy.ts');
    const data = [
      { id: 'gemma', providers: 3, private_providers: 1, lan_providers: 1, lan_names: ['Beacon Lanes'], pricing: { prompt_per_million: 0.2, completion_per_million: 0.4, cached_prompt_per_million: 0.1 } as Record<string, number>, holder_price: { nodes: 2, best_off: 3500 } },
      { id: 'llama', providers: 2, pricing: { prompt_per_million: 0.5, completion_per_million: 0.9 } as Record<string, number> },
      { id: 'flux', kind: 'image', providers: 1, pricing: { prompt_per_million: 0, completion_per_million: 20, per_image: 0.02 } as Record<string, number>, holder_price: { nodes: 1, best_off: 1000 } },
      { id: 'voice', kind: 'speech', providers: 1, pricing: { prompt_per_million: 8, completion_per_million: 0, per_million_characters: 2 } as Record<string, number>, holder_price: { nodes: 1, best_off: 0 } },
    ];
    const lowest = new Map([['gemma', { input: 130_000, output: 260_000 }], ['flux', { input: 0, output: 18_000_000 }], ['voice', { input: 7_200_000, output: 0 }]]);
    const wide = holderOnlyModelRows(data, lowest);
    assert.equal(wide.of, 4);
    assert.deepEqual(wide.rows.map((r) => r.id), ['gemma', 'flux']);
    assert.deepEqual(wide.rows[0], { id: 'gemma', providers: 2, pricing: { prompt_per_million: 0.13, completion_per_million: 0.26 }, holder_price: { nodes: 2, best_off: 3500 } });
    assert.deepEqual(wide.rows[1].pricing, { prompt_per_million: 0, completion_per_million: 18, per_image: 0.018 });
    assert.deepEqual(holderOnlyModelRows([data[1]], lowest), { rows: [], of: 1 });
  });
  it('the models tool of orrery mcp says so on its first line', async () => {
    const { holderOnlyModelsHead } = await import('../src/mcp.ts');
    assert.equal(holderOnlyModelsHead(2, 12), "this router asks only the nodes that give this wallet its $OREY holder price (--holder-only): 2 of the network's 12 models have one for it, priced at it:");
    assert.equal(holderOnlyModelsHead(1, 1), "this router asks only the nodes that give this wallet its $OREY holder price (--holder-only): 1 of the network's 1 model has one for it, priced at it:");
    assert.equal(holderOnlyModelsHead(0, 12), "this router asks only the nodes that give this wallet its $OREY holder price (--holder-only), and none of the network's 12 models has one for it yet, so every request is refused");
  });
});

describe('the answers asked for with :holder, in the spend tally', () => {
  it('counts them and adds up what the holder price took off them', async () => {
    const { holderAskedSpend, holderAskedLine } = await import('../src/spend.ts');
    const now = 1_000_000_000;
    const base = { model: 'gemma-3-27b-early', provider: 'p', providerName: 'Beacon Lanes', inputTokens: 10, outputTokens: 5, cost: '0.000390' };
    const trips = [
      { ...base, at: now - 1_000, holderAsked: true, off: 3500, saved: '0.000210' },
      { ...base, at: now - 2_000, holderAsked: true, off: 3500, saved: '0.000210' },
      { ...base, at: now - 3_000, off: 3500, saved: '0.000210' },
      { ...base, at: now - 90_000_000, holderAsked: true, off: 3500, saved: '0.000210' },
    ];
    const a = holderAskedSpend(trips as never, 86_400_000, now);
    assert.equal(a.answers, 2);
    assert.equal(holderAskedLine(a), '2 of these answers were asked for with :holder, so only nodes at your $OREY holder price could take them: $0.000420 off.');
    assert.equal(holderAskedLine(holderAskedSpend(trips.slice(0, 1) as never, 86_400_000, now)), 'One of these answers was asked for with :holder, so only nodes at your $OREY holder price could take it: $0.000210 off.');
    assert.equal(holderAskedLine({ answers: 0, units: 0n }), '');
  });
});

describe('a node on the answers its holder price won', () => {
  it('says how many went to routers that asked only nodes at their holder price', async () => {
    const { holderAskedNodeLine } = await import('../src/spend.ts');
    assert.equal(holderAskedNodeLine(1), "One of these answers went to a router that asked only nodes giving it its $OREY holder price: without this node's holder price, it would not have been asked.");
    assert.equal(holderAskedNodeLine(3), "3 of these answers went to routers that asked only nodes giving them their $OREY holder price: without this node's holder price, it would not have been asked.");
    assert.equal(holderAskedNodeLine(0), '');
  });
});

describe('the ask tool says when a node kept this wallet’s place between steps', () => {
  it('says the place is kept for the next step, and that the next step went straight back in', async () => {
    const { holderAnswerText } = await import('../src/mcp.ts');
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-place-held': '10' })), ' at your $OREY holder price (−35%), with its place kept 10 s for the next step');
    assert.equal(holderAnswerText(h({ 'x-orrery-holder-off': '3500', 'x-orrery-place-resumed': '1', 'x-orrery-ahead': '1' })), ' at your $OREY holder price (−35%), straight back into the place this node kept for it since the last step, ahead of 1 in line at a busy node');
    assert.equal(holderAnswerText(h({ 'x-orrery-place-held': 'x', 'x-orrery-place-resumed': '0' })), '');
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ANSWER_CAP_UNITS, askable, askNewcomerFirst, isNewcomer, NEWCOMER_DAYS, newcomerHeaders, newcomerModels, HEARD_FOR_MS, newcomersToAsk, OWN_PRICE_UNDER, pickNewcomer, ROUND_MS } from '../../web/src/lib/newcomers.ts';

// The /try page asks a node in its first week on the network first, so a node that joins is asked, and paid for each
// answer, from its first day. When no new node serves the model, or the one asked does not answer, the rest of the
// network answers as before.
const day = 86_400_000;
const now = Date.UTC(2026, 11, 22, 2, 0, 0);
const price = { input: 120_000, output: 300_000 };
const listed = (address: string, daysAgo: number, offer: { price: { input: number; output: number }; kind?: string; holdersOnly?: boolean } = { price }) => ({ offer, entry: { address, account: { registeredAt: BigInt(Math.floor((now - daysAgo * day) / 1000)) } } });
const route = readFileSync(new URL('../../web/src/app/api/try/route.ts', import.meta.url), 'utf8');

describe('/try asks a node in its first week first', () => {
  it('counts a node as new for its first seven days on chain, from the listing\u2019s registeredAt in seconds', () => {
    assert.equal(NEWCOMER_DAYS, 7);
    assert.equal(isNewcomer(BigInt(Math.floor((now - 2 * day) / 1000)), now), true);
    assert.equal(isNewcomer(BigInt(Math.floor((now - 6.9 * day) / 1000)), now), true);
    assert.equal(isNewcomer(BigInt(Math.floor((now - 7 * day) / 1000)), now), false);
    assert.equal(isNewcomer(BigInt(Math.floor((now - 40 * day) / 1000)), now), false);
    assert.equal(isNewcomer(0n, now), false);
    assert.equal(isNewcomer(BigInt(Math.floor((now + 30_000) / 1000)), now), true);
  });

  it('asks the new node the demo has asked least, then the newest, and never an old one or one cooling down', () => {
    const offers = [listed('SeedOld1111', 40), listed('NewA2222', 3), listed('NewB3333', 1), listed('NewC4444', 5)];
    assert.equal(pickNewcomer(offers, [], now), 'NewB3333');
    const trips = [{ provider: 'NewB3333' }, { provider: 'NewA2222' }, { provider: 'SeedOld1111' }, { provider: 'NewB3333' }];
    assert.equal(pickNewcomer(offers, trips, now), 'NewC4444');
    assert.equal(pickNewcomer(offers, [...trips, { provider: 'NewC4444' }], now), 'NewA2222');
    assert.equal(pickNewcomer(offers, [], now, (a) => (a === 'NewB3333' ? now + 5_000 : 0)), 'NewA2222');
    assert.equal(pickNewcomer([listed('SeedOld1111', 40)], [], now), null);
    assert.equal(pickNewcomer([], [], now), null);
  });

  it('passes over a new node that has stopped answering the router\u2019s health checks, however little it has been asked', () => {
    const dark = { offer: { price }, entry: { ...listed('NewDark5555', 2).entry, unansweredAt: now - 60_000 } };
    const offers = [listed('NewA2222', 3), dark, listed('NewB3333', 1)];
    const trips = [{ provider: 'NewA2222' }, { provider: 'NewB3333' }, { provider: 'NewB3333' }];
    assert.equal(pickNewcomer(offers, trips, now), 'NewA2222');
    assert.equal(pickNewcomer([dark], [], now), null);
    assert.equal(pickNewcomer([{ offer: { price }, entry: { ...dark.entry, unansweredAt: undefined } }], [], now), 'NewDark5555');
  });

  it('never asks a new node first at a price that would spend the demo\u2019s day on it, or for a model it cannot chat with', () => {
    const steep = listed('NewSteep66', 1, { price: { input: 1_000_000, output: 50_000_000 } });
    assert.equal(pickNewcomer([steep], [], now), null);
    assert.equal(pickNewcomer([steep, listed('NewA2222', 3)], [{ provider: 'NewA2222' }], now), 'NewA2222');
    assert.equal(askable({ price: { input: 0, output: Math.floor((ANSWER_CAP_UNITS * 1_000_000) / 600) } }), true);
    assert.equal(askable({ price: { input: 0, output: Math.ceil((ANSWER_CAP_UNITS * 1_000_000) / 600) + 1 } }), false);
    assert.equal(askable({ price: { input: 10_000, output: 0 } }), false);
    assert.equal(askable({ price, kind: 'image' }), false);
    assert.equal(askable({ price, holdersOnly: true }), false);
  });

  const serving = (address: string, daysAgo: number, models: { id: string; price?: { input: number; output: number } }[]) => ({ ...listed(address, daysAgo).entry, manifest: { models: models.map((m) => ({ price, ...m })) } });

  it('lists the models only new nodes serve, the most served first, and none from an old or unanswering node, or one whose model server is down', () => {
    const nodes = [serving('NewA2222', 3, [{ id: 'llama-3.3-70b' }, { id: 'gemma3-4b' }]), serving('NewB3333', 1, [{ id: 'qwen3-8b' }, { id: 'gemma3-4b' }, { id: 'steep', price: { input: 0, output: 9_000_000 } }]),
      serving('SeedOld1111', 40, [{ id: 'old-model' }]), { ...serving('NewDark5555', 2, [{ id: 'dark-model' }]), unansweredAt: now }, { ...serving('NewIdle7777', 2, [{ id: 'idle-model' }]), upstream: 'down' as const }];
    assert.deepEqual(newcomerModels(nodes, ['llama-3.3-70b'], now), ['gemma3-4b', 'qwen3-8b']);
    assert.deepEqual(newcomerModels(nodes, ['llama-3.3-70b'], now, 1), ['gemma3-4b']);
    // A program that names a model goes on getting it once the node's first week is over, if the node is not one of ours.
    const others = [...nodes, serving('EarlyBird44', 18, [{ id: 'muse', price: { input: 600_000, output: 2_000_000 } }]), { ...serving('EarlyDark55', 18, [{ id: 'dark' }]), unansweredAt: now }];
    assert.deepEqual(newcomerModels(others, ['llama-3.3-70b'], now, undefined, (a) => !a.startsWith('Seed')), ['gemma3-4b', 'muse', 'qwen3-8b']);
  });

  it('asks each new node it has not heard from this round, with the cheapest model it serves', () => {
    const nodes = [serving('NewA2222', 3, [{ id: 'big' }, { id: 'small', price: { input: 20_000, output: 40_000 } }]), serving('NewB3333', 1, [{ id: 'big' }]), serving('SeedOld1111', 40, [{ id: 'big' }])];
    const trips = [{ provider: 'NewB3333', at: now - 1_000 }, { provider: 'NewA2222', at: now - 90_000 }];
    assert.deepEqual(newcomersToAsk(nodes, trips, now, now - 60_000), [{ address: 'NewA2222', model: 'small' }]);
    assert.deepEqual(newcomersToAsk(nodes, trips, now, now - 120_000), []);
  });

  it('asks nodes past their first week too when it is told to, unless they are down or were heard from this round', () => {
    const nodes = [serving('SeedOld1111', 40, [{ id: 'big' }]), serving('EarlyBird44', 18, [{ id: 'muse' }]), { ...serving('EarlyDark55', 18, [{ id: 'muse' }]), unansweredAt: now }];
    const early = (a: string) => a.startsWith('Early');
    assert.deepEqual(newcomersToAsk(nodes, [], now, now - 60_000), []);
    assert.deepEqual(newcomersToAsk(nodes, [], now, now - 60_000, early), [{ address: 'EarlyBird44', model: 'muse' }]);
    assert.deepEqual(newcomersToAsk(nodes, [{ provider: 'EarlyBird44', at: now - 1_000 }], now, now - 60_000, early), []);
  });

  it('puts its own short question to a node whose price a visitor\u2019s longer one would not fit, up to the price the page names', () => {
    const muse = { id: 'muse', price: { input: 600_000, output: 2_000_000 } };
    assert.equal(askable(muse), false);
    assert.deepEqual(newcomersToAsk([serving('EarlyMac666', 18, [muse])], [], now, now - 60_000, () => true), [{ address: 'EarlyMac666', model: 'muse' }]);
    const at = (dollars: number) => serving('NewA2222', 1, [{ id: 'm', price: { input: dollars * 1_000_000, output: dollars * 1_000_000 } }]);
    assert.equal(OWN_PRICE_UNDER, 4);
    assert.equal(newcomersToAsk([at(OWN_PRICE_UNDER)], [], now, now - 60_000).length, 1);
    assert.equal(newcomersToAsk([at(OWN_PRICE_UNDER + 0.1)], [], now, now - 60_000).length, 0);
  });

  it('goes round every hour: back to a node that has not answered at the next round, and to one that has six hours on', () => {
    const nodes = [serving('NewA2222', 3, [{ id: 'm' }]), serving('NewB3333', 1, [{ id: 'm' }])];
    const said = [{ provider: 'NewA2222', at: now + 20_000 }];
    const round = (k: number) => newcomersToAsk(nodes, said, now + k * ROUND_MS, now + k * ROUND_MS - HEARD_FOR_MS).map((n) => n.address);
    assert.deepEqual([1, 5, 6].map(round), [['NewB3333'], ['NewB3333'], ['NewA2222', 'NewB3333']]);
  });

  it('keeps that one request to the node with no wait and within the cap, and adds nothing when there is none', () => {
    assert.deepEqual(newcomerHeaders('NewB3333'), { 'x-orrery-provider': 'NewB3333', 'x-orrery-patience': '0', 'x-orrery-max-cost': '0.001' });
    assert.deepEqual(newcomerHeaders(null), {});
  });

  it('goes to the rest of the network when the new node does not answer, and asks once when there is no new node', async () => {
    const calls: Record<string, string>[] = [];
    const answers = [new Response('{}', { status: 502 }), new Response('{"ok":1}', { status: 200 })];
    const fell = await askNewcomerFirst(async (h) => { calls.push(h); return answers.shift()!; }, 'NewB3333');
    assert.equal(fell.fellBack, true);
    assert.equal(fell.r.status, 200);
    assert.deepEqual(calls, [newcomerHeaders('NewB3333'), {}]);
    const cut = await askNewcomerFirst(async (h) => { if (h['x-orrery-provider']) throw new Error('timed out'); return new Response('{}', { status: 200 }); }, 'NewB3333');
    assert.deepEqual([cut.fellBack, cut.r.status], [true, 200]);
    const asked: Record<string, string>[] = [];
    const ok = await askNewcomerFirst(async (h) => { asked.push(h); return new Response('{}', { status: 200 }); }, 'NewA2222');
    assert.equal(ok.fellBack, false);
    assert.equal(asked.length, 1);
    const none: Record<string, string>[] = [];
    await askNewcomerFirst(async (h) => { none.push(h); return new Response('{}', { status: 200 }); }, null);
    assert.deepEqual(none, [{}]);
  });

  it('is how the /try route asks: the pick from the demo router\u2019s own list, trips and cool-downs, then the network', () => {
    assert.match(route, /import \{ askNewcomerFirst, cappedHeaders, pickNewcomer \} from '@\/lib\/newcomers';/);
    assert.match(route, /import \{ askableModels, offered, theirModels \} from '@\/lib\/askable';/);
    assert.match(route, /const fresh = pickNewcomer\(d\.registry\.offers\(model\), d\.router\.trips, Date\.now\(\), \(a\) => d\.router\.stats\.all\(\)\.get\(a\)\?\.cooldownUntil \?\? 0\);/);
    assert.match(route, /let \{ r \} = await askNewcomerFirst\(ask, fresh\);/);
    assert.match(route, /'x-orrery-patience': '30', \.\.\.\(own \? \{\} : cappedHeaders\(\)\), \.\.\.first \}/);
    assert.ok(route.indexOf('const fresh = pickNewcomer(') < route.indexOf('let j = '), 'the new node is asked before the answer is read');
  });
});

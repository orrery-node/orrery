import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tripNewcomerCap } from '../src/router/console.ts';
import { newcomerAnswerText } from '../src/mcp.ts';
import { inFirstDays, mayOpenToNewcomer, newcomerFirst, newcomersFrom, newcomersLine, NEWCOMER_EVERY, opensConversation } from '../src/router/newcomers.ts';
import { rank, reputation, Stats, type Candidate, type Observed } from '../src/router/policy.ts';
import type { ModelOffer } from '../src/manifest.ts';
import type { ProviderEntry } from '../src/router/registry.ts';

const now = Date.now();
const offerAt = (address: string, daysAgo: number, input: number, more: Partial<ProviderEntry> = {}, settled = 0n) => ({
  entry: { address, account: { bonded: 0n, settled, redeems: settled ? 10n : 0n, registeredAt: BigInt(Math.floor((now - daysAgo * 86_400_000) / 1000)) }, manifest: null, problem: null, checkedAt: 0, tee: null, ...more } as unknown as ProviderEntry,
  offer: { id: 'm', context: 8_000, maxOutput: 1_000, price: { input, output: input * 2 } } as unknown as ModelOffer,
});
const old = offerAt('Old', 30, 200_000, {}, 500_000n);
const ranked = (offers: ReturnType<typeof offerAt>[], stats = new Stats()) => rank(offers, 'auto', 1_000, 500, stats, 0);
const pick = (fresh: ReturnType<typeof offerAt>[], first: Candidate, o: { seen?: (a: string) => Partial<Observed>; hasChannel?: (a: string) => boolean; mayOpen?: boolean } = {}) =>
  newcomerFirst(ranked(fresh), first, { now, seen: (a) => ({ ttftMs: null, ok: 0, fail: 0, cooldownUntil: 0, ...o.seen?.(a) }), hasChannel: o.hasChannel ?? (() => false), mayOpen: o.mayOpen ?? true })?.entry.address ?? null;
const first = ranked([old])[0];

describe('the share of new conversations for nodes in their first week', () => {
  it('is needed: the auto route never picks a node that has just listed while an older one serves the model, however cheap, and does once it has answered', () => {
    const fresh = offerAt('New', 0, 50_000), stats = new Stats();
    assert.ok(reputation(fresh.entry, stats.get('New'), 0n) < 0.2);
    assert.deepEqual(rank([old, fresh], 'auto', 1_000, 500, stats, 0.2).map((c) => c.entry.address), ['Old']);
    stats.ok('New', 400);
    assert.deepEqual(rank([old, fresh], 'auto', 1_000, 500, stats, 0.2).map((c) => c.entry.address), ['New', 'Old']);
  });

  it('goes to a new node that costs no more than the pick, the one asked least, then the cheapest, then the newest', () => {
    assert.equal(pick([offerAt('A', 3, 200_000)], first), 'A', 'the same price will do');
    assert.equal(pick([offerAt('A', 3, 200_001)], first), null, 'a dearer one will not');
    assert.equal(pick([offerAt('A', 3, 100_000), offerAt('B', 1, 150_000)], first), 'A', 'the cheaper of two');
    assert.equal(pick([offerAt('A', 3, 100_000), offerAt('B', 1, 150_000)], first, { seen: (a) => ({ ok: a === 'A' ? 2 : 0 }) }), 'B', 'the one asked less');
    assert.equal(pick([offerAt('A', 3, 100_000), offerAt('B', 1, 100_000)], first), 'B', 'the newer');
    assert.equal(pick([offerAt('A', 8, 100_000)], first), null, 'its first week is over');
  });

  it('passes over a node that is down, cooling down, or has failed this router more than it answered', () => {
    assert.equal(pick([offerAt('A', 1, 100_000, { unansweredAt: now })], first), null);
    assert.equal(pick([offerAt('A', 1, 100_000, { upstream: 'down' })], first), null);
    assert.equal(pick([offerAt('A', 1, 100_000, { problem: 'the price list does not match its hash' })], first), null);
    assert.equal(pick([offerAt('A', 1, 100_000)], first, { seen: () => ({ cooldownUntil: now + 60_000 }) }), null);
    assert.equal(pick([offerAt('A', 1, 100_000)], first, { seen: () => ({ ok: 1, fail: 2 }) }), null);
    assert.equal(pick([offerAt('A', 1, 100_000)], first, { seen: () => ({ ok: 2, fail: 1 }) }), 'A');
  });

  it('adds nothing when the route already picked a new node, or picked none', () => {
    assert.equal(pick([offerAt('A', 1, 100_000), offerAt('B', 1, 100_000)], ranked([offerAt('C', 2, 200_000)])[0]), null);
    assert.equal(newcomerFirst(ranked([offerAt('A', 1, 1)]), undefined, { now, seen: () => new Stats().get('A'), hasChannel: () => true, mayOpen: true }), null);
  });

  it('opens at most one channel a day to new nodes, and uses the ones it has', () => {
    const channels = [{ provider: 'A', openedAt: now - 3_600_000 }, { provider: 'Old', openedAt: now - 60_000 }];
    const isNew = (a: string) => a !== 'Old';
    assert.equal(mayOpenToNewcomer(channels, isNew, now), false);
    assert.equal(mayOpenToNewcomer([channels[1]], isNew, now), true, 'a channel to an older node does not count');
    assert.equal(mayOpenToNewcomer(channels, isNew, now + 86_400_000), true, 'nor one from yesterday');
    const two = [offerAt('A', 3, 100_000), offerAt('B', 1, 100_000)];
    assert.equal(pick(two, first, { mayOpen: false }), null);
    assert.equal(pick(two, first, { mayOpen: false, hasChannel: (a) => a === 'A' }), 'A');
  });

  it('is for messages that open a conversation', () => {
    assert.equal(opensConversation([{ role: 'system', content: 's' }, { role: 'user', content: 'q' }]), true);
    assert.equal(opensConversation([{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'and?' }]), false);
    assert.equal(opensConversation([{ role: 'user', content: 'q' }, { role: 'tool', content: '{}' }]), false);
    assert.equal(opensConversation([]), false);
    assert.equal(opensConversation(undefined), false);
  });

  it('counts a node as new for seven days from its listing on chain', () => {
    assert.equal(inFirstDays(offerAt('A', 6.9, 1).entry, now), true);
    assert.equal(inFirstDays(offerAt('A', 7.1, 1).entry, now), false);
    assert.equal(inFirstDays(offerAt('A', -0.001, 1).entry, now), true, 'the chain clock a little ahead');
    assert.equal(inFirstDays(offerAt('A', 0.5, 1).entry, now, 0.25), false);
  });

  it('reads --newcomers, and says what it comes to', () => {
    assert.equal(newcomersFrom(undefined), NEWCOMER_EVERY);
    assert.equal(newcomersFrom('0'), 0);
    assert.equal(newcomersFrom('25'), 25);
    for (const bad of ['-1', '0.5', 'some']) assert.throws(() => newcomersFrom(bad), /--newcomers is a whole number/);
    assert.equal(newcomersLine(10), 'new nodes: one new conversation in 10 goes first to a node in its first week that costs no more than the route\'s pick (--newcomers 0 turns it off)');
    assert.equal(newcomersLine(1), 'new nodes: every new conversation goes first to a node in its first week that costs no more than the route\'s pick (--newcomers 0 turns it off)');
    assert.equal(newcomersLine(0), 'new nodes: no share kept for them (--newcomers 0)');
  });

  it('is said on the router console and by the ask tool', () => {
    assert.equal(tripNewcomerCap({ newcomer: true }), ' <span class=cap>asked first in its first week</span>');
    assert.equal(tripNewcomerCap({}), '');
    const h = (v: string | null) => ({ get: (n: string) => (n === 'x-orrery-newcomer' ? v : null) });
    assert.equal(newcomerAnswerText(h('1')), ', from a node asked first in its first week on the network');
    assert.equal(newcomerAnswerText(h(null)), '');
  });
});

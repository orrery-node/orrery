// The share of new conversations that go first to a node in its first week. A node that has just listed has settled
// nothing and no router has asked it, so it stands at 0.15 and the auto route's floor is 0.2: while any older node
// serves the model, it is never picked, never earns, and never comes to stand higher. One new conversation in ten is
// asked of such a node first, when it costs no more than the node the route picked. One good answer lifts it over the
// floor for that router, and from there it is ranked on price and speed like the rest.
import type { Candidate, Observed, Route } from './policy.ts';
import type { ProviderEntry } from './registry.ts';

export const NEWCOMER_DAYS = 7;
/** One new conversation in this many. 0 turns the share off. */
export const NEWCOMER_EVERY = 10;
/** The routes with a share for new nodes: the ones that weigh price. speed, reputation, near and burn each ask for
 * something a new node cannot show yet. */
export const NEWCOMER_ROUTES: readonly Route[] = ['auto', 'price', 'privacy'];
/** A channel locks a deposit until it is closed, so a router opens at most this many a day to nodes in their first week. */
export const NEWCOMER_CHANNELS_A_DAY = 1;
/** What such a channel holds, unless the router's own deposit is smaller: $0.50, in base units of USDC. It is topped up
 * like any other once the node has earned most of it. */
export const NEWCOMER_DEPOSIT = 500_000n;
const DAY_MS = 86_400_000;

/** Whether a node listed within the last `days` at nowMs. The chain's clock can run a little ahead of this computer's. */
export function inFirstDays(e: Pick<ProviderEntry, 'account'>, nowMs: number, days = NEWCOMER_DAYS): boolean {
  const at = Number(e.account.registeredAt) * 1000;
  return at > 0 && nowMs - at < days * DAY_MS;
}

/** Whether these messages open a conversation: nothing in them was answered before, so no node holds any of it. */
export function opensConversation(messages: unknown): boolean {
  return Array.isArray(messages) && messages.length > 0 && !messages.some((m) => ['assistant', 'tool', 'function'].includes((m as { role?: unknown } | null)?.role as string));
}

/** The node in its first days to ask ahead of `first`, the one the route picked; null when there is none. It costs no
 * more than `first`, answers the health checks with its model server up, is not cooling down and has not failed this
 * router more often than it answered. Of those, the one this router has asked least, then the cheapest, then the newest.
 * A node with no open channel counts only while `mayOpen`. When the route's own pick is in its first days there is
 * nothing to add. */
export function newcomerFirst<C extends Candidate>(fresh: readonly C[], first: Candidate | undefined, o: { now: number; days?: number; seen: (address: string) => Observed; hasChannel: (address: string) => boolean; mayOpen: boolean }): C | null {
  if (!first || inFirstDays(first.entry, o.now, o.days)) return null;
  const asked = (c: C) => { const s = o.seen(c.entry.address); return s.ok + s.fail; };
  const able = fresh.filter((c) => {
    const e = c.entry, s = o.seen(e.address);
    return inFirstDays(e, o.now, o.days) && e.address !== first.entry.address && c.expected <= first.expected && !e.problem && !e.unansweredAt && e.upstream !== 'down' && s.cooldownUntil <= o.now && s.fail <= s.ok && (o.mayOpen || o.hasChannel(e.address));
  });
  able.sort((a, b) => asked(a) - asked(b) || (a.expected === b.expected ? 0 : a.expected < b.expected ? -1 : 1) || Number(b.entry.account.registeredAt - a.entry.account.registeredAt) || (a.entry.address < b.entry.address ? -1 : 1));
  return able[0] ?? null;
}

/** Whether a router may open one more channel to a node in its first days today, from the channels it holds. */
export function mayOpenToNewcomer(channels: readonly { provider: string; openedAt: number }[], isNew: (address: string) => boolean, now: number, aDay = NEWCOMER_CHANNELS_A_DAY): boolean {
  return channels.filter((c) => now - c.openedAt < DAY_MS && isNew(c.provider)).length < aDay;
}

/** The share as `orrery router --newcomers <n>` gives it: a whole number, 0 for none. */
export function newcomersFrom(s: string | undefined): number {
  if (s === undefined || s === '') return NEWCOMER_EVERY;
  if (!/^\d{1,6}$/.test(s.trim())) throw new Error(`--newcomers is a whole number: one new conversation in that many goes first to a node in its first week (${NEWCOMER_EVERY} unless you say otherwise, 0 for none), not ${s}`);
  return Number(s.trim());
}

/** The router's start line and orrery status, on the share. */
export function newcomersLine(every: number): string {
  if (every <= 0) return 'new nodes: no share kept for them (--newcomers 0)';
  return `new nodes: ${every === 1 ? 'every new conversation' : `one new conversation in ${every}`} goes first to a node in its first week that costs no more than the route's pick (--newcomers 0 turns it off)`;
}

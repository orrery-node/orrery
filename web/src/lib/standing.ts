// Where one node stands, for whoever runs it: whether the network reaches it, and what the Genesis pool has for it. Made
// from the rows /run already has, so asking about a node reads nothing more.
import type { Away } from './notnow.ts';
import { GENESIS_WEEK, nextShare, place, poolNow, type GenesisRow } from './genesis-rows.ts';

export type Standing = {
  name: string;
  /** `closed`: its operator took it off the network. */
  state: 'on' | 'off' | 'closed';
  /** When it was last asked, in ms; null when nobody has asked yet. */
  checkedAt: number | null;
  /** It is asked twice a minute, and since when it does not answer. */
  often?: true;
  offSince?: number;
  /** It is on, and the model server behind it turns questions away: with which of its models, whether that is all of them,
   * and since when. */
  turned?: { models: string[]; all: boolean; since: number; /** The node said itself that it is not there. */ down?: true };
  /** The Genesis pool: in or not, what is left to do, and what one share is as things stand. Null for the team's nodes and
   * outside the week. */
  pool: { in: boolean; text: string; each: number | null; until: number } | null;
};

export function standing(rows: readonly GenesisRow[], address: string, tokens: number | null, nowMs: number, away: readonly Away[] = []): Standing | null {
  const r = rows.find((x) => x.address === address);
  if (!r) return null;
  const p = r.closed ? null : place(r, nowMs);
  const each = p && ((p.in ? poolNow(rows, tokens, nowMs) : nextShare(rows, tokens, nowMs))?.each ?? null);
  const state = r.closed ? 'closed' : r.live ? 'on' : 'off', gone = state === 'on' ? away.filter((a) => r.models.includes(a.model)) : [];
  return {
    name: r.name,
    state,
    checkedAt: r.checkedAt ?? null,
    ...(r.often ? { often: true as const } : {}),
    ...(state === 'off' && r.offSince ? { offSince: r.offSince } : {}),
    ...(gone.length ? { turned: { models: gone.map((a) => a.model), all: r.models.every((m) => gone.some((a) => a.model === m)), since: Math.min(...gone.map((a) => a.since)), ...(gone.every((a) => a.down) ? { down: true as const } : {}) } } : {}),
    pool: p && { in: p.in, text: p.text, each, until: GENESIS_WEEK.to },
  };
}

/** What an uptime monitor is told: 200 while the node is on, 503 while it is off or its model server turns every question
 * away, 410 once its operator took it off the
 * network, 404 when no such node is listed. A list that could not be read says nothing about the node, so that is a 200
 * without an answer and wakes nobody. */
export function monitorAnswer(s: Standing | null, checked: boolean): { status: number; body: Record<string, unknown> } {
  if (!checked) return { status: 200, body: { on: null, text: 'the list of nodes could not be read just now' } };
  if (!s) return { status: 404, body: { on: false, text: 'no node is listed at this address' } };
  return {
    status: s.state === 'on' ? (s.turned?.all ? 503 : 200) : s.state === 'off' ? 503 : 410,
    body: {
      name: s.name,
      on: s.state === 'on',
      checkedAt: s.checkedAt ? new Date(s.checkedAt).toISOString() : null,
      ...(s.turned ? { turnedAway: { models: s.turned.models, all: s.turned.all, since: new Date(s.turned.since).toISOString() } } : {}),
      ...(s.pool ? { genesis: { in: s.pool.in, orey: s.pool.each === null ? null : Math.floor(s.pool.each), until: new Date(s.pool.until).toISOString() } } : {}),
    },
  };
}

// The list of nodes is read from Solana once an hour. The site's own router asks each of them twice a minute whether it is
// there, and one that was off whether it is back. What the pages say about a node is the later of the two, so its operator
// is not shown an hour-old "on". Nothing is asked here: both are in memory already.
import type { Away } from './notnow.ts';
import type { RegEntry } from './genesis-rows.ts';

/** What the router keeps of a node besides its account. */
export type Looked = Omit<RegEntry, 'account'>;

const last = (e: Looked): number => Math.max(e.askedAt ?? 0, e.checkedAt ?? 0);

/** Each node as whoever asked it last found it. Its account stays the one from the list. */
export function asSeen<T extends RegEntry>(entries: readonly T[], router: ReadonlyMap<string, Looked> | null | undefined): T[] {
  return entries.map((e) => {
    const r = router?.get(e.address);
    if (!r || last(r) <= last(e)) return e;
    // A node that is off has no price list to show; the last one it had still says what it is called.
    return { ...e, manifest: r.manifest ?? e.manifest, problem: r.problem ?? null, unansweredAt: r.unansweredAt, upstream: r.upstream, downAt: r.downAt, askedAt: last(r), often: true };
  });
}

/** The models a node lists and gives no answer with: all of them while it says itself that the model server behind it is
 * not there, and otherwise the ones that server turned the site's own question away for (lib/notnow). */
export function notAnswering(e: RegEntry, turned: readonly Away[]): Away[] {
  if (e.upstream !== 'down' || e.unansweredAt || e.problem || !e.manifest) return [...turned];
  const since = e.downAt ?? last(e);
  return (e.manifest.models ?? []).map((m) => ({ model: m.id, since, down: true as const }));
}

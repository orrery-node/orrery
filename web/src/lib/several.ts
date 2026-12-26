// One question to several models at once: which ones the page begins with, and how each is asked.
// Every one of them is a question of its own, sealed in the browser to the computer that serves that model.
import { askSealed } from './asksealed.ts';
import type { BoardRow } from './board.ts';
import type { LiveEvent } from './live.ts';
import { MOST } from './sets.ts';


export type Choice = { model: string; /** Who serves it: a computer's name, or how many. */ by: string };

/** Every model that can be asked here, and the ones the page begins with: one for each computer, other people's before
 * ours and the quickest first, with the model it last answered with when there is one. More of the others fill it up. */
export function choices(rows: readonly BoardRow[], asks: readonly string[], last: Readonly<Record<string, string>> = {}): { all: Choice[]; first: string[] } {
  const live = rows.filter((r) => r.live), can = (r: BoardRow) => r.models.filter((m) => m.output > 0 && asks.includes(m.id)).sort((a, b) => a.output - b.output || a.input - b.input);
  const all = asks.flatMap((model): Choice[] => {
    const at = live.filter((r) => can(r).some((m) => m.id === model));
    return at.length ? [{ model, by: at.length === 1 ? at[0].name : `${at.length} computers` }] : [];
  });
  const first: string[] = [], ms = (r: BoardRow) => r.firstWordMs ?? Infinity;
  for (const r of [...live].sort((a, b) => Number(a.team) - Number(b.team) || (ms(a) === ms(b) ? 0 : ms(a) - ms(b)))) {
    const own = can(r).map((m) => m.id).filter((id) => !first.includes(id)), pick = own.includes(last[r.address]) ? last[r.address] : own[0];
    if (pick && first.length < MOST) first.push(pick);
  }
  for (const c of all) if (first.length < MOST && !first.includes(c.model)) first.push(c.model);
  return { all: [...first.map((id) => all.find((c) => c.model === id)!), ...all.filter((c) => !first.includes(c.model))], first };
}

type Fetch = Parameters<typeof askSealed>[3];

/** Asks them all, each in a box of its own, and tells `on` what happens at which. One that does not answer says why and
 * leaves the others alone. */
export function askSeveral(question: string, models: readonly string[], on: (model: string, e: LiveEvent) => void, get: Fetch, set: string = crypto.randomUUID()): Promise<{ model: string; error: string | null }[]> {
  const together: Fetch = (url, init) => {
    const body = JSON.parse(init.body) as Record<string, unknown>;
    return get(url, 'sealed' in body ? { ...init, body: JSON.stringify({ ...body, set }) } : init);
  };
  return Promise.all([...new Set(models)].slice(0, MOST).map(async (model) => {
    try {
      await askSealed(question, model, (e) => on(model, e), together);
      return { model, error: null };
    } catch (e) {
      return { model, error: e instanceof TypeError ? 'The request did not reach the site. Try again in a moment.' : (e as Error).message };
    }
  }));
}

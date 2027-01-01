// The side of a command that has one paper, folder or batch and wants nobody to have all of it: what goes on each piece,
// and what the router says afterwards about who was sent how much. The choosing is the router's (router/scatter.ts).
import { jobName, scatterHeader, scatteredLine, type Went } from './router/scatter.ts';

const at = (router: string, job: string): string => `${router.replace(/\/$/, '')}/orrery/scattered?job=${encodeURIComponent(job)}`;
export type Scattering = { /** What goes on the piece at this place, counted from 0. */ on(piece: number): Record<string, string>; /** Who was sent how much, in words, or null when nothing was sent. */ went(): Promise<{ said: string; went: Went } | null> };

/** The models a job is for, as typed after --model: with --scatter several with commas between them, any of which will do. A
 * word such as :private goes behind each. */
export const modelsOf = (typed: string, isPrivate = false): string => typed.split(/[,|]/).map((m) => m.trim()).filter(Boolean).map((m) => (isPrivate && !m.includes(':') ? `${m}:private` : m)).join(',');

/** A router that is older than this would take the pieces and give them all to one node, without a word. So it is asked
 * first, and nothing is sent through one that does not know. */
export async function scattering(router: string, pieces: number, what: string, get: typeof fetch = fetch): Promise<Scattering> {
  if (pieces < 2) throw new Error(`${what} goes in one piece, and whoever answers reads all of it, so nothing was sent. Leave --scatter out to send it like that`);
  const job = jobName();
  const first = (await get(at(router, job)).then((r) => r.json()).catch(() => null)) as { error?: { type?: string } } | null;
  if (first?.error?.type !== 'no_such_job') throw new Error('this router is older than --scatter and would send every piece to one node, so nothing was sent. Start it again from this version');
  return {
    on: (piece) => scatterHeader(job, pieces, piece + 1),
    async went() {
      const r = await get(at(router, job)).catch(() => null), w = r?.ok ? ((await r.json()) as Went) : null;
      return w?.owners.length ? { said: scatteredLine(w), went: w } : null;
    },
  };
}

// How soon this node begins to answer, for the person who runs it. A router passes a node over that has not begun in
// time, and a site that shares questions out asks the ones that begin sooner more often, so this one number decides much
// of the work a node gets. It is taken here, from a question reaching the node to the first word it sends back: the road
// between the two computers comes on top, and is not the node's to change.

export type Begins = { model: string; ms: number; of: number };

const OF = 9;
/** From here on it is worth doing something about. */
export const LONG_MS = 5_000;

/** The middle one of a model's last nine waits, for each model that has answered since the start, the longest first.
 * `recent` is newest first. The middle one: a single long prompt says little about the node. */
export function beginsOf(recent: readonly { model: string; firstMs?: number }[]): Begins[] {
  const by = new Map<string, number[]>();
  for (const r of recent) {
    if (r.firstMs === undefined) continue;
    const w = by.get(r.model) ?? [];
    if (w.length < OF) by.set(r.model, [...w, r.firstMs]);
  }
  return [...by].map(([model, w]) => ({ model, ms: [...w].sort((x, y) => x - y)[Math.floor((w.length - 1) / 2)], of: w.length })).sort((x, y) => y.ms - x.ms);
}

/** "1.5 s", "0.3 s", "12 s". */
export function secs(ms: number): string {
  return `${ms < 9_950 ? (Math.max(ms, 50) / 1000).toFixed(1) : Math.round(ms / 1000)} s`;
}

/** "10.7 s to the first word on llama3.2-3b, the middle of its last 9 answers. …": null before the first answer. */
export function beginsSentence(begins: readonly Begins[] | undefined): string | null {
  if (!begins?.length) return null;
  const all = begins.slice(0, 4).map((b) => `${secs(b.ms)} to the first word on ${b.model}${b.of > 1 ? ` (the middle of its last ${b.of} answers)` : ''}`).join(', ');
  return begins[0].ms < LONG_MS ? all : `${all}. Whoever shares questions out asks nodes that begin sooner more often: a smaller model, or one the graphics card has room for, begins sooner`;
}

/** `orrery provider status`: "  begins in             1.5 s to the first word on llama3.2-3b (the middle of its last 9 answers)". */
export function beginsLine(begins: readonly Begins[] | undefined): string | null {
  const said = beginsSentence(begins);
  return said && `  begins in             ${said}`;
}

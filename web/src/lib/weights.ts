// What a node states about a model's weights, as the price page shows it. The words are the ones routers use
// (weightsSay in orrery-node, held to it by a test), taken from the price list the page already reads, so showing them
// costs no extra read of the chain.
export type StatedWeights = { build: 'original' | 'derived'; says: string };

type Stated = { source: string; revision?: string; sha256?: string; license?: string; derivedFrom?: string; root?: string };

const isStated = (w: unknown): w is Stated => !!w && typeof w === 'object' && typeof (w as Stated).source === 'string' && (w as Stated).source.length > 0;

/** A model's weights as its node states them, or null when the node states nothing. */
export function statedWeights(w: unknown): StatedWeights | null {
  if (!isStated(w)) return null;
  const says = [
    `${w.derivedFrom ? `derived from ${w.derivedFrom}: ${w.source}` : `original: ${w.source}`}${w.revision ? ` at ${w.revision}` : ''}`,
    ...(w.sha256 ? [`sha256 ${w.sha256.slice(0, 8)}…${w.sha256.slice(-4)}`] : []),
    ...(w.root ? [`files root ${w.root.slice(0, 8)}…${w.root.slice(-4)}`] : []),
    ...(w.license ? [`${w.license} license`] : []),
  ].join(', ');
  return { build: w.derivedFrom ? 'derived' : 'original', says };
}

/** The files root a node states for a model's weights, or null when it states none. */
export function statedRoot(w: unknown): string | null {
  return isStated(w) && typeof w.root === 'string' && w.root.length > 0 ? w.root : null;
}

/** The nodes that state one files root for the model, a line for each root two or more of them state, in the words
 * `orrery quote` uses (sameFilesLines in orrery-node): they say they serve the very same weight files, and the
 * cheapest of them is named with its price for the request. Rows come cheapest first, `one` in base units. */
export function sameFilesLines(model: string, rows: { provider: string; root: string | null; one: number }[]): string[] {
  const byRoot = new Map<string, typeof rows>();
  for (const r of rows) if (r.root) byRoot.set(r.root, [...(byRoot.get(r.root) ?? []), r]);
  const names = (g: typeof rows) => (g.length === 2 ? `${g[0].provider} and ${g[1].provider}` : `${g.slice(0, -1).map((r) => r.provider).join(', ')} and ${g[g.length - 1].provider}`);
  return [...byRoot].filter(([, g]) => g.length > 1).map(([root, g]) =>
    `${names(g)} state one files root for ${model} (${root.slice(0, 8)}\u2026${root.slice(-4)}), so they say they serve the very same weight files; ${g[0].provider} is the ${g.length === 2 ? 'cheaper of the two' : `cheapest of the ${g.length}`}, $${(g[0].one / 1e6).toFixed(6)} a request.`);
}

/** Beside each of sameFilesLines, in the same order, the model name that asks only those nodes: <model>:root-<hex>,
 * the hex the first 8 of the root, longer only where another root stated for the model starts the same (the name
 * orrery router --weights-models lists). */
export function sameFilesAsks(model: string, rows: { root: string | null }[]): string[] {
  const count = new Map<string, number>();
  for (const r of rows) if (r.root) count.set(r.root, (count.get(r.root) ?? 0) + 1);
  const roots = [...count.keys()];
  return [...count].filter(([, n]) => n > 1).map(([root]) => {
    let len = 8;
    while (len < root.length && roots.some((o) => o !== root && o.startsWith(root.slice(0, len)))) len += 1;
    return `${model}:root-${root.slice(0, len)}`;
  });
}

/** One line over a model's nodes: how many state the original weights, a derived build, or nothing; null when none
 * states anything. */
export function weightsSummary(rows: { weights: StatedWeights | null }[]): string | null {
  const original = rows.filter((r) => r.weights?.build === 'original').length;
  const derived = rows.filter((r) => r.weights?.build === 'derived').length;
  const none = rows.length - original - derived;
  if (!original && !derived) return null;
  const nodes = (n: number, one: string, many: string) => `${n} node${n === 1 ? '' : 's'} ${n === 1 ? one : many}`;
  return [
    ...(original ? [nodes(original, 'states the original weights', 'state the original weights')] : []),
    ...(derived ? [nodes(derived, 'states a build derived from them', 'state a build derived from them')] : []),
    ...(none ? [nodes(none, 'states nothing', 'state nothing')] : []),
  ].join(' · ');
}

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

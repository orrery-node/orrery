// Every model a node lists, as the price page shows it, built from the registry's usable entries the way a router
// reads them. Kept apart from the page's hourly cache so the same rows can be built anywhere the registry is.
import { statedRoot, statedWeights, type StatedWeights } from './weights.ts';

export type Listing = { provider: string; address: string; model: string; input: number; output: number; cachedInput: number | null; context: number; enclave: boolean; weights: StatedWeights | null; root: string | null; /** It draws, and is paid by the picture. */ picture?: true };

export type Entry = { address: string; manifest: { name: string; models: { id: string; kind?: string; context: number; price: { input: number; output: number; cachedInput?: number }; weights?: unknown }[] } | null; tee: { verified: boolean } | null };

export function listingsOf(entries: Entry[]): Listing[] {
  return entries.flatMap((e) => (e.manifest?.models ?? []).map((m) => ({
    provider: e.manifest!.name, address: e.address, model: m.id, input: m.price.input, output: m.price.output,
    cachedInput: m.price.cachedInput ?? null, context: m.context, enclave: !!e.tee?.verified, weights: statedWeights(m.weights), root: statedRoot(m.weights), ...(m.kind === 'image' ? { picture: true as const } : {}),
  })));
}

/** What one picture costs at a listed output price: a node bills 1,000 tokens for it, whatever its size. The words that ask
 * for it are billed too, at a few millionths of a dollar. */
export const aPicture = (output: number): string => `$${Number((output / 1e9).toFixed(4)) || (output / 1e9).toFixed(6)}`;

/** The integer formula the router and the provider settle with: base units per million tokens, rounded up. */
export function requestCost(l: Pick<Listing, 'input' | 'output' | 'cachedInput'>, inTok: number, outTok: number, cachedShare: number): number {
  const cached = l.cachedInput === null ? 0 : Math.round(inTok * cachedShare);
  const raw = (inTok - cached) * l.input + cached * (l.cachedInput ?? l.input) + outTok * l.output;
  return Math.ceil(raw / 1_000_000);
}

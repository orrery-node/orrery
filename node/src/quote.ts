// `orrery quote <model>`: what a request would cost at every provider that lists the model, from the prices they
// published on chain, before anything is sent or paid. The same integer formula the router and provider settle with.
import { costOf, perMillion, usd } from './pricing.ts';
import { kindOf, weightsProblem, type ModelKind, type Weights } from './manifest.ts';
import type { ProviderEntry } from './router/registry.ts';

export type QuoteRow = { name: string; address: string; input: number; output: number; cachedInput: number | null; full: bigint; cached: bigint | null; enclave: boolean; weights: Weights | null };

export function quote(providers: ProviderEntry[], model: string, inTokens: number, outTokens: number, cachedShare: number): QuoteRow[] {
  const rows: QuoteRow[] = [];
  for (const e of providers) {
    const offer = e.manifest?.models.find((m) => m.id === model);
    if (!offer) continue;
    const p = offer.price;
    rows.push({
      name: e.manifest?.name ?? e.address.slice(0, 8),
      address: e.address,
      input: p.input,
      output: p.output,
      cachedInput: p.cachedInput ?? null,
      full: costOf(p, inTokens, outTokens),
      cached: p.cachedInput === undefined ? null : costOf(p, inTokens, outTokens, Math.round(inTokens * cachedShare)),
      enclave: !!e.tee?.verified,
      weights: offer.weights && !weightsProblem(offer.weights) ? offer.weights : null,
    });
  }
  return rows.sort((a, b) => (a.full < b.full ? -1 : a.full > b.full ? 1 : a.name.localeCompare(b.name)));
}

/** What a model is for, from its listings: the first kind other than chat that any listing says, else chat. */
export const quoteKind = (providers: ProviderEntry[], model: string): 'chat' | ModelKind =>
  providers.flatMap((e) => (e.manifest?.models ?? []).filter((m) => m.id === model)).map((m) => kindOf(m)).find((k) => k !== 'chat') ?? 'chat';

/** `saw` gives what this router saw of a node, by its address: empty when it has no record of it. `about` says what the
 * model is for when it is not chat, and for speech how many characters of text the tokens were counted from. */
export function renderQuote(model: string, inTokens: number, outTokens: number, cachedShare: number, rows: QuoteRow[], saw?: (address: string) => string, about?: { kind: 'chat' | ModelKind; chars?: number; images?: number }): string {
  if (!rows.length) return `No provider on the network lists ${model}. orrery models shows what is listed.`;
  const n = (x: number) => x.toLocaleString('en-US');
  const pct = Math.round(cachedShare * 100);
  const kind = about?.kind ?? 'chat';
  const size = kind === 'speech' && about?.chars !== undefined
    ? `${n(about.chars)} character${about.chars === 1 ? '' : 's'} of text, ${n(inTokens)} token${inTokens === 1 ? '' : 's'} in (one per 4 characters)`
    : kind === 'image' ? `${n(about?.images ?? 1)} image${(about?.images ?? 1) === 1 ? '' : 's'} (1,000 output tokens each), ${n(inTokens)} tokens of prompt`
    : kind === 'chat' ? `${n(inTokens)} tokens in, ${n(outTokens)} out` : `${n(inTokens)} tokens in`;
  const lines = [`${model} · ${kind === 'chat' ? '' : `${kind} · `}${size} · listed prices on Solana, before any holder discount`];
  const both = kind === 'chat' || kind === 'image';
  lines.push(`${'provider'.padEnd(22)}${(both ? 'in / out' : 'in').padStart(22)}${'this request'.padStart(15)}${`${pct}% cached`.padStart(15)}`);
  for (const r of rows) {
    const per = both ? `${perMillion(r.input)} / ${perMillion(r.output)}` : perMillion(r.input);
    lines.push(`${(r.enclave ? `${r.name.slice(0, 12)} ·enclave` : r.name.slice(0, 21)).padEnd(22)}${per.padStart(22)}${`$${usd(r.full)}`.padStart(15)}${(r.cached === null ? '—' : `$${usd(r.cached)}`).padStart(15)}`);
  }
  const seen = rows.flatMap((r) => { const said = saw?.(r.address) ?? ''; return said ? [`  ${r.name}  ${said}`] : []; });
  if (seen.length) lines.push('what your router saw of them:', ...seen);
  const best = rows[0];
  const thousand = best.full * 1000n;
  lines.push(`cheapest: ${best.name}, $${usd(best.full)} a request, $${usd(thousand, 2)} for a thousand like it. Nothing was sent or paid.`);
  // What keeping the prompt from the node's operator too costs: the cheapest node in an enclave this router verified.
  const sealed = rows.find((r) => r.enclave);
  if (sealed === best) lines.push(`${best.name} runs in an enclave this router verified, so :private costs the same.`);
  else if (sealed) lines.push(`with :private: ${sealed.name} runs in an enclave this router verified, $${usd(sealed.full)} a request${best.full > 0n ? ` (${(Number(sealed.full) / Number(best.full)).toFixed(1)}× the cheapest)` : ''}.`);
  lines.push(...weightsQuoteLines(model, rows), ...sameFilesLines(model, rows));
  return lines.join('\n');
}

/** The nodes that state one files root for the model, a line for each root two or more of them state: they say they
 * serve the very same weight files, so the cheapest of them is named with its price. Rows come cheapest first. */
export function sameFilesLines(model: string, rows: QuoteRow[]): string[] {
  const byRoot = new Map<string, QuoteRow[]>();
  for (const r of rows) if (r.weights?.root) byRoot.set(r.weights.root, [...(byRoot.get(r.weights.root) ?? []), r]);
  const names = (g: QuoteRow[]) => (g.length === 2 ? `${g[0].name} and ${g[1].name}` : `${g.slice(0, -1).map((r) => r.name).join(', ')} and ${g[g.length - 1].name}`);
  return [...byRoot].filter(([, g]) => g.length > 1).map(([root, g]) =>
    `${names(g)} state one files root for ${model} (${root.slice(0, 8)}\u2026${root.slice(-4)}), so they say they serve the very same weight files; ${g[0].name} is the ${g.length === 2 ? 'cheaper of the two' : `cheapest of the ${g.length}`}, $${usd(g[0].full)} a request.`);
}

/** The end of a quote where any node states the weights it serves the model from: what the cheapest node states, and
 * when that is not the original weights, what :open and :original would cost, the way :private is priced above. */
export function weightsQuoteLines(model: string, rows: QuoteRow[]): string[] {
  if (!rows.some((r) => r.weights)) return [];
  const best = rows[0];
  const says = (w: Weights) => (w.derivedFrom ? `a build derived from ${w.derivedFrom} (${w.source})` : `the original weights (${w.source})`);
  const times = (r: QuoteRow) => `$${usd(r.full)} a request${best.full > 0n ? ` (${(Number(r.full) / Number(best.full)).toFixed(1)}× the cheapest)` : ''}`;
  const original = rows.find((r) => r.weights && !r.weights.derivedFrom);
  const open = rows.find((r) => r.weights);
  if (best.weights && !best.weights.derivedFrom) return [`${best.name} states ${says(best.weights)}, so :open and :original cost the same.`];
  const lines = [best.weights ? `${best.name} states ${says(best.weights)}, so :open costs the same.` : `${best.name} states no weights for ${model}.`];
  if (!best.weights && open) lines.push(`with ${open === original ? ':open or :original' : ':open'}: ${open.name} states ${says(open.weights!)}, ${times(open)}.`);
  if (original && original !== open) lines.push(`with :original: ${original.name} states ${says(original.weights!)}, ${times(original)}.`);
  return lines;
}

/** The last line of `orrery quote` when the router running on this computer answered it: where the prices came from. */
export function routerQuoteNote(at: string): string {
  return `asked the router running at ${at}: its price lists, with nothing read from the chain (--chain reads them instead)`;
}

/** `orrery models` beside a model where this wallet gets its $OREY holder price, from the running router's list: at how
 * many nodes, and the most it takes off. Empty when none. */
/** `orrery providers` beside a node that gives the router's wallet its $OREY holder price, from the router's status. */
export function holderPriceProviderNote(off?: number): string {
  return off && off > 0 ? `your $OREY holder price here: \u2212${off / 100}%  ` : '';
}

/** The last line of `orrery providers` when the router running on this computer answered it. */
export function routerProvidersNote(at: string): string {
  return `asked the router running at ${at}: its record of every node, with nothing read from the chain and no node asked (--chain reads the chain and asks each node instead)`;
}

/** What `orrery models` says beside a model where this wallet gets no $OREY holder price: what holders get there, the
 * most any node serving it takes off and at how many (`holder_listed` in the router's list). Nothing without one. */
export function holderListedModelsNote(h?: { nodes: number; best_off: number }): string {
  if (!h || !(h.nodes > 0) || !Number.isInteger(h.best_off) || h.best_off <= 0 || h.best_off >= 10_000) return '';
  return `  \u00b7 $OREY holders: up to \u2212${h.best_off / 100}% at ${h.nodes} node${h.nodes === 1 ? '' : 's'}`;
}

/** `orrery models` and the models tool of `orrery mcp` beside a model on which nodes give $OREY holders longer answers
 * (holder_max_output in /v1/models): up to how many tokens out, at how many nodes, what everyone else gets, and whether
 * this router's wallet gets them. Nothing for a model without. */
export function holderLongerModelsNote(h?: { nodes: number; up_to: number; others: number; open_to_you: number }, sep = '  \u00b7 '): string {
  if (!h || !(h.nodes > 0) || !Number.isSafeInteger(h.up_to) || !Number.isSafeInteger(h.others) || h.up_to <= h.others) return '';
  return `${sep}$OREY holders get up to ${h.up_to.toLocaleString('en-US')} tokens out at ${h.nodes} node${h.nodes === 1 ? '' : 's'} (${h.others.toLocaleString('en-US')} for others), ${h.open_to_you > 0 ? 'your wallet gets them' : 'not your wallet yet'}`;
}

/** `orrery models` and the models tool of `orrery mcp` beside a model on which nodes take longer prompts from $OREY
 * holders (holder_context in /v1/models): up to how many tokens in, at how many nodes, what everyone else gets, and
 * whether this router's wallet can send them. Nothing for a model without. */
export function holderContextModelsNote(h?: { nodes: number; up_to: number; others: number; open_to_you: number }, sep = '  \u00b7 '): string {
  if (!h || !(h.nodes > 0) || !Number.isSafeInteger(h.up_to) || !Number.isSafeInteger(h.others) || h.up_to <= h.others) return '';
  return `${sep}$OREY holders can send prompts of up to ${h.up_to.toLocaleString('en-US')} tokens at ${h.nodes} node${h.nodes === 1 ? '' : 's'} (${h.others.toLocaleString('en-US')} for others), ${h.open_to_you > 0 ? 'your wallet can' : 'not your wallet yet'}`;
}

/** `orrery models` and the models tool of `orrery mcp` beside a model at nodes that cap requests per wallet and take more
 * from $OREY holders (holder_wallet_cap in /v1/models): up to how many a minute, at how many nodes, what everyone else
 * gets, and whether this router's wallet gets it. Nothing for a model without. */
export function holderWalletCapModelsNote(h?: { nodes: number; up_to: number; others: number; open_to_you: number }, sep = '  \u00b7 '): string {
  if (!h || !(h.nodes > 0) || !Number.isSafeInteger(h.up_to) || !Number.isSafeInteger(h.others) || h.up_to <= h.others) return '';
  return `${sep}$OREY holders can send up to ${h.up_to.toLocaleString('en-US')} requests a minute at ${h.nodes} node${h.nodes === 1 ? '' : 's'} (${h.others.toLocaleString('en-US')} for others), ${h.open_to_you > 0 ? 'your wallet can' : 'not your wallet yet'}`;
}

/** `orrery models` and the models tool of `orrery mcp` beside a model at nodes that keep every model for $OREY holders at
 * set hours of every day (holder_hours in /v1/models): the hours in UTC, at how many nodes, how many are in them now, and
 * whether this router's wallet gets in then. Nothing for a model without. */
export function holderHoursModelsNote(h?: { nodes: number; hours: { from: string; to: string }[]; in_now: number; open_to_you: number }, sep = '  \u00b7 '): string {
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  const hours = (h?.hours ?? []).filter((x) => hhmm.test(x.from) && hhmm.test(x.to));
  if (!h || !(h.nodes > 0) || !hours.length) return '';
  const now = h.in_now > 0 ? (h.nodes === 1 ? ' (in them now)' : ` (${h.in_now} in them now)`) : '';
  return `${sep}$OREY holders only ${hours.map((x) => `from ${x.from} to ${x.to}`).join(' or ')} UTC every day at ${h.nodes} node${h.nodes === 1 ? '' : 's'}${now}, ${h.open_to_you > 0 ? 'your wallet gets in' : 'not your wallet yet'}`;
}

export function holderPriceModelsNote(h?: { nodes: number; best_off: number }): string {
  return h && h.nodes > 0 && h.best_off > 0 ? `  \u00b7 your $OREY holder price at ${h.nodes} node${h.nodes === 1 ? '' : 's'}, ${h.nodes === 1 ? '' : 'up to '}\u2212${h.best_off / 100}%` : '';
}

// `orrery provider compare`: a node's price list next to every other listing of the same models on the network, so an
// operator can see where each model would rank before registering or changing prices. Reads chain listings only.
// With --private, only the listings a :private request can go to: those whose enclave this machine verified the way a
// router does, ranked as the private route ranks them, cheapest first.
import { IMAGE_TOKENS, speechTokens } from '../manifest.ts';
import { costOf, perMillion, usd } from '../pricing.ts';
import type { ProviderEntry } from '../router/registry.ts';

type Price = { input: number; output: number; cachedInput?: number };
export type CompareRow = { model: string; mine: Price; others: number; cheaper: number; lowest: Price | null; myCost: bigint; lowestCost: bigint | null; per?: string };

/** What a typical request of a kind is, where chat's (2,000 tokens in, 500 out) says nothing useful: an image model is
 * compared on one image (a 50-character prompt and its 1,000 output tokens), a speech model on 1,000 characters. */
export function typicalOf(kind: string | undefined): { inTokens: number; outTokens: number; per: string } | null {
  if (kind === 'image') return { inTokens: speechTokens('x'.repeat(50)), outTokens: IMAGE_TOKENS, per: 'an image' };
  if (kind === 'speech') return { inTokens: speechTokens('x'.repeat(1_000)), outTokens: 0, per: 'per 1,000 characters' };
  return null;
}

/** Cost of a typical request (2,000 tokens in, 500 out) is how the :cheap route compares listings; an image or a
 * speech model is compared on a typical request of its own kind. */
export function compare(mine: { id: string; price: Price; kind?: string }[], network: ProviderEntry[], self: string | null, chatIn = 2000, chatOut = 500): CompareRow[] {
  return mine.map((m) => {
    const typical = typicalOf(m.kind);
    const inTokens = typical?.inTokens ?? chatIn, outTokens = typical?.outTokens ?? chatOut;
    const others = network
      .filter((e) => e.address !== self)
      .map((e) => e.manifest?.models.find((x) => x.id === m.id)?.price)
      .filter((p): p is Price => !!p);
    const myCost = costOf(m.price, inTokens, outTokens);
    const costs = others.map((p) => ({ p, c: costOf(p, inTokens, outTokens) })).sort((a, b) => (a.c < b.c ? -1 : a.c > b.c ? 1 : 0));
    return {
      model: m.id,
      mine: m.price,
      others: others.length,
      cheaper: costs.filter((x) => x.c < myCost).length,
      lowest: costs[0]?.p ?? null,
      myCost,
      lowestCost: costs[0]?.c ?? null,
      ...(typical ? { per: typical.per } : {}),
    };
  });
}

export function renderCompare(name: string, rows: CompareRow[]): string {
  const lines = [`"${name}" against the network · a 2,000-in / 500-out request, as the :cheap route compares them${rows.some((r) => r.per) ? '; an image model on one image, a speech model on 1,000 characters' : ''}`];
  lines.push(`${'model'.padEnd(26)}${'yours in / out'.padStart(22)}${'per request'.padStart(13)}   where it stands`);
  for (const r of rows) {
    const yours = `${perMillion(r.mine.input)} / ${perMillion(r.mine.output)}`;
    let stand: string;
    if (!r.others) stand = 'nobody else lists it: you would be the only one';
    else if (!r.cheaper) stand = `cheapest of ${r.others + 1}${r.lowestCost !== null && r.lowestCost > r.myCost ? `, $${usd(r.lowestCost - r.myCost)} under the next` : ''}`;
    else stand = `${r.cheaper} of ${r.others} cheaper; lowest ${perMillion(r.lowest!.input)} / ${perMillion(r.lowest!.output)} ($${usd(r.lowestCost!)})`;
    lines.push(`${r.model.slice(0, 25).padEnd(26)}${yours.padStart(22)}${`$${usd(r.myCost)}`.padStart(13)}   ${r.per ? `${r.per}: ` : ''}${stand}`);
  }
  return lines.join('\n');
}

/** Where this node's own listing stands for :private requests: its enclave verified here, claimed but not passing (with
 * the reason), no enclave claimed, or no listing yet. */
export type OwnEnclave = { state: 'verified' | 'failed' | 'none' | 'unlisted'; reason?: string };

export function ownEnclave(entry: ProviderEntry | undefined): OwnEnclave {
  if (!entry) return { state: 'unlisted' };
  if (entry.account.teeKind === 0) return { state: 'none' };
  if (entry.tee?.verified) return { state: 'verified', reason: entry.tee.reason };
  return { state: 'failed', reason: entry.tee?.reason ?? 'not checked yet' };
}

/** The field a :private request for these models is ranked in, and how many other listings of them are left out of it
 * because their enclave did not pass here or they claim none. */
export function comparePrivate(mine: { id: string; price: Price; kind?: string }[], network: ProviderEntry[], self: string | null): { rows: CompareRow[]; outside: number } {
  const ids = new Set(mine.map((m) => m.id));
  const others = network.filter((e) => e.address !== self && e.manifest?.models.some((x) => ids.has(x.id)));
  return { rows: compare(mine, network.filter((e) => e.tee?.verified), self), outside: others.filter((e) => !e.tee?.verified).length };
}

export function renderComparePrivate(name: string, rows: CompareRow[], own: OwnEnclave, outside: number): string {
  const inField = own.state === 'verified';
  const lines = [`"${name}" against the nodes a :private request can go to · listings whose enclave this machine verified as a router does, ranked cheapest first as the private route ranks them, on a 2,000-in / 500-out request${rows.some((r) => r.per) ? '; an image model on one image, a speech model on 1,000 characters' : ''}`];
  lines.push(`${'model'.padEnd(26)}${'yours in / out'.padStart(22)}${'per request'.padStart(13)}   ${inField ? 'where it stands' : 'where it would stand'}`);
  for (const r of rows) {
    const yours = `${perMillion(r.mine.input)} / ${perMillion(r.mine.output)}`;
    let stand: string;
    if (!r.others) stand = inField ? 'no other verified enclave lists it: a :private request for it can only come to you' : 'no verified enclave lists it: a :private request for it finds no node today';
    else if (!r.cheaper) stand = `cheapest of ${r.others + 1} in a verified enclave${r.lowestCost !== null && r.lowestCost > r.myCost ? `, $${usd(r.lowestCost - r.myCost)} under the next` : ''}`;
    else stand = `${r.cheaper} of ${r.others} in a verified enclave cheaper; lowest ${perMillion(r.lowest!.input)} / ${perMillion(r.lowest!.output)} ($${usd(r.lowestCost!)})`;
    lines.push(`${r.model.slice(0, 25).padEnd(26)}${yours.padStart(22)}${`$${usd(r.myCost)}`.padStart(13)}   ${r.per ? `${r.per}: ` : ''}${stand}`);
  }
  lines.push(own.state === 'verified'
    ? `this node's own enclave passes the same check (${own.reason}), so routers that check it the same way can send it :private requests`
    : own.state === 'failed'
      ? `this node's listing claims an enclave, but it does not pass here (${own.reason}): routers send it no :private request until it does`
      : own.state === 'none'
        ? `"${name}" claims no enclave, so no :private request comes to it at any price; orrery provider attest posts the claim from a node that runs in one`
        : `"${name}" is not listed yet: orrery provider register lists it, and orrery provider attest posts an enclave claim from a node that runs in one`);
  if (outside) lines.push(`${outside} other listing${outside === 1 ? '' : 's'} of these models ${outside === 1 ? 'is' : 'are'} outside a verified enclave and ${outside === 1 ? 'gets' : 'get'} no :private request`);
  return lines.join('\n');
}

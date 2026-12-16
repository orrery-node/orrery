// `orrery bench <model>`: asks every provider that lists a model a few short questions through your own router, one
// provider at a time, and reports what you would get from each: first-token time, total time and what an answer cost.
// Each ask is a real, paid request. A model listed on input tokens only is an embedding model and is asked through
// /v1/embeddings. With --private, each node in an enclave the router verified is asked the same both ways, sealed to
// that enclave and plain, so the two can be set side by side: what sealing adds, measured on the same node.
import { kindPath, type ModelKind } from './manifest.ts';
import type { ProviderEntry } from './router/registry.ts';

export type BenchRow = { name: string; address: string; asked: number; answered: number; ttftMs: number[]; totalMs: number[]; units: bigint[]; price: { input: number; output: number } | null; error?: string };

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown>; arrayBuffer?(): Promise<ArrayBuffer> }>;

export const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

const toUnits = (usd: string | null) => {
  if (!usd) return 0n;
  const [w, f = ''] = usd.split('.');
  return BigInt(w) * 1_000_000n + BigInt((f + '000000').slice(0, 6));
};

/** The kind of request to bench a model with: what its listing says it is for, or, for a listing that says nothing,
 * embeddings when it has no output price (provider init lists embedding models that way) and chat otherwise. */
export const benchKind = (offer: { price: { output: number }; kind?: ModelKind } | undefined): 'chat' | ModelKind => offer?.kind ?? (offer?.price.output === 0 ? 'embeddings' : 'chat');
export const isEmbedding = (offer: { price: { output: number }; kind?: ModelKind } | undefined) => benchKind(offer) === 'embeddings';

/** One benchmark request of each kind, small and the same every time. */
const benchBody = (kind: 'chat' | ModelKind, model: string, i: number) =>
  kind === 'speech' ? { model, input: `Benchmark ${i + 1}: one short sentence to speak.` }
  : kind === 'image' ? { model, prompt: `Benchmark ${i + 1}: a small blue circle.`, n: 1, size: '256x256' }
  : kind === 'embeddings' ? { model, input: [`Benchmark ${i + 1}: a short passage to embed.`] }
  : kind === 'rerank' ? { model, query: `Benchmark ${i + 1}: which passage is about payment?`, documents: ['Payment channels settle on Solana.', 'Owls hunt at night.'] }
  : { model, messages: [{ role: 'user', content: `Benchmark ${i + 1}: reply with one short sentence.` }], max_tokens: 32 };

type Asked = { ok: true; totalMs: number; ttftMs: number; units: bigint; sealMs: number; sealed: boolean; wired: boolean } | { ok: false; error: string };

/** The router's own time spent sealing a request, from the Server-Timing it puts on the answer. */
export const sealStageMs = (header: string | null) => {
  const m = /(?:^|,)\s*seal;dur=([0-9]+(?:\.[0-9]+)?)/.exec(header ?? '');
  return m ? Number(m[1]) : NaN;
};

/** One benchmark request, pinned to one provider. */
async function askOnce(f: Fetch, router: string, kind: 'chat' | ModelKind, model: string, address: string, i: number, now: () => number): Promise<Asked> {
  const t0 = now();
  try {
    const r = await f(`${router.replace(/\/$/, '')}/v1/${kindPath(kind)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-orrery-provider': address },
      body: JSON.stringify(benchBody(kind, model, i)),
    });
    // Speech answers with the audio itself; anything else, and any refusal, with JSON.
    const j = (r.ok && kind === 'speech' ? await r.arrayBuffer?.().then(() => ({})) : await r.json()) as { error?: { message?: string } };
    if (!r.ok) return { ok: false, error: j.error?.message ?? `router answered ${r.status}` };
    return { ok: true, totalMs: Math.round(now() - t0), ttftMs: Number(r.headers.get('x-orrery-ttft-ms')), units: toUnits(r.headers.get('x-orrery-cost')), sealMs: sealStageMs(r.headers.get('server-timing')), sealed: r.headers.get('x-orrery-sealed') === '1', wired: r.headers.get('x-orrery-wire') === '1' };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function bench(o: { model: string; providers: ProviderEntry[]; router: string; n: number; fetchFn?: Fetch; now?: () => number }): Promise<BenchRow[]> {
  const f = o.fetchFn ?? (fetch as unknown as Fetch);
  const now = o.now ?? (() => performance.now());
  const rows: BenchRow[] = [];
  for (const e of o.providers) {
    const offer = e.manifest?.models.find((m) => m.id === o.model);
    const row: BenchRow = { name: e.manifest?.name ?? e.address.slice(0, 8), address: e.address, asked: 0, answered: 0, ttftMs: [], totalMs: [], units: [], price: offer ? { input: offer.price.input, output: offer.price.output } : null };
    for (let i = 0; i < o.n; i++) {
      row.asked += 1;
      const a = await askOnce(f, o.router, benchKind(offer), o.model, e.address, i, now);
      if (!a.ok) {
        row.error = a.error;
        break;
      }
      row.answered += 1;
      row.totalMs.push(a.totalMs);
      if (Number.isFinite(a.ttftMs) && a.ttftMs > 0) row.ttftMs.push(a.ttftMs);
      row.units.push(a.units);
    }
    rows.push(row);
  }
  return rows.sort((a, b) => (b.answered > 0 ? 1 : 0) - (a.answered > 0 ? 1 : 0) || median(a.ttftMs) - median(b.ttftMs));
}

/** One way of asking in a --private bench: its answers, and the router's time spent sealing each. A plain ask to a
 * node with a key of its own still goes sealed, to that key rather than its enclave's: wired counts those. */
export type BenchSide = { asked: number; answered: number; ttftMs: number[]; totalMs: number[]; sealMs: number[]; units: bigint[]; wired: number; error?: string };
export type PrivateBenchRow = { name: string; address: string; plain: BenchSide; sealed: BenchSide };

const side = (): BenchSide => ({ asked: 0, answered: 0, ttftMs: [], totalMs: [], sealMs: [], units: [], wired: 0 });

/** --private: each node is asked the same n times sealed to its enclave (the model with :private) and n times plain,
 * taking turns and swapping which goes first each round, so neither way gets the warmer node. A sealed ask the router
 * answered without sealing, or a plain one it had to seal (a node that takes only sealed requests), does not count. */
export async function benchPrivate(o: { model: string; providers: ProviderEntry[]; router: string; n: number; fetchFn?: Fetch; now?: () => number }): Promise<PrivateBenchRow[]> {
  const f = o.fetchFn ?? (fetch as unknown as Fetch);
  const now = o.now ?? (() => performance.now());
  const rows: PrivateBenchRow[] = [];
  for (const e of o.providers) {
    const offer = e.manifest?.models.find((m) => m.id === o.model);
    const name = e.manifest?.name ?? e.address.slice(0, 8);
    const row: PrivateBenchRow = { name, address: e.address, plain: side(), sealed: side() };
    for (let i = 0; i < o.n; i++) {
      for (const way of i % 2 ? (['sealed', 'plain'] as const) : (['plain', 'sealed'] as const)) {
        const s = row[way];
        if (s.error) continue;
        s.asked += 1;
        const a = await askOnce(f, o.router, benchKind(offer), way === 'sealed' ? `${o.model}:private` : o.model, e.address, i, now);
        if (!a.ok) {
          s.error = a.error;
          continue;
        }
        if (way === 'sealed' && !a.sealed) {
          s.error = 'the router answered without sealing it to the enclave';
          continue;
        }
        if (way === 'plain' && a.sealed) {
          s.error = `${name} takes only sealed requests, so the router sealed this one too`;
          continue;
        }
        s.answered += 1;
        s.totalMs.push(a.totalMs);
        if (Number.isFinite(a.ttftMs) && a.ttftMs > 0) s.ttftMs.push(a.ttftMs);
        if (Number.isFinite(a.sealMs)) s.sealMs.push(a.sealMs);
        if (a.wired) s.wired += 1;
        s.units.push(a.units);
      }
    }
    rows.push(row);
  }
  return rows;
}

export function renderBench(model: string, rows: BenchRow[]): string {
  const usd = (u: bigint) => `$${(Number(u) / 1e6).toFixed(6)}`;
  const per = (x: number) => `$${(x / 1e6).toFixed(x < 100_000 ? 4 : 2)}`;
  const lines = [`${model}, ${rows[0]?.asked ?? 0} asks per provider, through your router`];
  lines.push(`${'provider'.padEnd(22)}${'answered'.padStart(9)}${'first token'.padStart(13)}${'total'.padStart(9)}${'per answer'.padStart(13)}   listed in / out`);
  let spent = 0n;
  for (const r of rows) {
    const sum = r.units.reduce((a, b) => a + b, 0n);
    spent += sum;
    const mean = r.units.length ? sum / BigInt(r.units.length) : 0n;
    const listed = r.price ? `${per(r.price.input)} / ${per(r.price.output)}` : '';
    if (!r.answered) {
      lines.push(`${r.name.slice(0, 21).padEnd(22)}${`0/${r.asked}`.padStart(9)}   did not answer${r.error ? `: ${r.error.slice(0, 60)}` : ''}`);
      continue;
    }
    lines.push(`${r.name.slice(0, 21).padEnd(22)}${`${r.answered}/${r.asked}`.padStart(9)}${(r.ttftMs.length ? `${median(r.ttftMs)} ms` : '—').padStart(13)}${`${median(r.totalMs)} ms`.padStart(9)}${usd(mean).padStart(13)}   ${listed}`);
  }
  lines.push(`spent ${usd(spent)} on this bench`);
  return lines.join('\n');
}

const msText = (x: number) => (Number.isNaN(x) ? '—' : `${x < 10 ? Math.round(x * 100) / 100 : Math.round(x)} ms`);
const signed = (x: number) => `${x >= 0 ? '+' : '−'}${msText(Math.abs(x))}`;

/** What sealing added on one node: the sealed median less the plain one, first token and total; how long the seal to
 * the enclave took on this machine, and, when the plain asks went sealed to the node's own key, how long that took.
 * Null until both ways have answered. */
export function sealCost(r: PrivateBenchRow): { ttftMs: number; totalMs: number; sealMs: number; plainSealMs: number | null } | null {
  if (!r.plain.answered || !r.sealed.answered) return null;
  const ttft = r.plain.ttftMs.length && r.sealed.ttftMs.length ? median(r.sealed.ttftMs) - median(r.plain.ttftMs) : NaN;
  return { ttftMs: ttft, totalMs: median(r.sealed.totalMs) - median(r.plain.totalMs), sealMs: median(r.sealed.sealMs), plainSealMs: r.plain.wired && r.plain.sealMs.length ? median(r.plain.sealMs) : null };
}

export function renderBenchPrivate(model: string, rows: PrivateBenchRow[]): string {
  const usd = (u: bigint) => `$${(Number(u) / 1e6).toFixed(6)}`;
  const lines = [`${model}, sealed and plain on each node in an enclave your router verified, ${rows[0]?.plain.asked ?? 0} asks each way, through your router`];
  lines.push(`${'provider'.padEnd(22)}${'asked'.padEnd(8)}${'answered'.padStart(9)}${'first token'.padStart(13)}${'total'.padStart(10)}${'sealing'.padStart(10)}${'per answer'.padStart(13)}`);
  let spent = 0n;
  for (const r of rows) {
    for (const way of ['plain', 'sealed'] as const) {
      const s = r[way];
      const sum = s.units.reduce((a, b) => a + b, 0n);
      spent += sum;
      const head = `${(way === 'plain' ? r.name.slice(0, 21) : '').padEnd(22)}${way.padEnd(8)}`;
      if (!s.answered) {
        lines.push(`${head}${`0/${s.asked}`.padStart(9)}   did not answer${s.error ? `: ${s.error.slice(0, 70)}` : ''}`);
        continue;
      }
      lines.push(`${head}${`${s.answered}/${s.asked}`.padStart(9)}${(s.ttftMs.length ? msText(median(s.ttftMs)) : '—').padStart(13)}${msText(median(s.totalMs)).padStart(10)}${(way === 'sealed' || s.wired ? msText(median(s.sealMs)) : '—').padStart(10)}${usd(sum / BigInt(s.units.length)).padStart(13)}`);
    }
    const c = sealCost(r);
    if (c) lines.push(`${r.name}: sealed to its enclave, first token ${Number.isNaN(c.ttftMs) ? '—' : signed(c.ttftMs)} and total ${signed(c.totalMs)} against plain; the seal took ${msText(c.sealMs)} on this machine${c.plainSealMs === null ? '' : `, and ${msText(c.plainSealMs)} for the plain asks, sealed to the node's own key`}`);
  }
  lines.push(`spent ${usd(spent)} on this bench`);
  return lines.join('\n');
}

// The parts of a manual closest to a question, by the words they share (BM25). The docs page picks with it what goes along
// with a question, inside the seal, and `orrery docs` what it prints, so neither has to tell anybody what somebody is stuck on.
import { size, terms } from './closest.ts';

/** A piece of the manual: the heading it stands under, where that is, and what it says. */
export type Part = { name: string; go: string; says: string; asks: string };
/** One paragraph, line of a list, row of a table or command, in the order the page has them. */
export type Block = { under: string; go: string; text: string; /** It says little without what stands before it, so it joins that up to this size: a command does as far as there is room, a row of a table while the part is short. */ goesOn?: number };

/** A part is this long at most, so that several fit in the box of a short question. */
export const PART = 760, SHORT = 260;
/** The docs in parts, each under the heading it stands below. */
export function partsOf(blocks: readonly Block[]): Part[] {
  const out: Part[] = [];
  for (const b of blocks) {
    const text = b.text.trim(), last = out.at(-1);
    if (!text) continue;
    if (b.goesOn && last?.name === b.under && size(last.says) + size(text) < b.goesOn) { last.says += `\n${text}`; continue; }
    // A long paragraph is cut after a sentence.
    let now = '';
    const put = () => { if (now.trim()) out.push({ name: b.under, go: b.go, says: now.trim(), asks: '' }); now = ''; };
    for (const s of size(text) > PART ? text.match(/[\s\S]{1,600}(?:[.;:!?](?=\s)|$)|[\s\S]{1,600}/g)! : [text]) { if (size(now) + size(s) > PART) put(); now += s; }
    put();
  }
  return out;
}

/** What people call a thing and what the docs call it. Each word looks for the rest of its line, at half its own weight. */
const KIN = [
  'earn earns earning earnings income revenue paid pay payout redeem money cash', 'cost costs price prices expensive cheap fee fees', 'install setup start begin quickstart',
  'stop quit remove uninstall delete leave close', 'update upgrade version latest outdated', 'slow latency speed fast timeout', 'enclave tee private sgx tdx confidential',
  'refund deposit back withdraw withdrawal unspent close', 'boot reboot restart service background always systemd launchd', 'cursor codex claude cline aider zed continue tool tools editor',
  'port firewall router nat tunnel address home behind through', 'offline off down unreachable reach reaches reachable', 'run runs running up started', 'traffic requests questions idle nobody nothing', 'budget cap limit limits spend spending max', 'log logs keep keeps store privacy',
  'windows linux macos mac ubuntu', 'gpu graphics card hardware ram memory requirements', 'model models ollama vllm llama', 'error fails failed failing problem broken wrong stuck doctor check',
  'python javascript typescript sdk library embed', 'agent agents mcp', 'token holder holders orey discount burn', 'rpc helius endpoint',
].map((g) => new Set(terms(g, true)));

const counted = (f: Part) => { const c = new Map<string, number>(); let n = 0; for (const [text, times] of [[f.says, 1], [f.name, 2], [f.asks, 1.5]] as const) for (const t of terms(text, true)) { c.set(t, (c.get(t) ?? 0) + times); n++; } return { c, n }; };

/** The parts closest to a question, the best first. A short follow-up is read with the question before it. */
export function docsFor(parts: readonly Part[], question: string, before: readonly string[] = [], most = 5): Part[] {
  const want = new Map<string, number>(), kin = new Map<ReadonlySet<string>, number>();
  const add = (text: string, weight: number) => { for (const t of terms(text, true)) { for (const g of KIN) if (g.has(t)) kin.set(g, Math.max(kin.get(g) ?? 0, weight / 2)); want.set(t, Math.max(want.get(t) ?? 0, weight)); } };
  if (terms(question, true).length < 4) add(before.at(-1) ?? '', 0.5);
  add(question, 1);
  const all = parts.map(counted), mean = all.reduce((n, x) => n + x.n, 0) / (all.length || 1) || 1;
  const having = new Map<string, number>(), rare = (t: string) => { let n = having.get(t); if (n === undefined) having.set(t, n = all.filter((x) => x.c.has(t)).length); return Math.log(1 + (all.length - n + 0.5) / (n + 0.5)); };
  const worth = ({ c, n }: (typeof all)[number], t: string) => { const f = c.get(t) ?? 0; return f && (rare(t) * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * n) / mean)); };
  // Other words for the same thing count once together: a line that names four model servers is no closer to "model".
  const score = all.map((x) => [...want].reduce((n, [t, w]) => n + w * worth(x, t), 0) + [...kin].reduce((n, [g, w]) => n + w * Math.max(0, ...[...g].map((t) => (want.has(t) ? 0 : worth(x, t)))), 0));
  // What was new in some release is told again where the thing itself is explained. Troubleshooting is written in the
  // words of somebody with that trouble, which is who asks. A heading that is a question counts for more the more of the
  // one asked is in it.
  const alike = ({ name }: Part) => { if (!name.endsWith('?')) return 1; const has = new Set(terms(name, true)); return 1 + (0.6 * [...want.keys()].filter((t) => has.has(t)).length) / want.size; };
  const order = score.map((n, i) => ({ n: n * (/^New in \d/.test(parts[i]!.says) ? 0.5 : parts[i]!.go.endsWith('#trouble') ? 1.4 : alike(parts[i]!)), i })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i), best = order[0]?.n ?? 0;
  return order.filter((x) => x.n >= best * 0.55).slice(0, most).map((x) => parts[x.i]!);
}

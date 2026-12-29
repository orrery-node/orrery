// A question put to the docs. The page has all of its own text, so the parts of it closest to the question are picked right
// there, by the words they share (BM25), and go along inside the seal: neither the site nor anybody on the way learns what
// somebody running a node is stuck on.
import { size, terms } from './closest.ts';
import type { Fact } from './itself.ts';

/** One paragraph, line of a list, row of a table or command, in the order the page has them. */
export type Block = { under: string; go: string; text: string; /** It says little without what stands before it, so it joins that up to this size: a command does as far as there is room, a row of a table while the part is short. */ goesOn?: number };

/** A part is this long at most, so that several fit in the box of a short question. */
export const PART = 760, SHORT = 260;
/** The docs in parts, each under the heading it stands below. */
export function partsOf(blocks: readonly Block[]): Fact[] {
  const out: Fact[] = [];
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

const counted = (f: Fact) => { const c = new Map<string, number>(); let n = 0; for (const [text, times] of [[f.says, 1], [f.name, 2], [f.asks, 1.5]] as const) for (const t of terms(text, true)) { c.set(t, (c.get(t) ?? 0) + times); n++; } return { c, n }; };

/** The parts closest to a question, the best first. A short follow-up is read with the question before it. */
export function docsFor(parts: readonly Fact[], question: string, before: readonly string[] = [], most = 5): Fact[] {
  const want = new Map<string, number>();
  const add = (text: string, weight: number) => { for (const t of terms(text, true)) { for (const g of KIN) if (g.has(t)) for (const k of g) want.set(k, Math.max(want.get(k) ?? 0, weight / 2)); want.set(t, Math.max(want.get(t) ?? 0, weight)); } };
  if (terms(question, true).length < 4) add(before.at(-1) ?? '', 0.5);
  add(question, 1);
  const all = parts.map(counted), mean = all.reduce((n, x) => n + x.n, 0) / (all.length || 1) || 1, score = all.map(() => 0);
  for (const [t, weight] of want) {
    const having = all.filter((x) => x.c.has(t)).length, rare = Math.log(1 + (all.length - having + 0.5) / (having + 0.5));
    if (having) all.forEach(({ c, n }, i) => { const f = c.get(t) ?? 0; score[i]! += (weight * rare * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * n) / mean)); });
  }
  // What was new in some release is told again where the thing itself is explained. Troubleshooting is written in the
  // words of somebody with that trouble, which is who asks.
  const order = score.map((n, i) => ({ n: n * (/^New in \d/.test(parts[i]!.says) ? 0.5 : parts[i]!.go.endsWith('#trouble') ? 1.4 : 1), i })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i), best = order[0]?.n ?? 0;
  return order.filter((x) => x.n >= best * 0.55).slice(0, most).map((x) => parts[x.i]!);
}

/** What goes around the parts: the reader is on the page already, and most often wants the line to type. */
export const AROUND = {
  head: 'What the docs of Orrery, the page I am on, say:',
  tail: 'Answer my question from that alone, briefly and in plain words, with the exact command or setting when there is one. If it is not in there, say so in one sentence and guess nothing.',
};

const even = (text: string) => text.replace(/[\u2010-\u2015\u2212]/g, '-');
/** What an answer tells somebody to type: options, orrery's own commands, and settings in capitals. */
const typed = (text: string): string[] => {
  const out = new Set<string>();
  for (const m of even(text).matchAll(/(?<![\w-])--[a-z][a-z0-9-]*[a-z0-9]|\borrery(?:-node(?:@[\w.]+)?)?[ \t]+[a-z][a-zA-Z-]*[a-zA-Z](?:[ \t]+[a-z]+(?=[ \t]*(?:$|[`"'<&|#\\-])))?|\bORRERY_[A-Z_]+[A-Z]/gm)) out.add(m[0].replace(/^orrery(?:-node(?:@[\w.]+)?)?[ \t]+/, 'orrery ').replace(/[ \t]+/g, ' '));
  return [...out];
};
/** What the answer says to type and the docs have nowhere. A model that was not handed the right part makes one up that
 * reads exactly like a real one, and this is the one thing about its answer that can be looked up here. In a sentence
 * "orrery takes no fee" is no command, so only what stands in code is held against them. */
export function notInDocs(answer: string, docs: string): string[] {
  const code = [...even(answer).matchAll(/```[^\n]*\n([^]*?)(?:```|$)|`([^`\n]+)`/g)].map((m) => m[1] ?? m[2]!).join('\n'), known = even(docs);
  const has = (t: string) => new RegExp(`(?<![\\w-])${t.replace(/^orrery /, '\u0000').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\u0000', 'orrery(?:-node)?[ \\t]+')}(?![\\w-])`).test(known);
  const loose = typed(answer).filter((t) => !t.startsWith('orrery ')), inCode = typed(code);
  return [...new Set([...inCode, ...loose])].filter((t) => !has(t));
}

/** What the page has, read off it: headings, paragraphs, lists, tables row by row, and commands. */
export function blocksOf(body: Element, SHORT = 260, PART = 760): Block[] {
  const out: Block[] = [];
  let h2 = '', h3 = '', go = '/docs';
  const say = (text: string | null | undefined, goesOn = 0) => { const t = (text ?? '').replace(/[ \t\u00a0]+/g, ' ').trim(); if (h2 && t) out.push({ under: h3 ? `${h2}: ${h3}` : h2, go, text: t, ...(goesOn ? { goesOn } : {}) }); };
  for (const e of Array.from(body.children)) {
    const is = e.tagName;
    if (is === 'H2' || is === 'H3') {
      const title = Array.from(e.childNodes).filter((n) => !(n as Element).classList?.contains('d-n')).map((n) => n.textContent).join('').trim();
      if (is === 'H2') { h2 = title; h3 = ''; } else h3 = title;
      if (e.id) go = `/docs#${e.id}`;
    } else if (is === 'P') say(e.textContent);
    else if (is === 'UL' || is === 'OL') for (const li of Array.from(e.children)) say(li.textContent, SHORT);
    else if (is === 'TABLE') for (const tr of Array.from(e.querySelectorAll('tr'))) say(Array.from(tr.children).map((c) => c.textContent?.trim()).join(' | '), SHORT);
    else if (e.classList.contains('d-code')) say(e.querySelector('pre')?.textContent, PART);
  }
  return out;
}

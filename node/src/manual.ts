// `orrery docs "how do I set a daily cap"`: the lines of the help and of the README that came with this very version, picked
// by the words they share with the question. Somebody stuck on a setting finds it without a browser, without a connection and
// without telling anybody, and so does an agent that would otherwise make an option up.
import { docsFor, PART, partsOf, SHORT, type Block, type Part } from './docsfor.ts';
import { helpBlocks } from './help.ts';
import { PLAIN, wrap } from './provider/window.ts';

/** Where a part stands, for whoever wants all of it: a command that prints it, or a heading of the README. */
const README = 'README';

/** How somebody asks for a thing who does not know its name yet. */
export const ASKED: Record<string, string> = {
  router: 'which address or port it is on, start it',
  'join --always-on': 'keep it running, start it again by itself after a reboot',
  'ask --keep-names': 'hide, redact or anonymize who is in my file',
  'ask --folder': 'search all my papers, documents and files',
  join: 'start run set up a node of my own, earn money with my computer, what it costs to list one',
  leave: 'stop quit remove uninstall shut down my node for good, take it offline',
  withdraw: 'cash out, get the money my node earned to my wallet',
  close: 'get my deposit or the rest of my money back from a channel, a refund',
  run: 'use it with Claude Code, Codex',
  connect: 'use it with Cursor, Cline, Zed, Continue, my editor, an app or a tool',
  mcp: 'give my agent private AI, Claude Desktop',
  bill: 'an invoice, what I paid, a receipt',
  spend: 'what I spent, what it cost me',
  doctor: 'it does not work, an error, something is wrong or broken',
  'provider check': 'why my node is idle, nobody asks it, it gets no questions and earns nothing',
  'provider price': 'change, lower or raise my prices',
  'provider compare': 'what other nodes charge',
  'provider status': 'is my node on, running',
  'provider console': 'watch my node',
  'provider earnings': 'what my node earned, income, revenue',
  'provider register': 'change what my listing says',
  Install: 'update, upgrade to the latest version, npm',
  'One word picks the route': 'the cheapest, the fastest, the most private model',
  'Hold $OREY, pay less': 'the discount a holder gets',
};
/** The options a line of the help names, as words. */
const flagged = (option: string) => [...option.matchAll(/(?<![\w-])--([a-z][a-z-]*)/g)].map((m) => m[1]!.replace(/-/g, ' ')).join(', ');

/** The help, one part for what a command does and one for each of its options. */
export function helpParts(help: string, cli: string): Part[] {
  return helpBlocks(help, cli).filter((b) => b.is[0] !== 'docs').flatMap((b) => {
    const is = b.is.join(' '), name = `${cli} ${is}`, go = `${name} --help`;
    return [{ name, go, says: `${cli} ${b.usage}${b.text ? `\n${b.text}` : ''}`, asks: ASKED[is] ?? ASKED[b.is[0]!] ?? '' }, ...b.options.flatMap((o) => partsOf([{ under: name, go, text: o }]).map((p, i) => (i ? p : { ...p, asks: `${flagged(o.slice(0, 120))} ${ASKED[`${is} ${o.split(/[\s:]/)[0]}`] ?? ''}` })))];
  });
}

/** What Markdown writes around words, off. A link keeps its words, and code keeps its marks. */
const words = (md: string) => md.split(/(`[^`]*`)/).map((t, i) => (i % 2 ? t : t.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/\*\*/g, '').replace(/(?<![\w*])\*([^*\n]+)\*(?![\w*])/g, '$1').replace(/&nbsp;/g, ' '))).join('').replace(/\\([|*_])/g, '$1').trim();

/** The README from its first heading on: paragraphs, lists, tables row by row, and what stands in code. */
export function readmeParts(md: string): { parts: Part[]; code: Set<string> } {
  const blocks: Block[] = [], code = new Set<string>();
  const inside = new Map<string, string>();
  let h2 = '', h3 = '', of = '', fence: string[] | null = null, para: string[] = [];
  const say = (text: string, goesOn = 0) => { if (h2 && text) blocks.push({ under: h3 ? `${h2}: ${h3}` : h2, go: README, text, ...(goesOn ? { goesOn } : {}) }); };
  const end = () => { if (para.length) say(words(para.join(' '))); para = []; };
  for (const line of md.split('\n')) {
    if (line.startsWith('```')) {
      if (!fence) { end(); fence = []; of = line.slice(3).trim(); continue; }
      for (const l of fence) if (l.trim()) { code.add(l.trim()); inside.set(l.trim(), of); }
      say(fence.join('\n').trimEnd(), PART);
      fence = null;
    } else if (fence) fence.push(line);
    else if (/^##? /.test(line)) { end(); h2 = line.startsWith('## ') ? words(line.slice(3)) : ''; h3 = ''; }
    else if (line.startsWith('### ')) { end(); h3 = words(line.slice(4)); }
    else if (/^\s*\|/.test(line)) { end(); if (!/^[\s|:-]+$/.test(line)) say(line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(words).join(' | '), SHORT); }
    else if (/^\s*(?:[-*]|\d+\.) /.test(line)) { end(); para.push(line.trim()); }
    else if (line.trim()) para.push(line.trim());
    else end();
  }
  end();
  // An example is found by the language it is in, which nothing in it says.
  return { parts: partsOf(blocks).map((p, i, all) => ({ ...p, asks: [all[i - 1]?.name !== p.name && ASKED[p.name], ...new Set(p.says.split('\n').map((l) => inside.get(l.trim())))].filter(Boolean).join(' ') })), code };
}

export type Manual = { parts: Part[]; code: Set<string> };
export function manualOf(help: string, readme: string, cli: string): Manual {
  const { parts, code } = readmeParts(readme);
  return { parts: [...helpParts(help, cli), ...parts], code };
}

/** The parts to print for a question, the closest first. */
export const lookIn = (m: Manual, question: string, most = 3): Part[] => docsFor(m.parts, question, [], most);

/** The parts for somebody to read: sentences wrapped, and so is what a command takes. A line to type is left on its own
 * line however long it is, so a copy of it is whole. */
export function manualText(found: readonly Part[], code: ReadonlySet<string>, columns = 80, ink = PLAIN): string {
  const wide = Math.max(34, Math.min(columns, 100)) - 4;
  return found.map((p) => {
    const lines = p.says.split('\n'), usage = p.go !== README && lines[0]!.startsWith(p.name) ? lines.shift()! : p.name;
    const head = wrap(p.go === README ? `README: ${usage}` : usage, wide).map((l, i) => (i ? `    ${l}` : l));
    return [...(p.go === README ? head : head.map(ink.green)), ...lines.flatMap((l) => (!l.trim() ? [''] : code.has(l.trim()) ? [`    ${ink.green(l)}`] : wrap(l.replace(/\s+/g, ' '), wide).map((w) => `  ${w}`)))].join('\n');
  }).join('\n\n');
}
/** The commands the parts belong to, each with all its options one line away. */
export const moreOn = (found: readonly Part[]): string[] => [...new Set(found.filter((p) => p.go !== README).map((p) => p.go))];
/** What there is to ask about. */
export const headings = (m: Manual): string[] => [...new Set(m.parts.filter((p) => p.go === README).map((p) => p.name.split(': ')[0]!))];

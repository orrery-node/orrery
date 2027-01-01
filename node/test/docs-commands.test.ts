// The commands the docs and the READMEs hand out to be copied, held against the help of each command (help.ts, cli.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { helpFor } from '../src/help.ts';
import { COMMANDS, PROVIDER_COMMANDS } from '../src/suggest.ts';

const at = (p: string): string => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const cli = at('node/src/cli.ts'), from = cli.indexOf('const HELP = `');
const HELP = cli.slice(from + 14, cli.indexOf('`;\n', from)).replaceAll('${CLI}', 'orrery').replaceAll('\\`', '`');

/** Everything a reader can copy as a whole: the fenced shell blocks of the READMEs, the shell blocks of the docs page and the
 * lines other pages hand out. */
function blocks(): { where: string; text: string }[] {
  const plain = (t: string): string => t.replaceAll("\\'", "'").replaceAll('\\n', '\n').replaceAll('\\\\', '\\').replaceAll('\\`', '`');
  const md = ['README.md', 'node/README.md'].flatMap((f) => [...at(f).matchAll(/^```(?:bash|sh|shell|console)\n([\s\S]*?)^```/gm)].map((m) => ({ where: f, text: m[1] })));
  const strings = ['app/docs/page.tsx', 'app/invoices/page.tsx', 'app/page.tsx', 'app/bill/page.tsx', 'app/run/page.tsx', 'app/draw/page.tsx', 'app/try/page.tsx', 'app/check/page.tsx', 'app/private/page.tsx', 'lib/askline.ts', 'lib/private-serve.ts', 'lib/private-in-code.ts', 'data/integrations.ts']
    .flatMap((f) => [...at(`web/src/${f}`).matchAll(/`((?:[^`\\]|\\.)*)`|'((?:[^'\\\n]|\\.)*)'/g)].map((m) => ({ where: f, text: plain(m[1] ?? m[2]) })).filter(({ text }) => /^(?:\$ )?(?:npx (?:-y )?orrery-node|orrery) /m.test(text)));
  return [...md, ...strings];
}
/** The commands of a block, each as the words a shell would pass on. */
const commands = (text: string): string[][] => text.replace(/\\\n\s*/g, ' ').split('\n').flatMap((line) => line.replace(/(^|\s)#.*$/, '').split(/\s(?:&&|\|\||\||;)\s/)).flatMap((c) => {
  const words = (c.match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) ?? []).map((w) => w.replace(/^(["'])([\s\S]*)\1$/, '$2')), i = words.findIndex((w) => /^(?:orrery|orrery-node(?:@.*)?)$/.test(w));
  return i < 0 || !words.slice(0, i).every((w) => /^(?:npx|-y|--yes|nohup|sudo|exec|\$|[A-Z_]+=.*)$/.test(w)) ? [] : [words.slice(i + 1)];
});
const all = blocks().flatMap(({ where, text }) => commands(text).map((words) => ({ where, words })));

describe('a command the docs hand out', () => {
  it('is one there is, and every option in it is in the help of that command', () => {
    assert.ok(all.length > 60, `${all.length} commands`);
    const wrong: string[] = [];
    for (const { where, words } of all) {
      const [name, second] = words, line = `${where}: orrery ${words.join(' ')}`;
      if (!name || name.startsWith('-')) continue;
      if (!COMMANDS.includes(name)) { wrong.push(`${line} (no such command)`); continue; }
      if (name === 'provider' && second && !second.startsWith('-') && !PROVIDER_COMMANDS.includes(second)) { wrong.push(`${line} (no such provider command)`); continue; }
      const own = words.includes('--') ? words.slice(0, words.indexOf('--')) : words, about = `${helpFor(HELP, 'orrery', name === 'provider' && second ? [name, second] : [name], 100_000) ?? ''}\n${HELP.slice(HELP.lastIndexOf('\n\n'))}`;
      for (const f of own.filter((w) => /^--[a-z]/.test(w)).map((w) => w.split('=')[0])) if (!new RegExp(`${f}(?![\\w-])`).test(about)) wrong.push(`${line} (${f} is not in its help)`);
    }
    assert.deepEqual(wrong, []);
  });

  it('is read as a shell reads it', () => {
    assert.deepEqual(commands("npx -y orrery-node ask --each ~/invoices --columns \"vendor, date\"   # a comment\n$ orrery router \\\n  --daily-cap 5\npbpaste | npx orrery-node check lease.pdf\norrery-web is a site"), [['ask', '--each', '~/invoices', '--columns', 'vendor, date'], ['router', '--daily-cap', '5'], ['check', 'lease.pdf']]);
  });
});

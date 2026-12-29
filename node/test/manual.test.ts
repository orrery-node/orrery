// `orrery docs "<question>"`: the help and the README of the release somebody runs, searched on their own computer.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ASKED, headings, lookIn, manualOf, manualText, moreOn, readmeParts } from '../src/manual.ts';
import { helpBlocks } from '../src/help.ts';
import { unknownCommand } from '../src/suggest.ts';

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const cli = read('../src/cli.ts'), from = cli.indexOf('const HELP = `');
const HELP = cli.slice(from + 14, cli.indexOf('`;\n', from)).replaceAll('${CLI}', 'orrery').replaceAll('\\`', '`');
const m = manualOf(HELP, read('../README.md'), 'orrery');
const run = (...args: string[]) => {
  const p = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'docs', ...args], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', env: { ...process.env, ORRERY_RPC_URL: 'http://127.0.0.1:9' } });
  return { code: p.status, out: p.stdout, err: p.stderr };
};

describe('orrery docs', () => {
  it('finds the line somebody needs who asks in words of their own', () => {
    const picks: [question: string, first: RegExp][] = [
      ['how do I set a daily cap', /^--daily-cap <usd>/], ['how do I stop my node', /^orrery leave /], ['take my node offline', /^orrery leave /],
      ['get my money back from a channel', /^orrery close /], ['use it with cursor', /^orrery connect /], ['change my prices', /^orrery provider price /],
      ['node without a public address', /--through <node/], ['does it start again after a reboot', /^--always-on/], ['hide names in my file', /^--keep-names/],
      ['withdraw what my node earned', /^orrery withdraw /], ['why is nobody asking my node', /^orrery provider check /], ['how do I update', /npm install -g orrery-node/],
      ['claude code', /^orrery run claude /], ['run it over tor', /^--tor/], ['log of requests', /`orrery router --keep none`/], ['what does it cost to list a node', /about 0\.012 SOL, once/],
      ['what happens when my laptop sleeps', /^Yes\. While the computer sleeps/], ['who can read my question', /^The computer that answers it/], ['can the node see my prompt', /^The computer that answers it/],
      ['how do I back up my wallet', /^Copy the folder `~\/\.orrery`/], ['do I pay for a failed answer', /^No\. Your router signs for an answer once it is there/], ['can I pay with sol', /^In USDC/], ['docker', /`orrery provider compose`/],
      ['how much does it cost', /^The price is the one asked by whoever runs the computer/], ['is my prompt stored', /never the question or the answer/], ['choose which node answers', /`x-orrery-provider`/],
      ['python', /^from anthropic import|\nfrom anthropic import/], ['charge my visitors', /--charge|orrery desk/],
    ];
    for (const [q, first] of picks) assert.match(lookIn(m, q)[0]?.says ?? '', first, q);
    assert.ok(lookIn(m, 'use the cheapest model').some((p) => p.says.includes(':cheap')));
    assert.deepEqual(lookIn(m, 'zxqv'), []);
    assert.ok(lookIn(m, 'the closest first, for the release you run').every((p) => !p.name.startsWith('orrery docs')), 'what it says of itself answers nothing');
  });

  it('knows people\u2019s words only for commands and parts there are', () => {
    const is = helpBlocks(HELP, 'orrery').flatMap((b) => [b.is.join(' '), ...b.options.map((o) => `${b.is.join(' ')} ${o.split(/[\s:]/)[0]}`)]);
    for (const k of Object.keys(ASKED)) assert.ok(is.includes(k) || headings(m).includes(k), k);
  });

  it('reads the README as text, and leaves what stands in code as it is', () => {
    const { parts, code } = readmeParts('# Name\nnot this\n\n## One\nA **bold** [link](https://x.example) and `--knows <url>` in it.\ngoes on\n\n```bash\nnpx one --two\n```\n\n| A | B |\n|---|---|\n| `x \\| y` | z |\n\n### Under\n- a\n- b\n\n## Two\n<p align="center">\nlast\n');
    assert.deepEqual(parts.map((p) => [p.name, p.says]), [['One', 'A bold link and `--knows <url>` in it. goes on\nnpx one --two\nA | B\n`x | y` | z'], ['One: Under', '- a'], ['One: Under', '- b'], ['Two', 'last']]);
    assert.deepEqual([...code], ['npx one --two']);
    assert.ok(m.parts.every((p) => !/<\/?(?:p align|a href|img |br>|h\d)/.test(p.says) && !p.says.includes('**')), 'no markup is left');
  });

  it('prints sentences to the width of the window and every command whole', () => {
    const found = lookIn(m, 'claude code'), text = manualText(found, m.code, 60);
    for (const l of text.split('\n')) assert.ok(l.length <= 60 || l.trim() === 'ANTHROPIC_BASE_URL=http://127.0.0.1:7171 ANTHROPIC_API_KEY=orrery claude', l);
    assert.match(text, /^orrery run claude .*\n {4}\S/, 'and what a command takes goes on, further in');
    assert.ok(text.includes('    ANTHROPIC_BASE_URL=http://127.0.0.1:7171 ANTHROPIC_API_KEY=orrery claude\n') || text.endsWith('    ANTHROPIC_BASE_URL=http://127.0.0.1:7171 ANTHROPIC_API_KEY=orrery claude'));
    assert.deepEqual(moreOn(found), ['orrery run claude --help', 'orrery run --help']);
    assert.doesNotMatch(text, / $/m);
  });

  it('answers on this computer, says which release it is from, and gives a program the text', () => {
    const { version } = JSON.parse(read('../package.json')) as { version: string };
    const said = run('how', 'do', 'I', 'stop', 'my', 'node'), none = run('zxqv'), json = run('daily cap', '--json'), bare = run();
    assert.deepEqual([said.code, none.code, json.code, bare.code], [0, 1, 0, 0]);
    assert.match(said.out, /^orrery leave \[--yes\]\n {2}take your node off the network/);
    assert.ok(said.err.includes(`From the help and the README of ${version}, found on this computer. Nothing was sent. All of a command: orrery leave --help.`), said.err);
    assert.match(none.err, /^Nothing in the help or the README of [\d.]+ has these words/);
    assert.equal(none.out, '');
    const j = JSON.parse(json.out) as { version: string; found: { in: string; all?: string; says: string }[] };
    assert.deepEqual([j.version, j.found[0]!.in, j.found[0]!.all], [version, 'orrery router', 'orrery router --help']);
    assert.equal(json.err, '');
    assert.match(bare.out, /The README has these parts:\n {2}Install\n/);
  });

  it('is the search the docs page has, and neither can reach anything', () => {
    assert.equal(read('../../web/src/lib/docsfor.ts'), read('../src/docsfor.ts'));
    assert.doesNotMatch(read('../src/docsfor.ts') + read('../src/manual.ts'), /fetch|https?:|localStorage|sessionStorage|node:/);
  });

  it('is named to whoever types a command there is not', () => {
    assert.equal(unknownCommand('deploy', 'orrery'), 'there is no orrery deploy. orrery --help lists every command, and orrery docs "<what you want to do>" finds the one for it');
    assert.doesNotMatch(unknownCommand('provder', 'orrery'), /orrery docs/);
  });
});

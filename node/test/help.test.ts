import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { helpFor } from '../src/help.ts';
import { asTyped, COMMANDS, PROVIDER_COMMANDS, saysCommands } from '../src/suggest.ts';

const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8'), from = cli.indexOf('const HELP = `');
const HELP = cli.slice(from + 14, cli.indexOf('`;\n', from)).replaceAll('${CLI}', 'orrery').replaceAll('\\`', '`');
const about = (...asked: string[]) => helpFor(HELP, 'orrery', asked) ?? '';

describe('the help of one command', () => {
  it('is about that command, with its options, and says where the rest is', () => {
    const said = about('join');
    assert.match(said, /^orrery join\n {2}your computer becomes a node/);
    for (const flag of ['--name', '--through', '--paid-by', '--carry', '--always-on']) assert.ok(said.includes(flag), flag);
    assert.ok(!/orrery (router|withdraw|provider)/.test(said), said);
    assert.match(said, /\n\nEvery command, and what works with all of them: orrery --help$/);
    assert.ok(said.split('\n').length < 20, 'it fits on a screen');
  });

  it('is there for every command this CLI has', () => {
    // `help` and `version` are the help and the version; `provider show` is an old name of status.
    for (const c of COMMANDS.filter((x) => !['help', 'version'].includes(x))) assert.match(about(c), new RegExp(`^orrery ${c}\\b`), c);
    for (const c of PROVIDER_COMMANDS.filter((x) => x !== 'show')) assert.match(about('provider', c), new RegExp(`^orrery provider ${c}\\b`), c);
  });

  it('says every form a command has, and every command under a word that has some', () => {
    assert.deepEqual(about('close').split('\n').filter((l) => l.startsWith('orrery')), ['orrery close <channel> --wallet <keypair.json>', 'orrery close <channel> --wallet <keypair.json> --finish']);
    assert.ok(['init', 'start', 'status', 'payouts'].every((c) => about('provider').includes(`orrery provider ${c}`)));
  });

  it('passes over what is no part of a command, and leaves a word it does not know to the whole help', () => {
    assert.equal(about('close', '7UHev'), about('close'));
    assert.equal(about('provider', 'strat'), about('provider'));
    assert.equal(helpFor(HELP, 'orrery', ['nonsense']), null);
    assert.equal(helpFor(HELP, 'orrery', []), null);
  });

  it('keeps every word of the help, folded to the width of the terminal', () => {
    const words = (s: string) => s.split(/\s+/).filter(Boolean);
    const block = HELP.slice(HELP.indexOf('  orrery leave '), HELP.indexOf('  orrery wallet new ['));
    for (const width of [40, 72, 100]) {
      const said = helpFor(HELP, 'orrery', ['leave'], width)!;
      assert.deepEqual(words(said.split('\n\n')[0]), words(block));
      const longest = Math.max(...words(said).map((w) => w.length)) + 8;
      assert.ok(said.split('\n').every((l) => l.length <= Math.max(width, longest)), said);
    }
  });
});

describe('a command named in what this CLI says', () => {
  const NPX = 'npx -y orrery-node';

  it('is the one the person can type: with npx there is no orrery on their computer', () => {
    assert.equal(asTyped('next: orrery provider check --config p.json, or orrery join', NPX), 'next: npx -y orrery-node provider check --config p.json, or npx -y orrery-node join');
    assert.equal(asTyped('(orrery wallet new) `orrery doctor` "orrery --help"', NPX), '(npx -y orrery-node wallet new) `npx -y orrery-node doctor` "npx -y orrery-node --help"');
    assert.equal(asTyped('orrery provider check', 'orrery'), 'orrery provider check');
  });

  it('is changed nowhere else: a path, a package, a word that is no command, a line that says npx already', () => {
    for (const line of [`${NPX} join --always-on`, '/Users/ada/.orrery provider.json', 'npx -y orrery-node@latest join', 'com.orrery join', 'there is no orrery provder', 'the orrery nodes', 'an orrery join-up', '/bin/orrery join']) assert.equal(asTyped(line, NPX), line);
  });

  it('is left alone in output that is data or somebody else\u2019s words', () => {
    for (const a of [['join'], ['provider', 'start'], ['doctor'], ['withdraw', '--to', 'x'], ['--help'], []]) assert.ok(saysCommands(a), a.join(' '));
    for (const a of [['agent', 'x'], ['mcp'], ['connect', 'codex'], ['provider', 'compose', '--print'], ['provider', 'status', '--json'], ['spend', '--csv']]) assert.ok(!saysCommands(a), a.join(' '));
  });

  it('comes out that way when npx started it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'typed-'));
    try {
      mkdirSync(join(dir, '_npx'));
      // What tells npx is the folder the command was started from; a junction needs no rights on Windows.
      symlinkSync(fileURLToPath(new URL('../src', import.meta.url)), join(dir, '_npx', 'src'), 'junction');
      const said = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', join(dir, '_npx', 'src', 'cli.ts'), ...args], { encoding: 'utf8', cwd: fileURLToPath(new URL('..', import.meta.url)) });
      assert.match(said('leave', '--help').stdout, /^npx -y orrery-node leave \[--yes\]\n/);
      assert.equal(said('provdr').stderr.trim(), 'there is no orrery provdr. Did you mean npx -y orrery-node provider? npx -y orrery-node --help lists every command');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

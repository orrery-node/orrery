import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { helpFor } from '../src/help.ts';
import { COMMANDS, PROVIDER_COMMANDS } from '../src/suggest.ts';

const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8'), from = cli.indexOf('const HELP = `');
const HELP = cli.slice(from + 14, cli.indexOf('`;\n', from)).replaceAll('${CLI}', 'orrery').replaceAll('\\`', '`');
const about = (...asked: string[]) => helpFor(HELP, 'orrery', asked) ?? '';

describe('the help of one command', () => {
  it('is about that command, with its options, and says where the rest is', () => {
    const join = about('join');
    assert.match(join, /^orrery join\n {2}your computer becomes a node/);
    for (const flag of ['--name', '--through', '--paid-by', '--carry', '--always-on']) assert.ok(join.includes(flag), flag);
    assert.ok(!/orrery (router|withdraw|provider)/.test(join), join);
    assert.match(join, /\n\nEvery command, and what works with all of them: orrery --help$/);
    assert.ok(join.split('\n').length < 20, 'it fits on a screen');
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

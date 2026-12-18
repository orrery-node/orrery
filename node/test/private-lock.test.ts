import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { LOCK, LOCK_CMD } from '../../web/src/lib/private-lock.ts';

// The private inference page lists the switches that keep a router private. Each one is held to the router's own help.
describe('the private inference page on keeping a router private', () => {
  const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
  const help = (flag: string) => {
    const line = cli.split('\n').find((l) => l.trimStart().startsWith(`${flag} `));
    assert.ok(line, `${flag} is in the router's help`);
    return line!;
  };
  const name = (flag: string) => flag.split(' ')[0];

  it('lists only switches the router has, each read where the router starts', () => {
    for (const { flag } of LOCK) {
      help(name(flag));
      const word = name(flag).slice(2);
      assert.ok(cli.includes(`has('${word}')`) || cli.includes(`flag('${word}'`), `${flag} is read by orrery router`);
    }
  });

  it('says what each switch does in the words of the router\'s help', () => {
    const does = (flag: string) => LOCK.find((r) => name(r.flag) === flag)!.does;
    assert.match(help('--private-only'), /no suffix or header can turn it off/);
    assert.match(does('--private-only'), /No suffix or header turns it off/);
    assert.match(help('--agent-route'), /inbox=private/);
    assert.match(does('--agent-route'), /x-orrery-agent/);
    assert.match(readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8'), /'x-orrery-agent'/);
    assert.match(help('--trust-first-image'), /orrery enclaves --accept/);
    assert.match(does('--trust-first-image'), /orrery enclaves --accept/);
  });

  it('gives a command made only of those switches', () => {
    const words = LOCK_CMD.split(' ');
    assert.deepEqual(words.slice(0, 2), ['orrery', 'router']);
    for (const w of words.slice(2)) assert.ok(LOCK.some((r) => name(r.flag) === w), `${w} is in the table`);
  });

  it('shows the table and the command on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /Keep your router private/);
    assert.match(page, /LOCK\.map/);
    assert.match(page, /LOCK_CMD/);
  });
});

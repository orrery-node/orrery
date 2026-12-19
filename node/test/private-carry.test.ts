import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { PATTERNS, listedIn, parseSealWords, refusedForLine, sealedForLine, sealedForListedLine } from '../src/router/secrets.ts';
import { CARRY, CARRY_KINDS, CARRY_LISTED, CARRY_NOTE, CARRY_REFUSED, CARRY_SEALED, CARRY_WORDS } from '../../web/src/lib/private-carry.ts';

// The private inference page shows how a router seals a request by what it carries. The flags, their environment
// variables, the kinds of secret and the router's own lines are held here to the code.
const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
const kind = (id: string) => PATTERNS.find((p) => p.id === id)!;

describe('the private inference page on sealing a request by what it carries', () => {
  it('names the router\'s flags and their environment variables', () => {
    for (const { flag, env } of CARRY) {
      const line = cli.split('\n').find((l) => l.trimStart().startsWith(`${flag} `));
      assert.ok(line, flag);
      assert.ok(line!.includes(`(env ${env})`), `${flag} env ${env}`);
    }
    assert.match(cli, /has\('seal-secrets'\) \|\| process\.env\.ORRERY_SEAL_SECRETS === '1'/);
  });

  it('lists every kind of secret the router looks for, and only those', () => {
    assert.deepEqual([...CARRY_KINDS].sort(), PATTERNS.map((p) => p.name).sort());
  });

  it('quotes the router\'s own lines', () => {
    assert.equal(CARRY_SEALED, sealedForLine(kind('anthropic-key'), 'llama-3.3-70b'));
    assert.equal(CARRY_REFUSED, refusedForLine(kind('private-key'), 'deepseek-v3'));
    assert.equal(CARRY_LISTED, sealedForListedLine(2, 'llama-3.3-70b'));
    assert.match(CARRY_NOTE, /never the value or the term/);
    for (const l of [CARRY_SEALED, CARRY_LISTED]) assert.match(l, /is not logged$/);
  });

  it('shows a word list the router reads the way the page says', () => {
    const terms = parseSealWords(CARRY_WORDS);
    assert.deepEqual(terms.map((t) => t.line), [2, 3, 4]);
    const ask = (content: string) => ({ model: 'llama-3.3-70b', messages: [{ role: 'user', content }] });
    assert.equal(listedIn(ask('Draft the renewal for halcyon freight.'), terms), 2);
    assert.equal(listedIn(ask('Write about falconry.'), terms), null);
    assert.equal(listedIn(ask('Chase invoice INV-204517.'), terms), 4);
  });

  it('shows it on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /Seal by what a request carries/);
    for (const k of ['CARRY_NOTE', 'CARRY_WORDS', 'CARRY_SEALED', 'CARRY_REFUSED', 'CARRY_LISTED']) assert.match(page, new RegExp(`\\{${k}\\}`), k);
    assert.match(page, /CARRY\.map/);
    assert.match(page, /CARRY_KINDS\.join/);
  });
});

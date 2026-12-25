import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { MAX_CHECK_AGE_HEADER } from '../src/router/check-age.ts';
import { PRIVATE_CHECKS, checksHeading } from '../../web/src/lib/private-checks.ts';
import { SEALED_HEADER } from '../../web/src/lib/private-in-code.ts';
import { LOCK } from '../../web/src/lib/private-lock.ts';
import { REFUSALS } from '../../web/src/lib/private-refusals.ts';
import { SERVE_CHECK, SERVE_ROWS } from '../../web/src/lib/private-serve.ts';

// The README on npm and on GitHub says what private inference is. Every name it gives is held here to the code and to
// the /private page: the checks the router runs, the header it sets, the refusal, the switches, the routes, the
// command and the panel that show the enclaves, and the settings that serve sealed prompts.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const npm = read('../README.md');
const github = read('../../README.md');
const server = read('../src/router/server.ts');
const cli = read('../src/cli.ts');
const routerConsole = read('../src/router/console.ts');

function section(readme: string): string {
  const at = readme.indexOf('\n## Private inference\n');
  assert.ok(at >= 0, 'the README has a Private inference section');
  const end = readme.indexOf('\n## ', at + 1);
  return readme.slice(at, end < 0 ? undefined : end);
}

const text = section(npm);
const codeNames = [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

describe('the Private inference section of the README', () => {
  it('is the same on npm and on GitHub, and the GitHub contents link to it', () => {
    assert.equal(section(github), text);
    assert.match(github, /- \[Private inference\]\(#private-inference\)/);
  });

  it('names every check the router runs, as many as the /private page counts', () => {
    const count = checksHeading().split(' ')[0].toLowerCase();
    assert.ok(text.includes(`checks ${count} things itself`));
    for (const c of PRIVATE_CHECKS) {
      const phrase = c.title.replace(/\u2019/g, "'");
      assert.ok(text.includes(phrase.charAt(0).toLowerCase() + phrase.slice(1)), phrase);
    }
  });

  it('names the header the router sets on a sealed answer, and the two beside it', () => {
    assert.ok(text.includes(`\`${SEALED_HEADER}: 1\``));
    const line = server.slice(server.indexOf('const enclaveHeaders'), server.indexOf('\n', server.indexOf('const enclaveHeaders')));
    for (const h of ['x-orrery-enclave', 'x-orrery-enclave-checked']) {
      assert.ok(codeNames.includes(h), h);
      assert.ok(line.includes(`'${h}'`), h);
    }
  });

  it('gives the refusal the router gives when no verified enclave serves the model', () => {
    const row = REFUSALS.find((r) => r.when.startsWith('the model is named with :private'));
    assert.ok(row);
    assert.ok(text.includes(`\`${row.back}\``));
  });

  it('names only API routes the router serves', () => {
    for (const route of ['/v1/chat/completions', '/v1/messages', '/v1/responses']) {
      assert.ok(codeNames.includes(route), route);
      assert.ok(server.includes(`url.pathname === '${route}'`), route);
    }
  });

  it('names only router switches the CLI has and the /private page lists', () => {
    const flags = codeNames.flatMap((n) => n.match(/--[a-z-]+/g) ?? []);
    assert.deepEqual(flags, ['--private-only', '--private-models', '--agent-route', '--config']);
    for (const f of ['--private-only', '--private-models', '--agent-route']) {
      assert.match(cli, new RegExp(`\\n\\s+${f} `), f);
      assert.ok(LOCK.some((r) => r.flag.startsWith(f)), f);
    }
    assert.ok(codeNames.includes('--agent-route inbox=private') || text.includes('`--agent-route inbox=private`'));
    assert.ok(LOCK.some((r) => r.flag === '--agent-route inbox=private'));
    assert.ok(codeNames.includes(MAX_CHECK_AGE_HEADER));
  });

  it('points to the command and the console panel that show every enclave', () => {
    assert.ok(codeNames.includes('orrery enclaves'));
    assert.match(cli, /cmd === 'enclaves'/);
    assert.ok(text.includes('the Enclaves panel of the router console'));
    assert.ok(routerConsole.includes('<h2>Enclaves</h2>'));
  });

  it('names the seven settings that serve sealed prompts and the check that says where they go', () => {
    const keys = codeNames.filter((n) => /^(tee|upstream)\.|^dataDir$/.test(n));
    assert.deepEqual([...keys].sort(), SERVE_ROWS.map((r) => r.key).sort());
    assert.ok(codeNames.includes(SERVE_CHECK));
    assert.match(cli, /sub === 'check'/);
  });
});

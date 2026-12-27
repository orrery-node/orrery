import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INTEGRATIONS, ROUTER_CMD, WALLETLESS } from '../../web/src/data/integrations.ts';
import { AGENT_PY, FREE_ROUTER, PY_IMPORT, PY_IMPORT_WAS, PY_SWAP, REVIEW_YML } from '../../web/src/lib/askline.ts';
import { TAKES } from '../../web/src/lib/take.ts';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const free = WALLETLESS.flatMap((w) => w.blocks.map((b) => b.code));

describe('/integrations starts with no wallet', () => {
  it('asks nobody for a wallet, an account or a key in the lines it shows first', () => {
    for (const code of free) assert.doesNotMatch(code, /--wallet|--pay\b|id\.json|solana config|sk-(?!none)/, code);
    for (const w of WALLETLESS) assert.ok(w.blocks.some((b) => b.code.includes('orrerynode.com')) || w.blocks.some((b) => /'orrerynode\.com'/.test(b.code)), `${w.name}: who pays is in the lines`);
    assert.match(read('web/src/components/IntegrationPicker.tsx'), /useState\(false\);[\s\S]*aria-pressed=\{!own\}.*>No wallet</, 'and it is the side that is open');
  });

  it('opens the local address before a tool is pointed at it', () => {
    for (const w of WALLETLESS) {
      const at = w.blocks.findIndex((b) => b.code.includes('127.0.0.1:7171')), opened = w.blocks.findIndex((b) => b.code === FREE_ROUTER);
      assert.equal(at > 0 && opened === 0, at !== -1, w.name);
    }
    const flags = read('node/src/cli.ts');
    for (const f of [...FREE_ROUTER.matchAll(/--([a-z-]+)/g), ...ROUTER_CMD.matchAll(/--([a-z-]+)/g)]) assert.ok(flags.includes(f[1]), f[0]);
  });

  it('names what ask.py and the package really have', () => {
    const file = read('web/public/ask.py');
    for (const [, name] of free.join('\n').matchAll(/from ask import (\w+)/g)) assert.match(file, new RegExp(`^(class|def) ${name}\\b`, 'm'), name);
    assert.ok(free.includes(AGENT_PY) && read('web/src/app/docs/page.tsx').includes('{AGENT_PY}'), 'the same agent example as in the docs');
  });

  it('plays the real terminal under each tool that was recorded', () => {
    const page = read('web/src/app/integrations/page.tsx'), shown = [...page.matchAll(/(\w+): <Filmed key="(\w+)" of="(\w+)" \/>/g)];
    assert.deepEqual(shown.map((m) => m[1]), ['python', 'javascript', 'terminal']);
    for (const [, id, key, of] of shown) {
      assert.ok(WALLETLESS.some((w) => w.id === id) && key === id, id);
      assert.ok(of in TAKES, of);
    }
  });

  it('is how the docs begin too: ask, open the address, and only then a wallet', () => {
    const docs = read('web/src/app/docs/page.tsx'), quick = docs.slice(docs.indexOf('<H2 id="quickstart"'), docs.indexOf('<H2 id="install"'));
    const at = ['{ASK_LINE}', '{FREE_ROUTER}', 'href="/integrations"', '<b>Fund</b>'].map((t) => quick.indexOf(t));
    assert.ok(at.every((n) => n > 0) && Math.max(...at.slice(0, 3)) < at[3], at.join(' '));
  });

  it('says the limits the site keeps to', () => {
    const page = read('web/src/app/integrations/page.tsx'), route = read('web/src/app/api/try/route.ts');
    assert.match(page, /five questions every ten minutes/);
    assert.match(route, /const PER_IP = ASKS\.questions;\nconst WINDOW_MS = ASKS\.minutes \* 60_000;/);
    assert.match(read('web/src/lib/free.ts'), /ASKS = \{ questions: 5, minutes: 10 \}/);
    assert.match(page, /\$\{LONGEST\.question \/ 1024\} KB/);
  });

  it('is what the home page leads to, from the one line that changes and the terminal it was changed in', () => {
    const home = read('web/src/app/page.tsx'), at = home.indexOf('id="keep"'), keep = home.slice(at, home.indexOf('</section>', at));
    assert.ok(at > 0 && at < home.indexOf('id="how"'), 'before the parts that need a wallet');
    for (const part of ['{PY_IMPORT_WAS}', '{PY_IMPORT}', '<Filmed of="python" />', 'href="/integrations"', 'href="/ask.py"']) assert.ok(keep.includes(part), part);
    assert.equal(PY_SWAP.split('\n')[0], `${PY_IMPORT}  # was: ${PY_IMPORT_WAS}`);
    const typed = JSON.parse(read('web/public/takes/python.json')) as { steps: [number, [number, [string][]][], unknown][] };
    const words = typed.steps.flatMap(([, lines]) => lines.map(([, line]) => line.map((r) => r[0]).join('')));
    for (const line of [PY_IMPORT, PY_IMPORT_WAS]) assert.ok(words.some((w) => w.includes(line)), `the recording shows it: ${line}`);
  });

  it('reviews a pull request with the token GitHub gives the step and nothing else, and never blocks one', () => {
    assert.ok(free.includes(REVIEW_YML));
    assert.match(REVIEW_YML, /^on: pull_request$/m, 'pull_request_target would hand a stranger\u2019s change a token that writes');
    assert.match(REVIEW_YML, /^permissions: \{ contents: read, pull-requests: write \}$/m);
    assert.deepEqual([...REVIEW_YML.matchAll(/\$\{\{ (.*?) \}\}/g)].map((m) => m[1]), ['github.event.number', 'github.repository', 'github.token']);
    assert.match(REVIEW_YML, /continue-on-error: true/);
    for (const step of ['gh pr diff $PR', '| npx -y orrery-node ask --paid-by orrerynode.com', '| gh pr comment $PR --body-file -']) assert.ok(REVIEW_YML.includes(step), step);
  });

  it('gives each tool one place in its list', () => {
    for (const list of [WALLETLESS, INTEGRATIONS]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
    for (const w of WALLETLESS) assert.equal(new Set(w.blocks.map((b) => b.where)).size, w.blocks.length, w.name);
  });

  it('sends Cursor to the tool its agent can use, and never to an address its servers cannot reach', () => {
    for (const path of ['README.md', 'web/src/app/docs/page.tsx', 'web/src/data/integrations.ts', 'web/src/app/page.tsx']) assert.doesNotMatch(read(path), /Override OpenAI Base URL|router: Cursor/, path);
    const cursor = INTEGRATIONS.find((x) => x.id === 'cursor')!;
    assert.deepEqual(JSON.parse(cursor.code).mcpServers.orrery.args, ['-y', 'orrery-node', 'mcp', '--router', 'http://127.0.0.1:7171']);
  });
});

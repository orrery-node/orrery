// The guide at orrerynode.com/node.md is followed by an agent without a second look, so what it types has to exist, and
// the things it must leave to its person have to be said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AGENT_LINE, JOIN_FROM, NODE_MD } from '../../web/src/lib/node-md.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const cli = read('../src/cli.ts');
const help = cli.slice(cli.indexOf('const HELP = `'), cli.indexOf('`;\n', cli.indexOf('const HELP = `'))).replaceAll('${CLI}', 'orrery');
/** The commands of the package in the guide, in its code blocks and inside its sentences. */
const typed = [...NODE_MD.matchAll(/npx -y orrery-node ([^`\n]+)/g)].map((m) => m[1].trim());

test('every command in the guide is one the CLI lists, with flags it lists', () => {
  assert.ok(typed.length >= 9, `${typed.length} commands`);
  for (const line of typed) {
    const words = line.split(' ').filter((w) => !w.startsWith('<') && !w.startsWith('"'));
    if (words[0] === '--version') { assert.match(help, /--version /); continue; }
    const name = words.slice(0, /^(wallet|provider)$/.test(words[0]) ? 2 : 1).join(' ');
    assert.ok(help.includes(`orrery ${name}`), `the CLI lists orrery ${name}`);
    for (const f of words.filter((w) => w.startsWith('--'))) assert.ok(help.includes(f), `${f} of "${line}" is in the help`);
  }
});

test('the guide says the Node.js release the package asks for', () => {
  const wants = (JSON.parse(read('../package.json')) as { engines: { node: string } }).engines.node.replace('>=', '');
  assert.ok(NODE_MD.includes(`It needs Node.js ${wants} or later.`));
});

test('the two addresses it calls on the site exist and read the field it sends', () => {
  const calls = [...NODE_MD.matchAll(/curl -s https:\/\/orrerynode\.com(\/api\/[a-z]+) .*-d '\{"([a-z]+)":/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(calls, [['/api/outside', 'address'], ['/api/first', 'node']]);
  for (const [path, field] of calls) {
    const route = read(`../../web/src/app${path}/route.ts`);
    assert.match(route, /export async function POST/);
    assert.ok(route.includes(`body?.${field}`), `${path} reads ${field}`);
  }
});

test('money, the wallet’s key and the computer stay with the person', () => {
  const before = NODE_MD.slice(0, NODE_MD.indexOf('## 1.'));
  for (const said of ['They send it. You never do.', 'Do not open it, print it, copy it or put it in a message.', 'needs that owner\'s permission', 'Do not install a model server, download a model, open a port', 'Nothing here needs sudo.', 'Do not promise an income.'])
    assert.ok(before.includes(said), said);
  assert.ok(NODE_MD.indexOf('ask once more') < NODE_MD.indexOf('provider register'), 'it asks again before the listing is paid for');
  assert.doesNotMatch(NODE_MD, /cat ~|sudo [a-z]|secret/);
});

test('one command from the release that has it, and four before', () => {
  assert.match(JOIN_FROM, /^1\.\d+\.0$/);
  const [one, four] = [NODE_MD.slice(NODE_MD.indexOf('## 2.'), NODE_MD.indexOf('## 3.')), NODE_MD.slice(NODE_MD.indexOf('## 3.'), NODE_MD.indexOf('## 4.'))];
  assert.ok(one.includes(`From ${JOIN_FROM}`) && one.includes('orrery-node join --name') && !one.includes('provider init'));
  assert.ok(four.includes(`Before ${JOIN_FROM}`) && four.includes('provider init') && !four.includes('orrery-node join'));
  assert.ok(one.includes('`listed on Solana`') && read('../src/provider/join.ts').includes('`listed on Solana: '), 'the words it waits for are the ones join prints');
});

test('the run page shows the line, and the guide is where the line points', () => {
  const page = read('../../web/src/app/run/page.tsx');
  assert.equal((page.match(/\{AGENT_LINE\}/g) ?? []).length, 2, 'shown and copied');
  assert.match(AGENT_LINE, /^Read https:\/\/orrerynode\.com\/node\.md and /);
  assert.ok(existsSync(new URL('../../web/src/app/node.md/route.ts', import.meta.url)));
  assert.doesNotMatch(NODE_MD + AGENT_LINE, /[\u3131-\ud79d]|undefined/);
});

// /run says which model fits a computer and the lines to type. A visitor who follows it meets `orrery join` next, which
// picks a model by the same memory: the two have to name the same one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstModel, FIRST_MODELS } from '../src/provider/init.ts';
import { modelAsk } from '../src/provider/join.ts';
import { COMPUTERS, INSTALL, osOf, toComputer } from '../../web/src/lib/first-computer.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the page and the join command pick the same model for the same memory', () => {
  for (const c of COMPUTERS) {
    const bytes = c.memoryGb * 2 ** 30;
    assert.deepEqual([c.model, c.gb], firstModel(bytes), `${c.label}`);
    assert.ok(modelAsk(null, { memoryBytes: bytes }).includes(`ollama pull ${c.model}`), `join asks for ${c.model} at ${c.label}`);
    assert.ok(c.gb * 1e9 * 2 <= bytes, `${c.model} leaves half of ${c.label} free, as the page says`);
  }
});

test('every model a computer can be given is on the page, and the sizes go up', () => {
  assert.deepEqual([...new Set(COMPUTERS.map((c) => c.model))].reverse(), FIRST_MODELS.map(([m]) => m));
  assert.deepEqual(COMPUTERS.map((c) => c.memoryGb), [...COMPUTERS.map((c) => c.memoryGb)].sort((a, b) => a - b));
});

test('what a phone sends has the whole command and a link to the lines', () => {
  const command = 'npx -y orrery-node join --paid-by orrerynode.com';
  const it = toComputer(command);
  assert.ok(it.text.endsWith(command), 'nothing after the command, so it can be copied to the end');
  assert.equal(it.url, 'https://orrerynode.com/run#start');
  assert.match(read('../../web/src/components/StartHere.tsx'), /id="start"/);
});

test('the lines name everything a bare computer lacks, with the Node.js the package asks for', () => {
  const lines = read('../../web/src/components/StartHere.tsx');
  const wants = (JSON.parse(read('../package.json')) as { engines: { node: string } }).engines.node.replace('>=', '');
  assert.ok(lines.includes(`Node.js ${wants} or newer`));
  // One line for each system, with Ollama in it, and Node.js in it or a word on where it comes from.
  assert.deepEqual(INSTALL.map((x) => x.os), ['Windows', 'Mac', 'Linux']);
  for (const x of INSTALL) {
    assert.match(x.line, /ollama/i, x.os);
    assert.match(`${x.line} ${x.then}`, /node/i, x.os);
    assert.doesNotMatch(x.line, /sudo|\n/, x.os);
  }
  assert.match(INSTALL[0]!.line, /OpenJS\.NodeJS\.LTS/);
  assert.ok(lines.indexOf('nodejs.org') < lines.indexOf('{command}</code>') && lines.indexOf('ollama.com/download') < lines.indexOf('{pull}</code>'), 'what to install comes before what to type');
});

test('the page starts on the system it is read on, and on Windows where that says nothing', () => {
  const on = (ua: string) => INSTALL[osOf(ua)]!.os;
  assert.equal(on('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36'), 'Windows');
  assert.equal(on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.0 Safari/605.1.15'), 'Mac');
  assert.equal(on('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36'), 'Linux');
  assert.equal(on('Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'), 'Windows');
  assert.equal(on('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'), 'Windows');
  assert.equal(on(''), 'Windows');
});

test('the page gives the picker the command it shows on its first screen', () => {
  const page = read('../../web/src/app/run/page.tsx');
  assert.match(page, /<StartHere command=\{init\} paid=\{free > 0\} pulls=\{has\(PULLS_FROM\)\} share=\{share && /);
  assert.match(page, /<SendToComputer command=\{init\} \/>/);
  assert.doesNotMatch(page, /href="#steps"[^>]*>Run a node/);
});

test('the page leaves the download to orrery join only once the release that does it is on npm', () => {
  const page = read('../../web/src/app/run/page.tsx'), lines = read('../../web/src/components/StartHere.tsx');
  assert.match(page, /const PULLS_FROM = '1\.17\.0';/);
  assert.match(lines, /\{!pulls && \(\s*<li>\s*<b>Give Ollama a model that fits<\/b>/, 'until then the model is a step of its own');
  assert.match(lines, /\{pulls && <p aria-live="polite">It asks once, then has Ollama download/);
});

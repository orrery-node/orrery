import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { HOME_DIR } from '../src/brand.ts';
import { pinsUnreadableLine } from '../src/router/registry.ts';
import { keyFileLine } from '../src/provider/key-file.ts';
import { SERVE_CONFIG } from '../../web/src/lib/private-serve.ts';
import {
  KEPT,
  KEPT_NODE_PATH,
  KEPT_NODE_SAYS,
  KEPT_NOTE,
  KEPT_OWNER,
  KEPT_ROUTER_PATH,
  KEPT_ROUTER_SAYS,
} from '../../web/src/lib/private-kept.ts';

// The private inference page's section on what a router and a node keep through a crash or a cut file: its two lines
// are the ones the code says, at the paths a router keeps by default and the dataDir the page sets for an enclave node.
describe('the private inference page on a crash or a cut file', () => {
  it('quotes the router’s line for a cut pins.json word for word, at the path a router keeps it by default', () => {
    assert.equal(KEPT_ROUTER_PATH, `~/${HOME_DIR}/router/pins.json`);
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.match(cli, /home\('router', 'pins\.json'\)/);
    const registry = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
    assert.match(registry, /const keptAs = `\$\{pinPath\}\.unreadable`;/);
    assert.equal(KEPT_ROUTER_SAYS, pinsUnreadableLine(KEPT_ROUTER_PATH, `${KEPT_ROUTER_PATH}.unreadable`, 21));
    assert.match(KEPT_ROUTER_SAYS, /nothing sent in the clear$/);
  });

  it('quotes the node’s line for a cut enclave.key word for word, in the dataDir the page sets', () => {
    const cfg = JSON.parse(SERVE_CONFIG) as { dataDir: string };
    assert.equal(KEPT_NODE_PATH, `${cfg.dataDir}/enclave.key`);
    assert.equal(KEPT_NODE_SAYS, keyFileLine(KEPT_NODE_PATH, 'enclave', 40));
    assert.match(KEPT_NODE_SAYS, /The node makes no new key over it\.$/);
  });

  it('gives each file what its code does when it is cut off', () => {
    const rows = new Map(KEPT.map((r) => [r.file, r]));
    assert.deepEqual([...rows.keys()], ['pins.json', 'enclave.key', 'wire.key', 'wire-mlkem.key', 'channels, vouchers']);
    assert.match(rows.get('pins.json')!.cut, /kept as pins\.json\.unreadable/);
    assert.match(rows.get('pins.json')!.cut, /own record of answers/);
    assert.match(rows.get('enclave.key')!.cut, /makes no new key over it/);
    assert.match(rows.get('enclave.key')!.cut, /orrery provider attest/);
    assert.ok(keyFileLine('x', 'enclave', 0).includes('run orrery provider attest again'));
    assert.match(rows.get('wire.key')!.cut, /start the node again/);
    assert.ok(keyFileLine('x', 'wire', 0).includes('start the node again: it makes a new one'));
    assert.match(rows.get('wire-mlkem.key')!.cut, /as for wire\.key: .*start the node again/);
    assert.match(readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8'), /existsSync\(mlkemPath\) \? readMlkemKey\(mlkemPath\) : mlkemKey\(\)/);
    assert.match(rows.get('channels, vouchers')!.cut, /never half a file/);
    const keys = readFileSync(new URL('../src/keys.ts', import.meta.url), 'utf8');
    assert.match(keys, /export function writePrivate\(path: string, body: string\): void/);
    assert.match(KEPT_NOTE, /none of them falls back to sending anything in the clear/);
    assert.match(KEPT_OWNER, /readable by its owner only/);
  });

  it('is on the page, with both lines under the table', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /<h2 className="brn__h2">Through a crash or a cut file<\/h2>/);
    assert.match(page, /\{`\$\{KEPT_ROUTER_SAYS\}\\n\\n\$\{KEPT_NODE_SAYS\}`\}/);
    assert.ok(page.indexOf('Through a crash or a cut file') < page.indexOf('Serve sealed prompts'));
  });
});

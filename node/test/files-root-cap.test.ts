import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { filesRootCap } from '../src/router/console.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const OTHER = '437bf02d' + '0'.repeat(52) + '4478';
const LLAMA = '9a0c55e1' + '3'.repeat(56);

const iron = { name: 'Ironbridge Compute', address: 'IRON1111', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }, { model: 'llama-3.3-70b', root: LLAMA }] };
const vault = { name: 'Vault Nine', address: 'VAULT222', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
const halo = { name: null, address: 'HALO3333abcdef', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
const beacon = { name: 'Beacon Lanes', address: 'BEACON44' };

describe('the router console on the files root each node states', () => {
  it('names the first 8 hex digits of the root for each model and the other nodes that state the same one', () => {
    const all = [iron, vault, beacon];
    assert.equal(filesRootCap(iron, all), ' <span class=cap>gpt-oss-120b files root 1db62946, the same files as Vault Nine · llama-3.3-70b files root 9a0c55e1</span>');
    assert.equal(filesRootCap(vault, all), ' <span class=cap>gpt-oss-120b files root 1db62946, the same files as Ironbridge Compute</span>');
  });

  it('names a node with no name by the start of its address, and lists every node stating the same root', () => {
    assert.equal(filesRootCap(vault, [iron, vault, halo]), ' <span class=cap>gpt-oss-120b files root 1db62946, the same files as Ironbridge Compute, HALO3333</span>');
  });

  it('says only the root where no other node states it, and nothing for a node that states none', () => {
    const other = { ...vault, filesRoots: [{ model: 'gpt-oss-120b', root: OTHER }] };
    assert.equal(filesRootCap(other, [iron, other]), ' <span class=cap>gpt-oss-120b files root 437bf02d</span>');
    assert.equal(filesRootCap(beacon, [iron, vault, beacon]), '');
    assert.equal(filesRootCap({ filesRoots: [] }, []), '');
  });

  it('does not count the same root stated for another model as the same files', () => {
    const elsewhere = { name: 'Elsewhere', address: 'ELSE5555', filesRoots: [{ model: 'qwen3-32b', root: GPT }] };
    assert.equal(filesRootCap(vault, [vault, elsewhere]), ' <span class=cap>gpt-oss-120b files root 1db62946</span>');
  });

  it('escapes what a node names', () => {
    const odd = { name: 'A<b>&"', address: 'ODD66666', filesRoots: [{ model: 'gpt-oss-120b', root: GPT }] };
    assert.equal(filesRootCap(vault, [vault, odd]), ' <span class=cap>gpt-oss-120b files root 1db62946, the same files as A&lt;b&gt;&amp;&quot;</span>');
  });

  it('is inlined in the page beside the model count, in a column that wraps, from filesRoots in /orrery/status', () => {
    const page = readFileSync(new URL('../src/router/console.ts', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.ok(page.includes('const filesRootCap=${filesRootCap.toString()};'));
    assert.ok(page.includes("'</td><td class=reach>'+p.models+holderModelsCap(p)+filesRootCap(p,s.providers)+'</td>"));
    assert.match(page, /td\.reach\{white-space:normal;[^}]*max-width:420px\}/);
    assert.match(server, /\{ filesRoots: e\.manifest!\.models\.filter\(\(m\) => m\.weights\?\.root\)\.map\(\(m\) => \(\{ model: m\.id, root: m\.weights!\.root! \}\)\) \}/);
  });
});

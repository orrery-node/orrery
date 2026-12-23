import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { enclaveKeyRestLine, keyRestOf, keyRestStartLine, keyRestStatusSentence } from '../src/provider/key-rest.ts';
import { LINUX_PATHS } from './on-windows.ts';

// A node in an enclave says where the key that opens sealed prompts sits without provider check: once in its log when
// it starts and in provider status, from the same reading of the mount table as the check.
const ROOT = '/dev/vda1 / ext4 rw,relatime 0 0\n';
const dir = '/srv/orrery/provider';
const shared = `${ROOT}hostshare /srv/orrery virtiofs rw,relatime 0 0\n`;
const memory = `${ROOT}tmpfs /srv/orrery tmpfs rw 0 0\n`;

describe('the node on where its enclave key sits', () => {
  it('reads the same mount as provider check, in three kinds, and nothing with no mount table', { skip: LINUX_PATHS }, () => {
    assert.deepEqual(keyRestOf(dir, shared), { file: '/srv/orrery/provider/enclave.key', type: 'virtiofs', point: '/srv/orrery', where: 'shared' });
    assert.deepEqual(keyRestOf(dir, memory), { file: '/srv/orrery/provider/enclave.key', type: 'tmpfs', point: '/srv/orrery', where: 'memory' });
    assert.deepEqual(keyRestOf(`${dir}/`, ROOT), { file: '/srv/orrery/provider/enclave.key', type: 'ext4', point: '/', where: 'disk' });
    assert.equal(keyRestOf(dir, null), null);
    for (const [mounts, ok] of [[shared, false], [memory, null], [ROOT, true]] as const) assert.equal(enclaveKeyRestLine(dir, mounts)!.ok, ok);
  });

  it('says it in the log when it starts, with what whoever runs the host could do when the folder is shared in', { skip: LINUX_PATHS }, () => {
    assert.equal(keyRestStartLine(keyRestOf(dir, shared)), "enclave key: /srv/orrery/provider/enclave.key is on virtiofs (/srv/orrery), a folder shared into this VM from outside it: whoever runs the host can copy the key and open every prompt sealed to this node. Set dataDir to a folder on the VM's own disk and start the node again (orrery provider check says what follows)");
    assert.equal(keyRestStartLine(keyRestOf(dir, memory)), "enclave key: /srv/orrery/provider/enclave.key is on tmpfs (/srv/orrery), in the VM's memory: a restart loses it and the node comes back with a new key its claim on chain does not name until it posts one; requests and agent jobs held to the old key (x-orrery-enclave-key, orrery agent --one-enclave) are refused from then on");
    assert.equal(keyRestStartLine(keyRestOf(dir, ROOT)), 'enclave key: /srv/orrery/provider/enclave.key is on ext4 (/), not a folder shared into this VM from outside it');
    assert.equal(keyRestStartLine(null), null);
  });

  it('says it in provider status on a key kept line', { skip: LINUX_PATHS }, () => {
    assert.equal(keyRestStatusSentence(keyRestOf(dir, shared)), '/srv/orrery/provider/enclave.key on virtiofs, shared in from outside this VM: whoever runs the host can copy it and open every prompt sealed to you');
    assert.equal(keyRestStatusSentence(keyRestOf(dir, memory)), '/srv/orrery/provider/enclave.key in memory (tmpfs): a restart makes a new key its claim does not name, and what was held to the old one is refused');
    assert.equal(keyRestStatusSentence(keyRestOf(dir, ROOT)), '/srv/orrery/provider/enclave.key on ext4 (/), not shared in from outside this VM');
    assert.equal(keyRestStatusSentence(undefined), null);
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.ok(cli.includes('...(keyRestStatusSentence(s.keyRest) ? [`  key kept              ${keyRestStatusSentence(s.keyRest)}`] : []),'));
    assert.equal('  key kept              '.length, '  sealed prompts        '.length);
  });

  it('is read by a node in an enclave, from its own mount table, for its status and once when it starts', () => {
    const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(node, /mountTable = '\/proc\/mounts';/);
    assert.match(node, /\.\.\.\(this\.enclave && this\.cfg\.tee \? \{ keyRest: keyRestOf\(this\.dir, readMounts\(this\.mountTable\)\) \} : \{\}\),/);
    const start = node.slice(node.indexOf('async listen(): Promise<Server>'));
    assert.match(start, /if \(sealedPath\) this\.log\(sealedPath\);\s*(\/\/[^\n]*\n\s*)*const keyRest = this\.enclave && this\.cfg\.tee \? keyRestStartLine\(keyRestOf\(this\.dir, readMounts\(this\.mountTable\)\)\) : null;\s*if \(keyRest\) this\.log\(keyRest\);/);
  });
});

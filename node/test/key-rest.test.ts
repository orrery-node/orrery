import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { enclaveKeyRestLine, mountOf, readMounts, SHARED_FROM_OUTSIDE } from '../src/provider/key-rest.ts';
import { renderCheck } from '../src/provider/check.ts';
import { LINUX_PATHS } from './on-windows.ts';

const TABLE = [
  '/dev/vda1 / ext4 rw,relatime 0 0',
  'proc /proc proc rw 0 0',
  'tmpfs /run tmpfs rw,nosuid 0 0',
  'hostshare /srv/orrery virtiofs rw,relatime 0 0',
  'fileserver:/export /mnt/nfs nfs4 rw 0 0',
  '/dev/vdb1 /srv/orrery/disk ext4 rw 0 0',
  'shared /mnt/my\\040share 9p rw 0 0',
].join('\n');

describe('provider check: where the key that opens sealed prompts is kept', () => {
  it('finds the mount a folder sits on: the longest mount point that holds it', { skip: LINUX_PATHS }, () => {
    assert.deepEqual(mountOf('/srv/orrery/provider', TABLE), { point: '/srv/orrery', type: 'virtiofs' });
    assert.deepEqual(mountOf('/srv/orrery/disk/provider', TABLE), { point: '/srv/orrery/disk', type: 'ext4' });
    assert.deepEqual(mountOf('/srv/orrery-other', TABLE), { point: '/', type: 'ext4' });
    assert.deepEqual(mountOf('/mnt/my share/node', TABLE), { point: '/mnt/my share', type: '9p' });
    assert.equal(mountOf('/x', ''), null);
  });

  it('fails a data folder shared into the VM from outside it, and says what to do', { skip: LINUX_PATHS }, () => {
    const line = enclaveKeyRestLine('/srv/orrery/provider/', TABLE)!;
    assert.equal(line.ok, false);
    assert.equal(line.what, 'enclave key');
    assert.ok(renderCheck('node', [line]).split('\n')[1].startsWith('✗ enclave key    /srv/orrery/provider/enclave.key is on virtiofs'));
    assert.equal(line.detail, "/srv/orrery/provider/enclave.key is on virtiofs (/srv/orrery), a folder shared into this VM from outside it: whoever runs the host can copy the key and open every prompt sealed to this node. Set dataDir to a folder on the VM's own disk and start the node again (it makes a new key; post its claim with orrery provider attest)");
    assert.equal(enclaveKeyRestLine('/mnt/nfs/node', TABLE)!.ok, false);
    for (const t of ['virtiofs', '9p', 'nfs', 'nfs4', 'cifs', 'fuse.sshfs']) assert.ok(SHARED_FROM_OUTSIDE.has(t), t);
  });

  it('flags a folder in memory, and passes one on the VM own disk', { skip: LINUX_PATHS }, () => {
    const mem = enclaveKeyRestLine('/run/orrery', TABLE)!;
    assert.equal(mem.ok, null);
    assert.match(mem.detail, /^\/run\/orrery\/enclave\.key is on tmpfs \(\/run\): it stays in the VM's memory, but a restart loses it/);
    assert.ok(mem.detail.endsWith('requests and agent jobs held to the old key (x-orrery-enclave-key, orrery agent --one-enclave) are refused from then on'));
    assert.deepEqual(enclaveKeyRestLine('/srv/orrery/disk/provider', TABLE), { ok: true, what: 'enclave key', detail: '/srv/orrery/disk/provider/enclave.key is on ext4 (/srv/orrery/disk), not a folder shared into this VM from outside it' });
  });

  it('says nothing on a machine with no mount table', () => {
    assert.equal(enclaveKeyRestLine('/srv/orrery/provider', null), null);
    assert.equal(readMounts(join(tmpdir(), 'no-such-mounts-file')), null);
    const dir = mkdtempSync(join(tmpdir(), 'mounts-'));
    writeFileSync(join(dir, 'mounts'), TABLE);
    assert.equal(readMounts(join(dir, 'mounts')), readFileSync(join(dir, 'mounts'), 'utf8'));
    assert.deepEqual(mountOf(dir, `/dev/x ${realpathSync(dir)} ext4 rw 0 0`), { point: realpathSync(dir), type: 'ext4' });
  });

  it('is in provider check for a node in an enclave, after the line on where sealed prompts go', () => {
    const check = readFileSync(new URL('../src/provider/check.ts', import.meta.url), 'utf8');
    const place = check.indexOf('const place = upstreamPlaceLine(cfg);');
    const rest = check.indexOf('const keyRest = cfg.tee ? enclaveKeyRestLine(node.dir, readMounts()) : null;');
    assert.ok(place > 0 && rest > place);
  });
});

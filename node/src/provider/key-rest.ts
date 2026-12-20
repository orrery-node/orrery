// Where a node in an enclave keeps the key that opens sealed prompts: enclave.key in its data folder, the key its
// hardware report names. A folder the host shares into the VM (virtiofs, 9p, a network share) is read and written
// outside the enclave, so whoever runs the host could copy the key and open every prompt sealed to this node with it.
// `orrery provider check` says which kind of folder it is, from the machine's own mount table; it says nothing on a
// machine that has none (it only knows what Linux lists in /proc/mounts).
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve, sep } from 'node:path';

type Line = { ok: boolean | null; what: string; detail: string };

/** File systems that put a folder from outside the VM into it: the host or another machine reads what is written there. */
export const SHARED_FROM_OUTSIDE = new Set(['virtiofs', '9p', 'nfs', 'nfs4', 'cifs', 'smb3', 'smbfs', 'fuse.sshfs', 'vboxsf', 'fuse.grpcfuse', 'fakeowner', 'fuse.virtiofs']);

/** File systems that live in the VM's memory: inside the enclave, but gone with a restart. */
const IN_MEMORY = new Set(['tmpfs', 'ramfs']);

/** The machine's mount table, or null where there is none. */
export function readMounts(path = '/proc/mounts'): string | null {
  try {
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  } catch {
    return null;
  }
}

const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
};

/** The mount a folder sits on: the longest mount point that holds it, with its file system type. */
export function mountOf(dir: string, mounts: string): { point: string; type: string } | null {
  const at = real(dir);
  let best: { point: string; type: string } | null = null;
  for (const line of mounts.split('\n')) {
    const [, rawPoint, type] = line.trim().split(/\s+/);
    if (!rawPoint || !type) continue;
    const point = rawPoint.replace(/\\040/g, ' ');
    const holds = at === point || at.startsWith(point.endsWith(sep) ? point : point + sep);
    if (holds && (!best || point.length >= best.point.length)) best = { point, type };
  }
  return best;
}

/** provider check's line on where enclave.key is kept, for a node in an enclave; null with no mount table or no match. */
export function enclaveKeyRestLine(dir: string, mounts: string | null): Line | null {
  if (mounts === null) return null;
  const m = mountOf(dir, mounts);
  if (!m) return null;
  const file = `${dir.replace(/\/+$/, '')}/enclave.key`;
  if (SHARED_FROM_OUTSIDE.has(m.type)) {
    return { ok: false, what: 'enclave key file', detail: `${file} is on ${m.type} (${m.point}), a folder shared into this VM from outside it: whoever runs the host can copy the key and open every prompt sealed to this node. Set dataDir to a folder on the VM's own disk and start the node again (it makes a new key; post its claim with orrery provider attest)` };
  }
  if (IN_MEMORY.has(m.type)) {
    return { ok: null, what: 'enclave key file', detail: `${file} is on ${m.type} (${m.point}): it stays in the VM's memory, but a restart loses it and the node comes back with a new key its claim on chain does not name until it posts one` };
  }
  return { ok: true, what: 'enclave key file', detail: `${file} is on ${m.type} (${m.point}), not a folder shared into this VM from outside it` };
}

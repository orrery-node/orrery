// Where a node in an enclave keeps the key that opens sealed prompts: enclave.key in its data folder, the key its
// hardware report names. A folder the host shares into the VM (virtiofs, 9p, a network share) is read and written
// outside the enclave, so whoever runs the host could copy the key and open every prompt sealed to this node with it.
// `orrery provider check` says which kind of folder it is, from the machine's own mount table, and so does the node
// itself: once in its log when it starts, and in `orrery provider status`. All three say nothing on a machine that has
// no mount table (they only know what Linux lists in /proc/mounts). A key in memory is new after every restart, and
// a client can hold a request or a whole agent job to this node's key: from the restart on, routers refuse those.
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
    return { ok: false, what: 'enclave key', detail: `${file} is on ${m.type} (${m.point}), a folder shared into this VM from outside it: whoever runs the host can copy the key and open every prompt sealed to this node. Set dataDir to a folder on the VM's own disk and start the node again (it makes a new key; post its claim with orrery provider attest)` };
  }
  if (IN_MEMORY.has(m.type)) {
    return { ok: null, what: 'enclave key', detail: `${file} is on ${m.type} (${m.point}): it stays in the VM's memory, but a restart loses it and the node comes back with a new key its claim on chain does not name until it posts one; requests and agent jobs held to the old key (x-orrery-enclave-key, orrery agent --one-enclave) are refused from then on` };
  }
  return { ok: true, what: 'enclave key', detail: `${file} is on ${m.type} (${m.point}), not a folder shared into this VM from outside it` };
}

/** Where enclave.key sits: the file, the mount it is on, and which of the three kinds that mount is. */
export type KeyRest = { file: string; type: string; point: string; where: 'shared' | 'memory' | 'disk' };

/** The same reading as the check's line, for the node's log and status; null with no mount table or no match. */
export function keyRestOf(dir: string, mounts: string | null): KeyRest | null {
  if (mounts === null) return null;
  const m = mountOf(dir, mounts);
  if (!m) return null;
  const where = SHARED_FROM_OUTSIDE.has(m.type) ? 'shared' : IN_MEMORY.has(m.type) ? 'memory' : 'disk';
  return { file: `${dir.replace(/\/+$/, '')}/enclave.key`, type: m.type, point: m.point, where };
}

/** Said once in the node's log when it starts, so the operator reads it before the first sealed prompt comes in. */
export function keyRestStartLine(k: KeyRest | null | undefined): string | null {
  if (!k) return null;
  if (k.where === 'shared') return `enclave key: ${k.file} is on ${k.type} (${k.point}), a folder shared into this VM from outside it: whoever runs the host can copy the key and open every prompt sealed to this node. Set dataDir to a folder on the VM's own disk and start the node again (orrery provider check says what follows)`;
  if (k.where === 'memory') return `enclave key: ${k.file} is on ${k.type} (${k.point}), in the VM's memory: a restart loses it and the node comes back with a new key its claim on chain does not name until it posts one; requests and agent jobs held to the old key (x-orrery-enclave-key, orrery agent --one-enclave) are refused from then on`;
  return `enclave key: ${k.file} is on ${k.type} (${k.point}), not a folder shared into this VM from outside it`;
}

/** The same, as the sentence provider status shows after "key kept". */
export function keyRestStatusSentence(k: KeyRest | null | undefined): string | null {
  if (!k) return null;
  if (k.where === 'shared') return `${k.file} on ${k.type}, shared in from outside this VM: whoever runs the host can copy it and open every prompt sealed to you`;
  if (k.where === 'memory') return `${k.file} in memory (${k.type}): a restart makes a new key its claim does not name, and what was held to the old one is refused`;
  return `${k.file} on ${k.type} (${k.point}), not shared in from outside this VM`;
}

// Who built an enclave image, and from what. A report from the CPU proves which image booted and says nothing about what
// that image does. A build record says the rest: GitHub's own runner built this image from this repository at this tag,
// signed that with a certificate naming the repository, and the signature sits in a public log nobody can quietly edit.
// This checks such a record (a Sigstore bundle) with Node's crypto and the roots pinned in sigstore-roots.ts.
import { createHash, createPublicKey, verify, X509Certificate, type KeyObject } from 'node:crypto';
import { certExtensions, utf8Of } from './der.ts';
import { FULCIO, REKOR } from './sigstore-roots.ts';

export type BuildRecord = {
  /** The repository the image was built from, as owner/name. */
  repo: string;
  /** The tag it was built at. */
  tag: string;
  commit: string;
  /** The workflow file that built it. */
  workflow: string;
  /** When the signature was written to the public log. */
  at: Date;
  logIndex: number;
  /** What the build said: an in-toto statement, whose predicate holds the image's measurements. */
  statement: { predicateType: string; subject: { name: string; digest: Record<string, string> }[]; predicate: Record<string, unknown> };
};

type Roots = { fulcio: string[]; rekor: string };
const PINNED: Roots = { fulcio: FULCIO, rekor: REKOR };

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest();
const FULCIO_ARC = '2b0601040183bf3001';
const GITHUB = 'https://token.actions.githubusercontent.com';
const CODE_SIGNING = '1.3.6.1.5.5.7.3.3';

type Json = Record<string, unknown>;
const obj = (v: unknown, what: string): Json => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`the build record has no ${what}`); return v as Json; };
const text = (v: unknown, what: string): string => { if (typeof v !== 'string' || !v) throw new Error(`the build record has no ${what}`); return v; };
const bytes = (v: unknown, what: string) => Buffer.from(text(v, what), 'base64');
const whole = (v: unknown, what: string): number => { const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : typeof v === 'number' ? v : NaN; if (!Number.isSafeInteger(n) || n < 0) throw new Error(`the build record has no ${what}`); return n; };

/** The root of a log of `size` entries that holds `leaf` at `index`, from the hashes beside its path (RFC 6962). */
export function rootFrom(leaf: Buffer, index: number, size: number, path: Buffer[]): Buffer {
  if (index >= size) throw new Error('the log proof is for an entry past the end of the log');
  const node = (a: Buffer, b: Buffer) => sha256(Buffer.concat([Buffer.from([1]), a, b]));
  let at = BigInt(index), last = BigInt(size) - 1n, hash = sha256(Buffer.concat([Buffer.from([0]), leaf]));
  for (const p of path) {
    if (last === 0n) throw new Error('the log proof is longer than the log is deep');
    if (at & 1n || at === last) {
      hash = node(p, hash);
      while (!(at & 1n) && at !== 0n) { at >>= 1n; last >>= 1n; }
    } else hash = node(hash, p);
    at >>= 1n;
    last >>= 1n;
  }
  if (last !== 0n) throw new Error('the log proof is shorter than the log is deep');
  return hash;
}

/** The log's own signed statement of its size and root: three lines, a blank one, then its signature. */
function checkpoint(note: string, key: KeyObject, keyId: Buffer): { size: number; root: Buffer } {
  const cut = note.indexOf('\n\n');
  if (cut < 0) throw new Error('the log checkpoint cannot be read');
  const signed = note.slice(0, cut + 1), lines = signed.split('\n');
  const ok = note.slice(cut + 2).split('\n').some((l) => {
    const m = /^\u2014 \S+ (\S+)$/.exec(l);
    if (!m) return false;
    const raw = Buffer.from(m[1], 'base64');
    return raw.subarray(0, 4).equals(keyId.subarray(0, 4)) && verify('sha256', Buffer.from(signed), key, raw.subarray(4));
  });
  if (!ok) throw new Error('the public log did not sign this checkpoint');
  return { size: whole(lines[1], 'log size'), root: bytes(lines[2], 'log root') };
}

/** Checks a build record end to end and says what was built, where and when. Throws with the first thing that is wrong. */
export function verifyBuild(bundle: unknown, o: { repo: string; roots?: Roots }): BuildRecord {
  const roots = o.roots ?? PINNED;
  const b = obj(bundle, 'contents');
  const envelope = obj(b.dsseEnvelope, 'signed statement');
  const type = text(envelope.payloadType, 'statement type'), payload = bytes(envelope.payload, 'statement');
  if (type !== 'application/vnd.in-toto+json') throw new Error(`the build record signs a ${type}, not a build statement`);
  const signatures = Array.isArray(envelope.signatures) ? envelope.signatures : [];
  if (signatures.length !== 1) throw new Error('the build record is not signed once');
  const signature = text(obj(signatures[0], 'signature').sig, 'signature');

  const material = obj(b.verificationMaterial, 'certificate');
  const leafRaw = bytes(obj(material.certificate, 'certificate').rawBytes, 'certificate');
  let leaf: X509Certificate;
  const [mid, root] = roots.fulcio.map((c) => new X509Certificate(Buffer.from(c, 'base64')));
  try {
    leaf = new X509Certificate(leafRaw);
  } catch {
    throw new Error('the build certificate cannot be read');
  }

  // The public log: its signature over this very entry gives the time, and its tree shows the entry is in it.
  const entries = Array.isArray(material.tlogEntries) ? material.tlogEntries : [];
  if (entries.length !== 1) throw new Error('the build record is not in the public log once');
  const entry = obj(entries[0], 'log entry');
  const logKey = createPublicKey({ key: Buffer.from(roots.rekor, 'base64'), format: 'der', type: 'spki' });
  const logId = sha256(Buffer.from(roots.rekor, 'base64'));
  if (!bytes(obj(entry.logId, 'log id').keyId, 'log id').equals(logId)) throw new Error('the build record is in a public log this version does not know');
  const body = text(entry.canonicalizedBody, 'log entry body'), at = whole(entry.integratedTime, 'log time'), logIndex = whole(entry.logIndex, 'log index');
  const promised = JSON.stringify({ body, integratedTime: at, logID: logId.toString('hex'), logIndex });
  if (!verify('sha256', Buffer.from(promised), logKey, bytes(obj(entry.inclusionPromise, 'log signature').signedEntryTimestamp, 'log signature'))) throw new Error('the public log did not sign this entry');
  const proof = obj(entry.inclusionProof, 'log proof');
  const point = checkpoint(text(obj(proof.checkpoint, 'log checkpoint').envelope, 'log checkpoint'), logKey, logId);
  const path = (Array.isArray(proof.hashes) ? proof.hashes : []).map((h) => bytes(h, 'log proof'));
  if (!rootFrom(Buffer.from(body, 'base64'), whole(proof.logIndex, 'log proof'), point.size, path).equals(point.root)) throw new Error('the entry is not in the public log it names');

  // What the log holds is this statement, this signature and this certificate.
  const logged = obj(JSON.parse(Buffer.from(body, 'base64').toString('utf8')), 'log entry body');
  if (logged.kind !== 'dsse' || logged.apiVersion !== '0.0.1') throw new Error('the log entry is not a signed statement');
  const spec = obj(logged.spec, 'log entry');
  const hash = obj(spec.payloadHash, 'log entry hash'), inLog = Array.isArray(spec.signatures) ? spec.signatures.map((s) => obj(s, 'log entry signature')) : [];
  if (hash.algorithm !== 'sha256' || hash.value !== sha256(payload).toString('hex')) throw new Error('the log entry is for another statement');
  if (inLog.length !== 1 || inLog[0].signature !== signature) throw new Error('the log entry is for another signature');
  let loggedLeaf: Buffer;
  try {
    loggedLeaf = new X509Certificate(bytes(inLog[0].verifier, 'log entry certificate')).raw;
  } catch {
    throw new Error('the log entry names no certificate');
  }
  if (!loggedLeaf.equals(leaf.raw)) throw new Error('the log entry is for another certificate');

  // The certificate lives ten minutes: what counts is that the log saw the signature while it did.
  const when = new Date(at * 1000);
  const live = (c: X509Certificate) => new Date(c.validFrom) <= when && when <= new Date(c.validTo);
  if (!leaf.verify(mid.publicKey) || !mid.verify(root.publicKey) || !root.verify(root.publicKey) || !leaf.checkIssued(mid) || !mid.checkIssued(root)) throw new Error('the build certificate does not come from the public signing authority');
  if (![leaf, mid, root].every(live)) throw new Error('the statement was signed outside the life of its certificate');
  if (leaf.ca || !leaf.keyUsage?.includes(CODE_SIGNING)) throw new Error('the build certificate is not one for signing builds');
  const pae = Buffer.concat([Buffer.from(`DSSEv1 ${Buffer.byteLength(type)} ${type} ${payload.length} `), payload]);
  if (!verify('sha256', pae, leaf.publicKey, Buffer.from(signature, 'base64'))) throw new Error('the statement is not signed by its certificate');

  // Who signed: the extensions the authority filled in from GitHub's own token for the run.
  const ext = certExtensions(leaf.raw);
  const says = (n: number, what: string) => { const v = ext.get(`${FULCIO_ARC}${n.toString(16).padStart(2, '0')}`); if (!v) throw new Error(`the build certificate names no ${what}`); return utf8Of(v); };
  if (says(8, 'issuer') !== GITHUB) throw new Error('the build did not run on GitHub Actions');
  if (says(11, 'runner') !== 'github-hosted') throw new Error("the build did not run on GitHub's own runner");
  const source = says(12, 'repository'), wanted = `https://github.com/${o.repo}`;
  if (source !== wanted) throw new Error(`the image was built from ${source.replace('https://github.com/', '')}, not from ${o.repo}`);
  const ref = says(14, 'tag'), workflow = says(9, 'workflow');
  if (!ref.startsWith('refs/tags/')) throw new Error('the image was not built from a tagged release');
  if (!workflow.startsWith(`${wanted}/.github/workflows/`) || !workflow.endsWith(`@${ref}`)) throw new Error('the image was built by a workflow of another repository');
  if (leaf.subjectAltName !== `URI:${workflow}`) throw new Error('the build certificate names two workflows');

  const statement = JSON.parse(payload.toString('utf8')) as BuildRecord['statement'];
  if (typeof statement?.predicateType !== 'string' || !statement.predicate || typeof statement.predicate !== 'object') throw new Error('the build statement says nothing about the image');
  return { repo: o.repo, tag: ref.slice('refs/tags/'.length), commit: says(13, 'commit'), workflow: workflow.slice(wanted.length + 1).split('@')[0], at: when, logIndex, statement };
}

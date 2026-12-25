import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { rootFrom, verifyBuild } from '../src/tee/sigstore.ts';
import { StandInBuilds, type BuildLies } from '../devtools/stand-in-evidence.ts';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const read = (tag: string): Any => JSON.parse(readFileSync(new URL(`./fixtures/enclaved/build-${tag}.json`, import.meta.url), 'utf8'));
const REPO = 'tinfoilsh/confidential-model-router';
const change = (f: (b: Any) => void, tag = 'v0.0.193') => { const b = read(tag); f(b); return b; };
const flip = (s: string, at = 40) => { const b = Buffer.from(s, 'base64'); b[at] ^= 1; return b.toString('base64'); };
const refused = (b: unknown, why: RegExp, repo = REPO) => assert.throws(() => verifyBuild(b, { repo }), (e: Error) => { assert.match(e.message, why); return true; });

describe('the build record of a real enclave image', () => {
  it('says which repository, tag and commit it was built from, and when the public log saw it', () => {
    const b = verifyBuild(read('v0.0.193'), { repo: REPO });
    assert.equal(b.repo, REPO);
    assert.equal(b.tag, 'v0.0.193');
    assert.match(b.commit, /^a6d382e8[0-9a-f]{32}$/);
    assert.match(b.workflow, /^\.github\/workflows\/[\w.-]+\.ya?ml$/);
    assert.equal(b.at.toISOString(), '2026-12-21T04:08:36.000Z');
    assert.equal(b.logIndex, 4522495506);
    assert.match((b.statement.predicate as Any).snp_measurement, /^[0-9a-f]{96}$/);
    assert.equal(verifyBuild(read('v0.0.192'), { repo: REPO }).tag, 'v0.0.192');
  });
  it('is refused for any other repository, a fork with a longer name included', () => {
    refused(read('v0.0.193'), /built from tinfoilsh\/confidential-model-router, not from someone\/else/, 'someone/else');
    refused(read('v0.0.193'), /not from tinfoilsh\/confidential/, 'tinfoilsh/confidential');
  });
  it('is refused with one bit changed anywhere that counts', () => {
    const entry = (b: Any) => b.verificationMaterial.tlogEntries[0];
    refused(change((b) => { b.dsseEnvelope.payload = flip(b.dsseEnvelope.payload); }), /for another statement/);
    refused(change((b) => { b.dsseEnvelope.signatures[0].sig = flip(b.dsseEnvelope.signatures[0].sig); }), /for another signature/);
    refused(change((b) => { entry(b).integratedTime = String(Number(entry(b).integratedTime) + 1); }), /did not sign this entry/);
    refused(change((b) => { entry(b).logIndex = '1'; }), /did not sign this entry/);
    refused(change((b) => { entry(b).canonicalizedBody = flip(entry(b).canonicalizedBody); }), /did not sign this entry/);
    refused(change((b) => { entry(b).inclusionPromise.signedEntryTimestamp = flip(entry(b).inclusionPromise.signedEntryTimestamp); }), /did not sign this entry/);
    refused(change((b) => { entry(b).inclusionProof.hashes[3] = flip(entry(b).inclusionProof.hashes[3], 5); }), /not in the public log/);
    refused(change((b) => { entry(b).inclusionProof.hashes.pop(); }), /shorter than the log/);
    refused(change((b) => { entry(b).inclusionProof.hashes.push(entry(b).inclusionProof.hashes[0]); }), /longer than the log/);
    refused(change((b) => { entry(b).inclusionProof.checkpoint.envelope = entry(b).inclusionProof.checkpoint.envelope.replace('175430750', '175430751'); }), /did not sign this checkpoint/);
    refused(change((b) => { entry(b).logId.keyId = Buffer.alloc(32).toString('base64'); }), /does not know/);
  });
  it('is refused when parts of two real records are put together', () => {
    const other = read('v0.0.192');
    refused(change((b) => { b.dsseEnvelope = other.dsseEnvelope; }), /for another statement/);
    refused(change((b) => { b.verificationMaterial.certificate = other.verificationMaterial.certificate; }), /for another certificate/);
    refused(change((b) => { b.verificationMaterial.tlogEntries = other.verificationMaterial.tlogEntries; }), /for another statement/);
  });
  it('is refused, not a crash, when something is missing or is not what it should be', () => {
    for (const b of [null, undefined, 3, 'x', [], {}, { dsseEnvelope: {} }]) assert.throws(() => verifyBuild(b, { repo: REPO }), /the build record/);
    refused(change((b) => { b.dsseEnvelope.signatures = []; }), /not signed once/);
    refused(change((b) => { b.dsseEnvelope.signatures.push(b.dsseEnvelope.signatures[0]); }), /not signed once/);
    refused(change((b) => { b.verificationMaterial.tlogEntries = []; }), /not in the public log once/);
    refused(change((b) => { b.verificationMaterial.certificate.rawBytes = 'AAAA'; }), /certificate cannot be read/);
    refused(change((b) => { b.dsseEnvelope.payloadType = 'text/plain'; }), /not a build statement/);
    refused(change((b) => { delete b.verificationMaterial.tlogEntries[0].inclusionProof; }), /no log proof/);
  });
});

describe('build records nobody honest would write', () => {
  const builds = new StandInBuilds();
  const repo = 'example/router', predicateType = 'https://example.com/predicate/v1', predicate = { snp_measurement: 'ab'.repeat(48) };
  const made = (lies?: BuildLies) => builds.record({ repo, tag: 'v1.2.3', predicateType, predicate, lies });
  const check = (b: unknown) => verifyBuild(b, { repo, roots: builds.roots });
  const no = (lies: BuildLies, why: RegExp) => assert.throws(() => check(made(lies)), (e: Error) => { assert.match(e.message, why); return true; });

  it('an honest one passes with the authority that signed it, and with no other', () => {
    const b = check(made());
    assert.deepEqual([b.repo, b.tag, b.workflow], [repo, 'v1.2.3', '.github/workflows/build.yml']);
    assert.deepEqual(b.statement.predicate, predicate);
    assert.throws(() => verifyBuild(made(), { repo }), /public log this version does not know/);
    assert.throws(() => verifyBuild(made(), { repo, roots: { ...builds.roots, fulcio: new StandInBuilds().roots.fulcio } }), /does not come from the public signing authority/);
  });
  it('from a fork, a branch, a private runner or outside GitHub', () => {
    no({ source: 'https://github.com/example/router-fork' }, /built from example\/router-fork, not from example\/router/);
    no({ ref: 'refs/heads/main' }, /not built from a tagged release/);
    no({ runner: 'self-hosted' }, /GitHub's own runner/);
    no({ issuer: 'https://gitlab.com' }, /did not run on GitHub Actions/);
  });
  it('by a workflow kept somewhere else, or named for another tag', () => {
    no({ workflow: 'https://github.com/example/other/.github/workflows/build.yml@refs/tags/v1.2.3' }, /workflow of another repository/);
    no({ workflow: 'https://github.com/example/router/.github/workflows/build.yml@refs/tags/v9' }, /workflow of another repository/);
    no({ workflow: 'https://github.com/example/router-fork/.github/workflows/build.yml@refs/tags/v1.2.3' }, /workflow of another repository/);
    no({ san: 'https://github.com/example/router/.github/workflows/other.yml@refs/tags/v1.2.3' }, /names two workflows/);
  });
  it('signed after its certificate ran out, or before it began', () => {
    no({ to: new Date('2026-12-20T09:59:00Z'), from: new Date('2026-12-20T09:50:00Z') }, /outside the life of its certificate/);
    no({ from: new Date('2026-12-20T10:01:00Z'), to: new Date('2026-12-20T10:11:00Z') }, /outside the life of its certificate/);
  });
  it('by a certificate for something else, or one that could sign others', () => {
    no({ purpose: '2b06010505070301' }, /not one for signing builds/);
    no({ ca: true }, /not one for signing builds/);
  });
  it('whose log entry is for something else', () => {
    no({ logged: { payload: Buffer.from('another') } }, /for another statement/);
    no({ logged: { signature: 'AAAA' } }, /for another signature/);
    no({ logged: { certificate: Buffer.from((made() as Any).verificationMaterial.certificate.rawBytes, 'base64') } }, /for another certificate/);
  });
  it('that writes the bytes of an extension inside a name it was free to choose', () => {
    // The identifier of "source repository" and a value naming ours, inside the text of the workflow's own name.
    const wanted = Buffer.from('https://github.com/example/router');
    const planted = Buffer.concat([Buffer.from('060a2b0601040183bf30010c', 'hex'), Buffer.from([0x04, wanted.length + 2, 0x0c, wanted.length]), wanted]).toString('latin1');
    no({ source: 'https://github.com/example/fork', workflow: `https://github.com/example/fork/.github/workflows/${planted}.yml@refs/tags/v1.2.3` }, /built from example\/fork/);
  });
  it('that leaves out the commit, or says nothing about an image', () => {
    no({ commit: null }, /names no commit/);
    no({ predicate: null }, /says nothing about the image/);
  });
});

describe('a place in the public log', () => {
  const leaf = (b: Buffer) => createHash('sha256').update(Buffer.concat([Buffer.from([0]), b])).digest();
  const node = (a: Buffer, b: Buffer) => createHash('sha256').update(Buffer.concat([Buffer.from([1]), a, b])).digest();
  const split = (n: number) => { let k = 1; while (k * 2 < n) k *= 2; return k; };
  const root = (l: Buffer[]): Buffer => (l.length === 1 ? leaf(l[0]) : node(root(l.slice(0, split(l.length))), root(l.slice(split(l.length)))));
  const path = (l: Buffer[], i: number): Buffer[] => { if (l.length === 1) return []; const k = split(l.length); return i < k ? [...path(l.slice(0, k), i), root(l.slice(k))] : [...path(l.slice(k), i - k), root(l.slice(0, k))]; };
  it('is found for every entry of every log up to forty long, and for no other entry', () => {
    const all = Array.from({ length: 40 }, (_, i) => Buffer.from(`entry ${i}`));
    for (let n = 1; n <= all.length; n++) {
      const l = all.slice(0, n), top = root(l);
      for (let i = 0; i < n; i++) {
        assert.ok(rootFrom(l[i], i, n, path(l, i)).equals(top), `${i} of ${n}`);
        if (n > 1) assert.ok(!rootFrom(l[(i + 1) % n], i, n, path(l, i)).equals(top));
      }
    }
    assert.throws(() => rootFrom(all[0], 3, 3, []), /past the end/);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { checkEvidence, SOURCES, sourceOf, type Evidence } from '../src/tee/enclaved.ts';
import { StandInBuilds, StandInChip, type BuildLies } from '../devtools/stand-in-evidence.ts';

const file = (n: string) => readFileSync(new URL(`./fixtures/enclaved/${n}`, import.meta.url));
const build = (tag: string) => JSON.parse(file(`build-${tag}.json`).toString('utf8'));
const now = new Date('2026-12-25T12:00:00Z');
const real = (more: Partial<Evidence> = {}): Evidence => ({ by: 'tinfoil', report: file('snp-genoa-report.bin').toString('base64'), vcek: file('snp-genoa-vcek.der').toString('base64'), build: build('v0.0.193'), ...more });

describe('the papers of a real enclave, checked with no server asked', () => {
  it('hold together: AMD’s chip, the image GitHub built, and the key that image made', () => {
    const v = checkEvidence(real(), { now });
    assert.equal(v.ok, true, v.reason);
    assert.equal(v.key!.toString('hex'), '6329b8ac3d4d6f03215e03847f3e388d267c40b785525b55ad4ae6550b4c3e41');
    assert.equal(v.build!.tag, 'v0.0.193');
    assert.match(v.image!, /^3f06cc930718/);
    assert.equal(v.standIn, false);
    assert.match(v.reason, /AMD Genoa chip, image v0\.0\.193 built by GitHub from tinfoilsh\/confidential-model-router/);
    assert.deepEqual(v.checks.filter((c) => !c.ok), []);
    assert.deepEqual(v.checks.map((c) => c.name), ['build', 'chip certificate', 'signature', 'firmware', 'debugging', 'image', 'encryption key', 'moving', 'asked from', 'host data']);
  });
  it('do not hold with the record of another release of the same image', () => {
    const v = checkEvidence(real({ build: build('v0.0.192') }), { now });
    assert.equal(v.ok, false);
    assert.equal(v.key, null);
    assert.match(v.reason, /booted a different image/);
  });
  it('do not hold when a node puts its own key in the report', () => {
    const report = file('snp-genoa-report.bin');
    randomBytes(32).copy(report, 0x70);
    const v = checkEvidence(real({ report: report.toString('base64') }), { now });
    assert.equal(v.ok, false);
    assert.equal(v.key, null);
    assert.match(v.reason, /not signed by that chip/);
  });
  it('do not hold with the certificate of another chip, or below a firmware floor', () => {
    const milan = readFileSync(new URL('./fixtures/snp-milan-vcek.der', import.meta.url)).toString('base64');
    assert.match(checkEvidence(real({ vcek: milan }), { now }).reason, /not signed by that chip/);
    assert.match(checkEvidence(real(), { now, minFirmware: { bootloader: 11, tee: 0, snp: 27, microcode: 88 } }).reason, /below your minimum/);
  });
  it('are not enough for an enclave this version does not know, whatever name is given', () => {
    for (const by of ['other', '', '__proto__', 'constructor', 'toString', undefined as unknown as string, 7 as unknown as string]) {
      assert.equal(sourceOf(by), null);
      assert.match(checkEvidence(real({ by }), { now }).reason, /does not know that enclave/);
    }
  });
  it('are a refusal, never a crash, when a node sends something else', () => {
    for (const e of [null, {}, { by: 'tinfoil' }, real({ report: '' }), real({ report: 'AAAA' }), real({ vcek: 'AAAA' }), real({ build: null }), real({ build: {} }), real({ report: 5 as unknown as string })]) {
      const v = checkEvidence(e as Evidence, { now });
      assert.equal(v.ok, false);
      assert.equal(v.key, null);
      assert.ok(v.reason.length > 5);
    }
  });
});

describe('an enclave whose papers are in order and which still is not sealed to', () => {
  const builds = new StandInBuilds(), chip = new StandInChip(), source = SOURCES.tinfoil;
  const image = randomBytes(48), key = randomBytes(32);
  const made = (o: { report?: Parameters<StandInChip['report']>[0] | object; lies?: BuildLies; at?: Date; tag?: string } = {}): Evidence => ({
    by: 'tinfoil', vcek: chip.vcek.toString('base64'),
    report: chip.report({ reportData: Buffer.concat([randomBytes(32), key]), measurement: image, ...o.report }).toString('base64'),
    build: builds.record({ repo: source.repo, tag: o.tag ?? 'v9.0.0', at: o.at, predicateType: source.predicate, predicate: { snp_measurement: image.toString('hex') }, lies: o.lies }),
    standIn: { chains: chip.chains, roots: chip.roots, builds: builds.roots },
  });
  const says = (e: Evidence, why: RegExp) => { const v = checkEvidence(e, { now, allowDev: true }); assert.equal(v.ok, false); assert.equal(v.key, null); assert.match(v.reason, why); };

  it('a stand-in passes only at a router told to accept stand-ins', () => {
    const v = checkEvidence(made(), { now, allowDev: true });
    assert.equal(v.ok, true, v.reason);
    assert.ok(v.key!.equals(key));
    assert.equal(v.standIn, true);
    assert.match(checkEvidence(made(), { now }).reason, /a stand-in for testing, not hardware/);
    const { standIn: _s, ...bare } = made();
    assert.equal(checkEvidence(bare, { now, allowDev: true }).ok, false);
  });
  it('one that lets its host read its memory, or hand it to another machine', () => {
    says(made({ report: { policy: 0x30000n | (1n << 19n) } }), /debugging allowed/);
    says(made({ report: { policy: 0x30000n | (1n << 18n) } }), /lets another machine take this one over/);
  });
  it('one whose report was asked for from a lower level, or whose host told it something at launch', () => {
    says(made({ report: { vmpl: 1 } }), /level 1 inside the machine/);
    says(made({ report: { hostData: Buffer.concat([Buffer.alloc(31), Buffer.from([1])]) } }), /data at launch that its build record does not name/);
  });
  it('one built before the first release this version accepts, even if every signature is right', () => {
    says(made({ at: new Date('2026-11-30T23:00:00Z'), tag: 'v0.0.1' }), /release v0\.0\.1 of 2026-11-30; this version accepts builds from 2026-12-01 on/);
  });
  it('one whose build record is of another kind, or names no image', () => {
    says(made({ lies: { predicateType: 'https://slsa.dev/provenance/v1' } }), /not one of an enclave image/);
    says(made({ lies: { predicate: {} } }), /names no image for an AMD chip/);
    says(made({ lies: { predicate: { snp_measurement: 'zz' } } }), /names no image for an AMD chip/);
    says(made({ lies: { source: 'https://github.com/tinfoilsh/other' } }), /not from tinfoilsh\/confidential-model-router/);
  });
  it('one whose report names no key at all', () => {
    says(made({ report: { reportData: Buffer.concat([randomBytes(32), Buffer.alloc(32)]) } }), /names no encryption key/);
  });
  it('with --full-check, one whose revocation list could not be read; without it, the verdict says so', () => {
    const v = checkEvidence(made(), { now, allowDev: true, crls: [] });
    assert.equal(v.ok, true, v.reason);
    assert.deepEqual(v.unchecked, ['revocation']);
    assert.match(checkEvidence(made(), { now, allowDev: true, crls: [], fullCheck: true }).reason, /--full-check/);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { kernelMeasured, parseTdxQuote, tdxClaim, tdxImage, tdxImageLines, verifyTdx } from '../src/tee/tdx.ts';

// The same real quote as tdx.test.ts (github.com/google/go-tdx-guest, tdx_prod_quote_SPR_E4.dat). Its VM measured what
// it booted: RTMR0, RTMR1 and RTMR2 are filled, and nothing in it added to RTMR3.
const path = new URL('./fixtures/tdx-spr-quote.dat', import.meta.url);
const quote = readFileSync(path);
const q = parseTdxQuote(quote);
const now = new Date(new Date(new X509Certificate(q.certs[0]).validFrom).getTime() + 86_400_000);
const enclaveKey = Buffer.from(q.reportData.subarray(0, 32));
const RTMR = (i: number) => 48 + 328 + 48 * i;
const changed = (f: (b: Buffer) => void) => { const b = Buffer.from(quote); f(b); return b; };
const image = (o: Parameters<typeof verifyTdx>[0]) => verifyTdx(o).checks!.find((c) => c.name === 'image')!;

/** The quote with its measurements changed and signed again by a key of ours, so that only what the image says about it
 * can be at fault (the quoting enclave does not vouch for the key, which is another check's business). */
function resigned(f: (b: Buffer) => void) {
  const b = changed(f);
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  sign('sha256', b.subarray(0, 632), { key: privateKey, dsaEncoding: 'ieee-p1363' }).copy(b, 636);
  Buffer.concat([Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]).copy(b, 700);
  return b;
}

describe('the image a TDX node claims', () => {
  it('is SHA-384 over a label, MRTD and RTMR0 to RTMR3, which anybody can work out from the quote', () => {
    const by = createHash('sha384').update('orrery-tdx-image-1').update(quote.subarray(48 + 136, 48 + 184)).update(quote.subarray(RTMR(0), RTMR(4))).digest('hex');
    assert.equal(tdxImage(q).toString('hex'), by);
    assert.equal(tdxClaim(quote, enclaveKey).measurement.toString('hex'), by);
  });
  it('is another image when the kernel, its command line, the firmware’s settings or the app’s own register differ, with the same firmware', () => {
    const seen = new Set([tdxImage(q).toString('hex')]);
    for (const i of [0, 1, 2, 3]) {
      const other = parseTdxQuote(resigned((b) => { b[RTMR(i)] ^= 1; }));
      assert.deepEqual(other.mrtd, q.mrtd);
      seen.add(tdxImage(other).toString('hex'));
    }
    assert.equal(seen.size, 5);
  });
  it('refuses a VM with the claimed firmware and another kernel', () => {
    const swapped = resigned((b) => { b[RTMR(1)] ^= 1; });
    const c = image({ quote: swapped, measurement: tdxImage(q), enclaveKey, now });
    assert.deepEqual(c, { name: 'image', ok: false, detail: 'the VM booted a different image than the one claimed on chain' });
  });
  it('refuses a claim that names the firmware alone, and says what is missing from it', () => {
    const c = image({ quote, measurement: Buffer.from(q.mrtd), enclaveKey, now });
    assert.equal(c.ok, false);
    assert.match(c.detail, /names the VM’s firmware alone \(its MRTD\), not the kernel it started/);
    assert.equal(verifyTdx({ quote, measurement: Buffer.from(q.mrtd), enclaveKey, now }).ok, false);
  });
  it('refuses a VM that wrote down no kernel, at the router and when the node starts', () => {
    const silent = resigned((b) => b.fill(0, RTMR(1), RTMR(3)));
    const s = parseTdxQuote(silent);
    assert.equal(kernelMeasured(q), true);
    assert.equal(kernelMeasured(s), false);
    assert.match(image({ quote: silent, measurement: tdxImage(s), enclaveKey, now }).detail, /did not write down which kernel it started \(RTMR1 and RTMR2 are empty\)/);
    assert.throws(() => tdxClaim(silent, enclaveKey), /did not write down which kernel it started .*routers refuse it/);
    // One of the two is enough: a kernel the firmware starts itself is in RTMR1, one a boot loader starts in RTMR2.
    assert.equal(kernelMeasured(parseTdxQuote(resigned((b) => b.fill(0, RTMR(2), RTMR(3))))), true);
  });
  it('is said whole, with the five measurements under it', () => {
    const lines = tdxImageLines(q);
    assert.equal(lines[0], `image  ${tdxImage(q).toString('hex')}`);
    assert.deepEqual(lines.filter((l) => /^  (MRTD|RTMR)/.test(l)).map((l) => l.trim().split(/\s+/)[0]), ['MRTD', 'RTMR0', 'RTMR1', 'RTMR2', 'RTMR3']);
    assert.ok(lines.includes(`  MRTD   ${q.mrtd.toString('hex')}`));
    assert.ok(lines.includes('  RTMR3  empty'));
  });
  it('is what orrery enclave verify --quote prints, and what its --measurement takes', () => {
    const run = (...more: string[]) => spawnSync(process.execPath, [fileURLToPath(new URL('../node_modules/tsx/dist/cli.mjs', import.meta.url)), fileURLToPath(new URL('../src/cli.ts', import.meta.url)), 'enclave', 'verify', '--quote', fileURLToPath(path), '--offline', ...more], { encoding: 'utf8' });
    const whole = tdxImage(q).toString('hex');
    const said = JSON.parse(run('--json').stdout) as { image: string; measurements: Record<string, string>; checks: { name: string; ok: boolean }[] };
    assert.equal(said.image, whole);
    assert.deepEqual(Object.keys(said.measurements), ['mrtd', 'rtmr0', 'rtmr1', 'rtmr2', 'rtmr3']);
    assert.equal(said.measurements.rtmr1, q.rtmr[1].toString('hex'));
    const row = (m: string) => (JSON.parse(run('--json', '--measurement', m).stdout) as typeof said).checks.find((c) => c.name === 'image')!.ok;
    assert.equal(row(whole), true);
    assert.equal(row(q.mrtd.toString('hex')), false);
    const text = run().stdout;
    assert.ok(text.includes(`image  ${whole}`), text);
    assert.match(text, /RTMR2  8652f0ca/);
  });
});

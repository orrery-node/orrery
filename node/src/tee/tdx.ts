// The built-in hardware verifier for Intel TDX. A TDX quote is checked the way Intel specifies, with Node's crypto
// and Intel's own root: the platform's certificate (PCK) chains to Intel's SGX root, Intel's quoting enclave signed
// for the key that signed this quote, that key signed the quote, the VM was not launched in debug mode, it booted
// the image the provider claimed on chain, and the quote names the key the router is about to seal prompts to.
//
// The image is all five of the measurements a TDX VM carries, not the first alone. MRTD covers what was loaded before
// the VM ran, which is its firmware; the kernel, its command line and everything after them are written by the VM as it
// starts into four runtime registers (RTMR0 to RTMR3). Two VMs with the same firmware and different kernels share an
// MRTD, so a claim that named the MRTD would let either stand in for the other.
import { createHash, createPublicKey, verify as verifySig, X509Certificate, type KeyObject } from 'node:crypto';
import type { Check } from './snp.ts';
import { revocation } from './crl.ts';
import { acceptable, platformTcb, readTcbInfo, tcbStatus, type TcbSource } from './tcb.ts';

/** SHA-256 fingerprint of Intel's SGX Root CA, which TDX platform certificates chain to. */
export const INTEL_ROOT = '44a0196b2b99f889b8e149e95b807a350e7424964399e885a7cbb8ccfab674d3';

const BODY = 48, BODY_LEN = 584, SIGNED = BODY + BODY_LEN;

export type TdxQuote = { version: number; debug: boolean; mrtd: Buffer; rtmr: Buffer[]; reportData: Buffer; signature: Buffer; attestKey: Buffer; qeReport: Buffer; qeSignature: Buffer; qeAuth: Buffer; certs: string[] };
export type TdxVerdict = { ok: boolean; reason: string; quote?: TdxQuote; checks?: Check[] };

export function parseTdxQuote(raw: Buffer): TdxQuote {
  if (raw.length < SIGNED + 4 + 128) throw new Error('too short to be a TDX quote');
  const version = raw.readUInt16LE(0);
  if (version !== 4) throw new Error(`quote version ${version} is not supported (version 4 is)`);
  if (raw.readUInt16LE(2) !== 2) throw new Error('the quote is not signed with ECDSA P-256');
  if (raw.readUInt32LE(4) !== 0x81) throw new Error('this is not a TDX quote');
  const attrs = raw.readBigUInt64LE(BODY + 120);
  let o = SIGNED + 4;
  const signature = raw.subarray(o, o + 64); o += 64;
  const attestKey = raw.subarray(o, o + 64); o += 64;
  if (raw.readUInt16LE(o) !== 6) throw new Error('the quote carries no quoting-enclave report');
  o += 6;
  const qeReport = raw.subarray(o, o + 384); o += 384;
  const qeSignature = raw.subarray(o, o + 64); o += 64;
  const authLen = raw.readUInt16LE(o); o += 2;
  const qeAuth = raw.subarray(o, o + authLen); o += authLen;
  if (raw.readUInt16LE(o) !== 5) throw new Error('the quote carries no certificate chain');
  const certLen = raw.readUInt32LE(o + 2); o += 6;
  const certs = raw.subarray(o, o + certLen).toString('latin1').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
  return { version, debug: (attrs & 1n) !== 0n, mrtd: raw.subarray(BODY + 136, BODY + 184), rtmr: [0, 1, 2, 3].map((i) => raw.subarray(BODY + 328 + 48 * i, BODY + 376 + 48 * i)), reportData: raw.subarray(BODY + 520, BODY + 584), signature, attestKey, qeReport, qeSignature, qeAuth, certs };
}

const IMAGE_LABEL = 'orrery-tdx-image-1';

/** The image a TDX VM booted, as a node claims it on chain: SHA-384 over the label, MRTD and RTMR0 to RTMR3 in order. */
export function tdxImage(q: Pick<TdxQuote, 'mrtd' | 'rtmr'>): Buffer {
  const h = createHash('sha384').update(IMAGE_LABEL).update(q.mrtd);
  for (const r of q.rtmr) h.update(r);
  return h.digest();
}

/** Whether the VM wrote down the kernel it started. A firmware that measures nothing leaves both registers at zero, and
 * then the image says which firmware it was and nothing about what ran on it. */
export const kernelMeasured = (q: Pick<TdxQuote, 'rtmr'>) => [q.rtmr[1], q.rtmr[2]].some((r) => r.some((b) => b !== 0));

const KERNEL_UNMEASURED = 'the VM did not write down which kernel it started (RTMR1 and RTMR2 are empty), so its image names the firmware alone';

const MEASURED: [string, string][] = [
  ['MRTD', 'the firmware'], ['RTMR0', 'the firmware’s settings'], ['RTMR1', 'the boot loader or kernel the firmware started'],
  ['RTMR2', 'what the boot loader started: kernel, command line, initial disk'], ['RTMR3', 'what the software in the VM added itself'],
];

/** The image and the five measurements under it, for a person who wants to pin it or compare it with a build. */
export function tdxImageLines(q: Pick<TdxQuote, 'mrtd' | 'rtmr'>): string[] {
  const five = [q.mrtd, ...q.rtmr];
  return [`image  ${tdxImage(q).toString('hex')}`, ...five.flatMap((m, i) => [`  ${MEASURED[i][0].padEnd(6)} ${m.every((b) => b === 0) ? 'empty' : m.toString('hex')}`, `         ${MEASURED[i][1]}`])];
}

/** The image check: what the quote measured against the image on chain, in one line. */
function imageCheck(q: TdxQuote, claimed: Buffer): Check {
  const image = tdxImage(q);
  if (!image.equals(claimed)) return { name: 'image', ok: false, detail: q.mrtd.equals(claimed) ? 'the claim on chain names the VM’s firmware alone (its MRTD), not the kernel it started; orrery-node 1.20.0 claims all five measurements' : 'the VM booted a different image than the one claimed on chain' };
  if (!kernelMeasured(q)) return { name: 'image', ok: false, detail: KERNEL_UNMEASURED };
  return { name: 'image', ok: true, detail: `booted ${image.toString('hex').slice(0, 32)}…, firmware and kernel measured` };
}

/** A raw P-256 public key (x then y, 32 bytes each) as a key object. */
function p256(raw: Buffer): KeyObject {
  return createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(0, 32).toString('base64url'), y: raw.subarray(32, 64).toString('base64url') }, format: 'jwk' });
}

const current = (c: X509Certificate, now: Date) => new Date(c.validFrom) <= now && now <= new Date(c.validTo);

/** The platform family (FMSPC) in a quote's certificate: what Intel's TCB list is asked for. Null if it cannot be read. */
export function tdxFmspc(quote: Buffer): string | null {
  try {
    return platformTcb(new X509Certificate(parseTdxQuote(quote).certs[0]), quote).fmspc;
  } catch {
    return null;
  }
}

export function verifyTdx(o: { quote: Buffer; measurement: Buffer; enclaveKey: Buffer; now?: Date; allowDebug?: boolean; root?: string; crls?: Buffer[]; tcb?: TcbSource | null; allowOutdated?: boolean }): TdxVerdict {
  let q: TdxQuote;
  try {
    q = parseTdxQuote(o.quote);
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
  if (q.certs.length < 3) return { ok: false, reason: 'the quote does not carry the platform’s full certificate chain', quote: q };
  let pck: X509Certificate, mid: X509Certificate, root: X509Certificate;
  try {
    [pck, mid, root] = q.certs.slice(0, 3).map((c) => new X509Certificate(c));
  } catch {
    return { ok: false, reason: 'the platform certificate could not be read', quote: q };
  }
  // Every check runs, so a caller can show all of them; the verdict is the first one that failed.
  const now = o.now ?? new Date();
  const chained = createHash('sha256').update(root.raw).digest('hex') === (o.root ?? INTEL_ROOT) && root.verify(root.publicKey) && mid.verify(root.publicKey) && pck.verify(mid.publicKey) && [root, mid, pck].every((c) => current(c, now));
  const qeSigned = verifySig('sha256', q.qeReport, { key: pck.publicKey, dsaEncoding: 'ieee-p1363' }, q.qeSignature);
  const vouched = q.qeReport.subarray(320, 352).equals(createHash('sha256').update(q.attestKey).update(q.qeAuth).digest());
  const signed = verifySig('sha256', o.quote.subarray(0, SIGNED), { key: p256(q.attestKey), dsaEncoding: 'ieee-p1363' }, q.signature);
  const checks: Check[] = [
    { name: 'platform certificate', ok: chained, detail: chained ? "chains to Intel's root (pinned)" : 'the platform certificate does not chain to Intel’s root' },
    { name: 'quoting enclave', ok: qeSigned && vouched, detail: !qeSigned ? 'Intel’s quoting enclave report is not signed by that platform' : !vouched ? 'the quoting enclave did not vouch for the key that signed this quote' : "Intel's quoting enclave vouches for the signing key" },
    { name: 'signature', ok: signed, detail: signed ? 'that key signed this exact quote' : 'the quote is not signed by the attested key' },
    { name: 'debugging', ok: !q.debug || !!o.allowDebug, detail: !q.debug ? "off: the host cannot read this VM's memory" : o.allowDebug ? 'allowed (accepted because you said so)' : 'the VM was launched with debugging allowed, so its memory can be read by the host' },
    imageCheck(q, o.measurement),
    { name: 'encryption key', ok: q.reportData.subarray(0, 32).equals(o.enclaveKey), detail: q.reportData.subarray(0, 32).equals(o.enclaveKey) ? `the quote names ${o.enclaveKey.toString('hex').slice(0, 32)}…` : 'the quote does not name this encryption key' },
  ];
  // Intel's revocation lists, when the caller has them: the platform's certificate, and the CA that issued it.
  if (o.crls) {
    const leaf = revocation([pck], mid, o.crls, now), ca = revocation([mid], root, o.crls, now);
    checks.splice(1, 0, leaf.revoked || ca.revoked ? { name: 'revocation', ok: false, detail: leaf.revoked ? 'Intel has revoked this platform’s certificate' : 'Intel has revoked the CA that issued this platform’s certificate' }
      : !leaf.checked ? { name: 'revocation', ok: true, skipped: true, detail: "Intel's current revocation list could not be read; not checked" }
      : { name: 'revocation', ok: true, detail: `not on Intel's revocation list (${leaf.listed} platforms revoked, list of ${leaf.asOf!.toISOString().slice(0, 10)})` });
  }
  // Intel's TCB list for this platform family, when the caller has it: is the microcode and TDX module it runs current?
  if (o.tcb !== undefined) {
    const skip = (why: string): Check => ({ name: 'patch level', ok: true, skipped: true, detail: `${why}; not checked` });
    let level: Check;
    const read = o.tcb ? readTcbInfo(o.tcb.body, o.tcb.chain, { root: o.root ?? INTEL_ROOT, now }) : null;
    if (!read) level = skip("Intel's TCB list for this platform could not be read");
    else if ('problem' in read) level = skip(read.problem);
    else {
      try {
        const v = tcbStatus(platformTcb(pck, o.quote), read.info);
        const said = `Intel lists this platform as ${v.status}${v.tcbDate ? ` (level of ${v.tcbDate.slice(0, 10)})` : ''}`;
        const anyway = o.allowOutdated ? ', accepted because you said so' : '';
        level = v.status === 'Unsupported' ? { name: 'patch level', ok: !!o.allowOutdated, detail: `older than every level Intel supports (${v.module ?? v.platform})${anyway}` }
          : acceptable(v.status) ? { name: 'patch level', ok: true, detail: `${said}${v.advisories.length ? `, with ${v.advisories.length} ${v.advisories.length === 1 ? 'advisory' : 'advisories'} to read` : ''}` }
          : { name: 'patch level', ok: !!o.allowOutdated, detail: `${said}: fixes Intel has published are missing${anyway}` };
      } catch (e) {
        level = skip((e as Error).message);
      }
    }
    const at = checks.findIndex((c) => c.name === 'revocation');
    checks.splice(at >= 0 ? at + 1 : 1, 0, level);
  }
  const failed = checks.find((c) => !c.ok);
  return { ok: !failed, reason: failed ? failed.detail : 'Intel TDX quote verified', quote: q, checks };
}

/** What a node lists on chain from its TDX quote: the image it booted. Refuses a quote made for another key. */
export function tdxClaim(quote: Buffer, enclaveKey: Buffer): { measurement: Buffer; debug: boolean } {
  const q = parseTdxQuote(quote);
  if (!q.reportData.subarray(0, 32).equals(enclaveKey)) throw new Error(`this quote was not made for this node's encryption key; ask for one with report data ${Buffer.concat([enclaveKey, Buffer.alloc(32)]).toString('hex')}`);
  if (!kernelMeasured(q)) throw new Error(`${KERNEL_UNMEASURED}; routers refuse it. Start the VM with firmware that measures what it boots`);
  return { measurement: tdxImage(q), debug: q.debug };
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';
import { describe, it } from 'node:test';
import { parseTdxQuote, tdxImage, verifyTdx } from '../src/tee/tdx.ts';

// The same real Sapphire Rapids quote tdx.test.ts reads (go-tdx-guest test data), changed one way at a time.
const quote = readFileSync(new URL('./fixtures/tdx-spr-quote.dat', import.meta.url));
const parsed = parseTdxQuote(quote);
const now = new Date(new Date(new X509Certificate(parsed.certs[0]).validFrom).getTime() + 86_400_000);
const base = { quote, measurement: tdxImage(parsed), enclaveKey: Buffer.from(parsed.reportData.subarray(0, 32)), now };
const changed = (f: (b: Buffer) => void) => { const b = Buffer.from(quote); f(b); return b; };
const nth = (b: Buffer, s: string, n: number) => { let at = -1; for (let i = 0; i <= n; i++) at = b.indexOf(s, at + 1, 'latin1'); return at; };

describe('Intel TDX quotes that are refused, and why', () => {
  it('a quote that passes runs every check, in order, and says it was verified', () => {
    const v = verifyTdx(base);
    assert.equal(v.reason, 'Intel TDX quote verified');
    assert.deepEqual(v.checks?.map((c) => [c.name, c.ok]), [['platform certificate', true], ['quoting enclave', true], ['signature', true], ['debugging', true], ['image', true], ['encryption key', true]]);
  });

  it('too short to be a quote', () => {
    assert.deepEqual(verifyTdx({ ...base, quote: quote.subarray(0, 700) }), { ok: false, reason: 'too short to be a TDX quote' });
  });

  it('a quote version other than 4', () => {
    assert.equal(verifyTdx({ ...base, quote: changed((b) => b.writeUInt16LE(5, 0)) }).reason, 'quote version 5 is not supported (version 4 is)');
  });

  it('a quote not signed with ECDSA P-256', () => {
    assert.equal(verifyTdx({ ...base, quote: changed((b) => b.writeUInt16LE(3, 2)) }).reason, 'the quote is not signed with ECDSA P-256');
  });

  it('an SGX quote, which is not a TDX one', () => {
    assert.equal(verifyTdx({ ...base, quote: changed((b) => b.writeUInt32LE(0, 4)) }).reason, 'this is not a TDX quote');
  });

  it('a quote without the quoting enclave\u2019s report', () => {
    assert.equal(verifyTdx({ ...base, quote: changed((b) => b.writeUInt16LE(7, 48 + 584 + 4 + 128)) }).reason, 'the quote carries no quoting-enclave report');
  });

  it('a quote that carries only part of the platform\u2019s certificate chain, said with the quote as read', () => {
    const v = verifyTdx({ ...base, quote: changed((b) => { b[nth(b, '-----BEGIN CERTIFICATE-----', 2) + 5] = 0x58; }) });
    assert.equal(v.ok, false);
    assert.equal(v.reason, 'the quote does not carry the platform\u2019s full certificate chain');
    assert.equal(v.quote?.certs.length, 2);
  });

  it('a platform certificate that cannot be read', () => {
    const v = verifyTdx({ ...base, quote: changed((b) => { const at = nth(b, '-----BEGIN CERTIFICATE-----', 0) + 28; b.fill(0x41, at, at + 120); }) });
    assert.equal(v.reason, 'the platform certificate could not be read');
  });

  it('a VM launched in debug mode is read as such, and its debugging check fails unless debugging is allowed', () => {
    const debug = changed((b) => { b[48 + 120] |= 1; });
    assert.equal(parseTdxQuote(debug).debug, true);
    assert.equal(parsed.debug, false);
    const refused = verifyTdx({ ...base, quote: debug }).checks?.find((c) => c.name === 'debugging');
    assert.equal(refused?.ok, false);
    const allowed = verifyTdx({ ...base, quote: debug, allowDebug: true }).checks?.find((c) => c.name === 'debugging');
    assert.deepEqual([allowed?.ok, allowed?.detail], [true, 'allowed (accepted because you said so)']);
  });

  it('without Intel\u2019s revocation and TCB lists, both checks are said as not checked and the quote still passes on the rest', () => {
    const v = verifyTdx({ ...base, crls: [], tcb: null });
    assert.equal(v.ok, true);
    assert.deepEqual(v.checks?.slice(1, 3).map((c) => [c.name, c.ok, c.skipped, c.detail]), [
      ['revocation', true, true, "Intel's current revocation list could not be read; not checked"],
      ['patch level', true, true, "Intel's TCB list for this platform could not be read; not checked"],
    ]);
  });
});

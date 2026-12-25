import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTdxQuote, tdxImage, verifyTdx } from '../src/tee/tdx.ts';
import { enclaveLine } from '../src/provider/enclave-line.ts';
import type { TcbSource } from '../src/tee/tcb.ts';

// A node whose enclave is the real Sapphire Rapids quote, checked by its own provider check as a router would check it.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const quote = fixture('tdx-spr-quote.dat');
const q = parseTdxQuote(quote);
const tcb = JSON.parse(fixture('intel-tdx-tcb.json').toString('utf8')) as TcbSource;
const crls = [fixture('intel-pck-platform.crl'), fixture('intel-root.crl')];
const now = new Date('2026-11-12T00:00:00Z');
const tdx = (o: { crls?: Buffer[]; tcb?: TcbSource | null; allowOutdated?: boolean }) =>
  verifyTdx({ quote, measurement: tdxImage(q), enclaveKey: Buffer.from(q.reportData.subarray(0, 32)), now, ...o });
const on = { claimed: true, live: true };

describe('the provider check judges its enclave as routers do', () => {
  it('a platform Intel lists as out of date fails here, as every router refuses it, where the roots alone passed it', () => {
    assert.deepEqual(enclaveLine(tdx({}), on), { ok: true, what: 'enclave', detail: 'Intel TDX quote verified; routers can send you :private requests' });
    const line = enclaveLine(tdx({ crls, tcb }), on);
    assert.equal(line.ok, false);
    assert.match(line.detail, /^a router would refuse it: older than every level Intel supports \(/);
  });

  it('lists that could not be read: a note naming what did not run and what a --full-check router does', () => {
    assert.deepEqual(enclaveLine(tdx({ crls: [], tcb: null }), on), {
      ok: null,
      what: 'enclave',
      detail: "Intel TDX quote verified, without revocation and patch level (Intel's current revocation list could not be read; Intel's TCB list for this platform could not be read); routers can send you :private requests, but one started with --full-check sends nothing until those checks can run",
    });
    assert.match(enclaveLine(tdx({ crls, tcb: null }), on).detail, /without patch level \(.+\); .* until that check can run$/);
  });

  it('every check ran and passed: the claim decides the rest, as before', () => {
    const v = tdx({ crls, tcb, allowOutdated: true });
    assert.deepEqual(enclaveLine(v, on), { ok: true, what: 'enclave', detail: 'Intel TDX quote verified; routers can send you :private requests' });
    assert.deepEqual(enclaveLine(v, { claimed: false, live: false }), { ok: false, what: 'enclave', detail: 'Intel TDX quote verified, but the claim is not on chain: orrery provider attest --config …' });
    assert.deepEqual(enclaveLine(v, { claimed: true, live: false }), { ok: true, what: 'enclave', detail: 'Intel TDX quote verified; the claim on chain has run out (enclave claim, below)' });
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { claimStale, claimStateSentence, claimStep, replacedLine } from '../src/provider/claim-renew.ts';

const now = Date.parse('2026-12-17T21:30:00Z');
const day = 86_400_000;
const key = Buffer.alloc(32, 1);
const report = Buffer.alloc(32, 2);

describe('a node in an enclave whose claim on chain names another key or report', () => {
  it('compares the key first, then the report hash, byte for byte', () => {
    assert.equal(claimStale({ chainKey: key, chainReportHash: report, key, reportHash: report }), null);
    assert.equal(claimStale({ chainKey: Buffer.alloc(32, 9), chainReportHash: Buffer.alloc(32, 9), key, reportHash: report }), 'key');
    assert.equal(claimStale({ chainKey: Uint8Array.from(key), chainReportHash: Buffer.alloc(32, 9), key, reportHash: report }), 'report');
  });

  it('and then the image, which a claim posted before 1.20.0 from an Intel TDX VM named by its firmware alone', () => {
    const same = { chainKey: key, chainReportHash: report, key, reportHash: report }, image = Buffer.alloc(48, 3);
    assert.equal(claimStale({ ...same, chainImage: Uint8Array.from(image), image }), null);
    assert.equal(claimStale({ ...same, chainImage: Buffer.alloc(48, 9), image }), 'image');
    assert.equal(claimStale({ ...same, chainReportHash: Buffer.alloc(32, 9), chainImage: Buffer.alloc(48, 9), image }), 'report');
    assert.match(claimStep({ renew: false, end: now + 5 * day, now, warnedFor: null, stale: 'image' }).line!, /names another image than this node runs with: routers refuse it/);
    assert.match(claimStateSentence({ until: now + 5 * day, stale: 'image', renew: true, readAt: now }, now)!, /^names another image than this node runs with/);
  });

  it('with tee.renew posts a new claim at once, even with days left on the old one', () => {
    assert.deepEqual(claimStep({ renew: true, end: now + 5 * day, now, warnedFor: null, stale: 'key' }), { act: 'renew', line: null, stale: 'key' });
  });

  it('without tee.renew says once what routers do and how to post the claim', () => {
    const first = claimStep({ renew: false, end: now + 5 * day, now, warnedFor: null, stale: 'key' });
    assert.equal(first.act, 'warn');
    assert.equal(first.mark, `key:${now + 5 * day}`);
    assert.equal(first.line, 'enclave claim on chain names another enclave key than this node runs with: routers refuse it ("report names another key") and seal no :private request to it until it posts a claim for this one; post it with orrery provider attest, or set "renew": true under tee in provider.json and the node posts it itself');
    assert.deepEqual(claimStep({ renew: false, end: now + 5 * day, now, warnedFor: first.mark!, stale: 'key' }), { act: 'none', line: null });
    const rep = claimStep({ renew: false, end: now + 5 * day, now, warnedFor: first.mark!, stale: 'report' });
    assert.equal(rep.act, 'warn');
    assert.match(rep.line!, /names another hardware report than this node runs with: routers refuse it \("report does not match the on-chain hash"\)/);
  });

  it('leaves a claim that already ran out to the line about its end', () => {
    const out = claimStep({ renew: false, end: now - 1, now, warnedFor: null, stale: 'key' });
    assert.equal(out.act, 'warn');
    assert.match(out.line!, /^enclave claim on chain ran out at /);
  });

  it('says what the new claim replaced and until when it holds', () => {
    assert.equal(replacedLine({ stale: 'key', until: now + 7 * day, tx: 'abcdefghijklmnopqrstuvwxyz' }), 'enclave claim on chain replaced: it named another enclave key than this node runs with, and the new one names this node\'s and holds until 24 Dec 21:30 UTC  tx abcdefghijkl\u2026');
  });
});

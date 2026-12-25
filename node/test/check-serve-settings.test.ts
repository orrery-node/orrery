import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { imageSourceLine, promptCacheCheckLine, renewCheckLine, sealedOnlyCheckLine, upstreamPlaceLine } from '../src/provider/check.ts';
import { RENEW_WITHIN_MS } from '../src/provider/claim-renew.ts';
import { enclaveKeyRestLine } from '../src/provider/key-rest.ts';
import { SERVE_ROWS } from '../../web/src/lib/private-serve.ts';
import { LINUX_PATHS } from './on-windows.ts';

// orrery provider check on a node in an enclave speaks to each setting the /private page lists for serving sealed
// prompts: tee.renew and tee.sealedOnly here, beside the claim, the prompt cache, where sealed prompts go and the
// folder dataDir names for the enclave key.
const enclave = { tee: { mode: 'snp', renew: true, sealedOnly: true }, upstream: { baseUrl: 'http://127.0.0.1:8000/v1', cacheSalt: true } };
const bare = { tee: { mode: 'snp' }, upstream: { baseUrl: 'http://127.0.0.1:8000/v1' } };
const outside = { tee: null, upstream: { baseUrl: 'http://127.0.0.1:8000/v1' } };

describe('provider check on the settings that serve sealed prompts', () => {
  it('says a sealed-only node answers only prompts sealed to its enclave key, and what to set when it does not', () => {
    const on = sealedOnlyCheckLine(enclave)!;
    assert.equal(on.ok, true);
    assert.equal(on.what, 'sealed only');
    assert.match(on.detail, /^answers only prompts sealed to the enclave key its hardware report names/);
    const off = sealedOnlyCheckLine(bare)!;
    assert.equal(off.ok, null);
    assert.match(off.detail, /^off: this node answers prompts in the clear too/);
    assert.ok(off.detail.endsWith('set "sealedOnly": true under tee in provider.json'));
    assert.equal(sealedOnlyCheckLine(outside), null);
  });

  it('says whether the node keeps its claim on chain going itself, in the window it renews in', () => {
    const on = renewCheckLine(enclave)!;
    assert.equal(on.ok, true);
    assert.equal(on.what, 'claim renewal');
    assert.ok(on.detail.includes(`in the last ${RENEW_WITHIN_MS / 3_600_000} hours of the one it holds`));
    const off = renewCheckLine(bare)!;
    assert.equal(off.ok, null);
    assert.match(off.detail, /^off: when the claim on chain ends, routers seal nothing to this node until orrery provider attest posts a new one/);
    assert.ok(off.detail.endsWith('set "renew": true under tee in provider.json'));
    assert.equal(renewCheckLine(outside), null);
  });

  it('names what GitHub built the image from, and without a record says what routers do', () => {
    const on = imageSourceLine({ repo: 'someone/enclave', tag: 'v1.2.0', commit: 'c'.repeat(40), at: '2026-12-25T10:00:00Z' });
    assert.equal(on.ok, true);
    assert.match(on.detail, /^GitHub built it from someone\/enclave@v1\.2\.0, in the public log since 2026-12-25; routers check the same record$/);
    const off = imageSourceLine(null);
    assert.equal(off.ok, null);
    assert.match(off.detail, /--enclave-images.*--any-enclave-image.*set "source" and "build" under tee$/);
  });

  it('has a line for every setting /private lists for serving sealed prompts, and runs them all', { skip: LINUX_PATHS }, () => {
    const lines: Record<string, unknown> = {
      'tee.renew': renewCheckLine(enclave),
      'tee.sealedOnly': sealedOnlyCheckLine(enclave),
      'tee.source': imageSourceLine(null),
      'upstream.cacheSalt': promptCacheCheckLine(enclave),
      'upstream.baseUrl': upstreamPlaceLine(enclave),
      dataDir: enclaveKeyRestLine('/var/lib/orrery', '/dev/vda1 / ext4 rw,relatime 0 0\n'),
    };
    for (const k of Object.keys(lines)) assert.ok(lines[k], k);
    assert.deepEqual([...Object.keys(lines), 'tee.mode'].sort(), SERVE_ROWS.map((r) => r.key).sort());
    const src = readFileSync(new URL('../src/provider/check.ts', import.meta.url), 'utf8');
    const run = src.slice(src.indexOf('const claim = claimCheckLine(cfg, acct);'), src.indexOf('const place = upstreamPlaceLine(cfg);'));
    assert.match(run, /const renew = renewCheckLine\(cfg\);\s*if \(renew\) out\.push\(renew\);\s*const sealedOnly = sealedOnlyCheckLine\(cfg\);\s*if \(sealedOnly\) out\.push\(sealedOnly\);/);
    assert.match(src, /out\.push\(enclaveLine\(v, \{ claimed, live \}\)\);\s*out\.push\(imageSourceLine\(node\.built\?\.source \?\? null\)\);/);
    assert.match(src, /const keyRest = cfg\.tee \? enclaveKeyRestLine\(node\.dir, readMounts\(\)\) : null;\s*if \(keyRest\) out\.push\(keyRest\);/);
  });
});

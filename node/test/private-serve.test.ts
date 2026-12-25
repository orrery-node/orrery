import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { upstreamPlaceLine } from '../src/provider/sealed-path.ts';
import { renderCheck } from '../src/provider/check.ts';
import { notSealedToEnclave } from '../src/provider/sealed-only.ts';
import { claimStep } from '../src/provider/claim-renew.ts';
import { SERVE_CHECK, SERVE_CONFIG, SERVE_ROWS, SERVE_SAYS } from '../../web/src/lib/private-serve.ts';

// The private inference page shows what a provider sets to serve sealed prompts. The settings and the check line are
// held to the node's own code.
describe('the private inference page on serving sealed prompts', () => {
  const cfg = JSON.parse(SERVE_CONFIG);
  const nodeTs = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');

  it('is a provider.json the node reads as an AMD SEV-SNP enclave', () => {
    assert.match(nodeTs, /\{ mode: 'snp'; report: string; vcek: string \}/);
    assert.match(nodeTs, /& \{ sealedOnly\?: boolean; renew\?: boolean; source\?: string; build\?: string; /);
    assert.match(nodeTs, /cacheSalt\?: boolean/);
    assert.equal(cfg.tee.mode, 'snp');
    assert.equal(typeof cfg.tee.report, 'string');
    assert.equal(typeof cfg.tee.vcek, 'string');
  });

  it('explains each setting it uses, and only those', () => {
    const used = ['upstream.baseUrl', 'tee.mode', 'tee.source', 'tee.renew', 'tee.sealedOnly', 'upstream.cacheSalt', 'dataDir'];
    assert.deepEqual(SERVE_ROWS.map((r) => r.key).sort(), [...used].sort());
    for (const key of used) {
      const value = key.split('.').reduce((o: Record<string, unknown> | undefined, k) => o?.[k] as Record<string, unknown> | undefined, cfg);
      assert.notEqual(value, undefined, `${key} is set in the config shown`);
    }
  });

  it('does what the rows say', () => {
    assert.equal(notSealedToEnclave({ sealedOnly: cfg.tee.sealedOnly, enclave: true, sealed: false, wired: false }), 'plain');
    assert.equal(notSealedToEnclave({ sealedOnly: cfg.tee.sealedOnly, enclave: true, sealed: true, wired: false }), null);
    const now = Date.UTC(2026, 11, 18);
    assert.equal(claimStep({ renew: cfg.tee.renew === true, end: now + 3_600_000, now, warnedFor: null }).act, 'renew');
    assert.equal(claimStep({ renew: cfg.tee.renew === true, end: now + 3 * 86_400_000, now, warnedFor: null }).act, 'none');
  });

  it('quotes the line provider check gives for it', () => {
    const line = upstreamPlaceLine(cfg);
    assert.ok(line);
    assert.equal(renderCheck('node', [line!]).split('\n')[1], SERVE_SAYS.split('\n').find((l) => l.startsWith('✓ sealed prompts')));
    assert.equal(SERVE_CHECK, 'orrery provider check --config provider.json');
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.match(cli, /provider check {3}--config provider\.json/);
  });

  it('shows the config, the table and the line on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /Serve sealed prompts/);
    assert.match(page, /SERVE_ROWS\.map/);
    assert.match(page, /\{SERVE_CONFIG\}/);
    assert.match(page, /\{SERVE_SAYS\}/);
  });
});

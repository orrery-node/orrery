import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enclavesLine, enclavesNoRouterLine, enclavesOldRouterLine, enclavesReport } from '../src/router/enclaves.ts';

const IMAGE = 'e2041c7715ebfcb8a978e2c2f316be99';
const row = (node: string, verified: boolean, extra: Record<string, unknown> = {}) => ({
  node, address: `${node}-addr`, kind: 'AMD SEV-SNP', image: IMAGE, verified, dev: true,
  reason: verified ? 'dev report accepted (local testing)' : 'dev report, not hardware', checkedAt: '2026-12-15T10:00:00.123Z',
  privateModels: verified ? ['llama-3.3-70b', 'qwen3-32b', 'gpt-oss-120b'] : [], sealed24h: verified ? 1234 : 0, ...extra,
});

test('orrery enclaves starts with the router\'s own line, then one row for each node that claims an enclave', () => {
  const rows = [row('Vault Nine', true), row('Glass House', false)];
  assert.deepEqual(enclavesReport({ line: enclavesLine(rows), rows }), [
    "1 of the 2 enclaves on this router's map passed its own check: Vault Nine. A :private prompt is sealed only to it; Glass House (dev report, not hardware) gets none.",
    'Vault Nine  AMD SEV-SNP  image e2041c77…be99  verified: dev report accepted (local testing)  checked 2026-12-15 10:00:00 UTC  :private reaches llama-3.3-70b, qwen3-32b, gpt-oss-120b  1,234 sealed in 24h',
    'Glass House  AMD SEV-SNP  image e2041c77…be99  refused: dev report, not hardware  checked 2026-12-15 10:00:00 UTC  :private reaches nothing  0 sealed in 24h',
  ]);
});

test('a node never checked yet, a short image, and odd entries from the router read plainly', () => {
  const report = enclavesReport({ line: 'L', rows: [row('Fresh', false, { checkedAt: null, image: 'abcd', sealed24h: 'x' }), null, 7, { kind: 'x' }] });
  assert.deepEqual(report, ['L', 'Fresh  AMD SEV-SNP  image abcd  refused: dev report, not hardware  not checked yet  :private reaches nothing  0 sealed in 24h']);
});

test('with no line served it writes the router\'s own, and with no rows it says a :private prompt has nowhere to go', () => {
  assert.deepEqual(enclavesReport({ rows: [] }), ["No node on this router's map claims an enclave, so a :private prompt has nowhere to go yet."]);
  assert.deepEqual(enclavesReport(null), ["No node on this router's map claims an enclave, so a :private prompt has nowhere to go yet."]);
  assert.equal(enclavesReport({ rows: [row('Vault Nine', true)] })[0], "The one enclave on this router's map passed its own check: Vault Nine. A :private prompt is sealed only to it.");
});

test('with no router answering it says how to start one, and a router older than the list is told to restart', () => {
  assert.equal(enclavesNoRouterLine('http://127.0.0.1:8402', 'orrery router'),
    "No router answers at http://127.0.0.1:8402. The enclaves list is a running router's own check of each node's hardware report; start one first: orrery router");
  assert.equal(enclavesOldRouterLine('http://127.0.0.1:8402'), 'The router at http://127.0.0.1:8402 has no enclaves list: it is older than this orrery-node. Restart it to get one.');
});

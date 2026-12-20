import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { enclaveRows, enclavesLine } from '../src/router/enclaves.ts';
import { enclavesHtml } from '../src/router/console.ts';

const NOW = Date.UTC(2026, 11, 15, 10, 30);
const IMG = Buffer.from('010444b390170dd50500027dd4c21310a3f2b1c4d5e6f708192a3b4c5d6e7f80', 'hex');
const entry = (address: string, name: string | null, teeKind: number, tee: { verified: boolean; dev: boolean; reason: string } | null, models: string[] = ['llama-3.3-70b']) => ({
  address,
  account: { teeKind, teeMeasurement: IMG } as never,
  manifest: name === null ? null : ({ name, models: models.map((id) => ({ id })) } as never),
  tee: tee ? { ...tee, enclaveKey: Buffer.alloc(32) } : null,
  teeAt: NOW - 60_000,
});
const trip = (provider: string, ago: number, sealed = true) => ({ at: NOW - ago, sealed, provider });

test('every node that claims an enclave is listed as the router\'s own check came out, verified first, then the busiest', () => {
  const rows = enclaveRows([
    entry('Kest111111', 'Kestrel GPU Co-op', 0, null),
    entry('Refu111111', 'Harbor Nine', 2, { verified: false, dev: false, reason: 'image not on your allow list' }),
    entry('Quie111111', 'Quiet Vault', 1, { verified: true, dev: false, reason: 'Intel TDX quote verified' }, ['qwen3-32b']),
    entry('Vaul111111', 'Vault Nine', 3, { verified: true, dev: false, reason: 'Intel TDX quote verified' }, ['llama-3.3-70b', 'gpt-oss-120b']),
  ], [trip('Vaul111111', 60_000), trip('Vaul111111', 3_600_000), trip('Vaul111111', 25 * 3_600_000), trip('Vaul111111', 1_000, false), trip('Refu111111', 1_000, false)], NOW);
  assert.deepEqual(rows.map((r) => [r.node, r.verified, r.sealed24h]), [['Vault Nine', true, 2], ['Quiet Vault', true, 0], ['Harbor Nine', false, 0]]);
  assert.equal(rows[0].kind, 'Intel TDX + NVIDIA CC');
  assert.equal(rows[0].image, IMG.toString('hex'));
  assert.equal(rows[0].checkedAt, '2026-12-15T10:29:00.000Z');
  assert.deepEqual(rows[0].privateModels, ['llama-3.3-70b', 'gpt-oss-120b']);
  assert.equal(rows[2].kind, 'AMD SEV-SNP');
  assert.deepEqual(rows[2].privateModels, [], 'a refused enclave is reached by no :private prompt');
  assert.equal(rows[2].reason, 'image not on your allow list');
});

test('a node with no name on its list is named by its address, and one never checked says so', () => {
  const [r] = enclaveRows([{ ...entry('Anon12345678', null, 1, { verified: false, dev: true, reason: 'dev report, not hardware' }), teeAt: undefined }], [], NOW);
  assert.equal(r.node, 'Anon1234');
  assert.equal(r.checkedAt, null);
});

test('the line says how many passed, names them, and says who was refused and why', () => {
  assert.equal(enclavesLine([]), "No node on this router's map claims an enclave, so a :private prompt has nowhere to go yet.");
  assert.equal(enclavesLine([{ node: 'Vault Nine', verified: true, reason: 'x' }]), "The one enclave on this router's map passed its own check: Vault Nine. A :private prompt is sealed only to it.");
  assert.equal(enclavesLine([{ node: 'Vault Nine', verified: true, reason: 'x' }, { node: 'Quiet Vault', verified: true, reason: 'x' }]), "All 2 enclaves on this router's map passed its own check: Vault Nine and Quiet Vault. A :private prompt is sealed only to them.");
  assert.equal(enclavesLine([{ node: 'Vault Nine', verified: true, reason: 'x' }, { node: 'Harbor Nine', verified: false, reason: 'image not on your allow list' }]),
    "1 of the 2 enclaves on this router's map passed its own check: Vault Nine. A :private prompt is sealed only to it; Harbor Nine (image not on your allow list) gets none.");
  assert.equal(enclavesLine([{ node: 'Vault Nine', verified: false, reason: 'dev report, not hardware' }]),
    "None of the one enclave on this router's map passed its own check, so a :private prompt is refused for now: Vault Nine (dev report, not hardware).");
});

const served = {
  line: "1 of the 2 enclaves on this router's map passed its own check: Vault Nine. A :private prompt is sealed only to it; Harbor Nine (image not on your allow list) gets none.",
  rows: [
    { node: 'Vault Nine', kind: 'Intel TDX + NVIDIA CC', image: IMG.toString('hex'), verified: true, reason: 'Intel TDX quote verified', checkedAt: '2026-12-15T10:29:00.000Z', privateModels: ['llama-3.3-70b', 'gpt-oss-120b'], sealed24h: 1204 },
    { node: 'Harbor <b>Nine</b>', kind: 'AMD SEV-SNP', image: IMG.toString('hex'), verified: false, reason: 'image not on your allow list', checkedAt: null, privateModels: [], sealed24h: 0 },
  ],
};

test('the console panel lists each enclave, the refused ones dimmed with their reason, the image whole on the pointer', () => {
  const html = enclavesHtml(served);
  assert.ok(html.startsWith(`<p class="lede">${served.line}</p><div class="wrap"><table>`));
  assert.equal((html.match(/<th>/g) ?? []).length, 8);
  assert.ok(html.includes(`<tr><td>Vault Nine</td><td class=go>Intel TDX + NVIDIA CC</td><td title="${IMG.toString('hex')}">010444b390170dd5…</td><td>none</td><td><span class=go>verified</span> · Intel TDX quote verified</td><td>2026-12-15 10:29</td><td>llama-3.3-70b, gpt-oss-120b</td><td>1,204</td></tr>`));
  assert.ok(html.includes('<tr class=off><td>Harbor &lt;b&gt;Nine&lt;/b&gt;</td><td>AMD SEV-SNP</td>'));
  assert.ok(html.includes('<td><span class=stop>refused</span> · image not on your allow list</td><td>not yet</td><td>none</td><td>0</td></tr>'));
  assert.equal(enclavesHtml({ line: "No node on this router's map claims an enclave, so a :private prompt has nowhere to go yet.", rows: [] }), `<p class="lede">No node on this router's map claims an enclave, so a :private prompt has nowhere to go yet.</p>`);
});

test('the panel runs the same when the console inlines its source', () => {
  const inlined = runInNewContext(`(${enclavesHtml.toString()})(r)`, { r: served }) as string;
  assert.equal(inlined, enclavesHtml(served));
});

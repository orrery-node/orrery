import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enclavesStatusText, handle } from '../src/mcp.ts';
import { enclavesLine } from '../src/router/enclaves.ts';

const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 404, headers: { get: () => null }, json: async () => body });
const row = (node: string, verified: boolean, privateModels: string[], reason = verified ? 'dev report accepted (local testing)' : 'dev report, not hardware') =>
  ({ node, address: `${node}-addr`, kind: 'AMD SEV-SNP', image: 'e2041c7715ebfcb8a978e2c2f316be99', verified, dev: true, reason, checkedAt: '2026-12-15T10:00:00.000Z', privateModels, sealed24h: verified ? 3 : 0 });
const status = async (enclaves: (() => unknown) | null) => ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://r', (async (url: string) => {
  if (url.endsWith('/orrery/status')) return reply({ spentToday: '0.000016', channels: [], providers: [], privateOnly: true });
  if (url.endsWith('/orrery/enclaves')) return enclaves ? enclaves() : reply({ error: 'not found' }, false);
  return reply({ rows: [] });
}) as never, '0')) as { result: { content: { text: string }[] } }).result.content[0].text.split('\n');

test('the status tool says which enclaves on the map passed the router\'s own check, in the router\'s words, then the models a :private prompt can reach there', async () => {
  const rows = [row('Vault Nine', true, ['llama-3.3-70b', 'qwen3-32b', 'gpt-oss-120b']), row('Glass House', false, ['llama-3.3-70b'])];
  const line = enclavesLine(rows);
  const lines = await status(() => reply({ line, rows }));
  const at = lines.indexOf(`enclaves: ${line}`);
  assert.ok(at > 0);
  assert.equal(line, "1 of the 2 enclaves on this router's map passed its own check: Vault Nine. A :private prompt is sealed only to it; Glass House (dev report, not hardware) gets none.");
  assert.equal(lines[at - 1], 'private only: every request goes sealed to an enclave this router verified, or not at all');
  assert.equal(lines[at + 1], 'models a :private prompt can reach: llama-3.3-70b, qwen3-32b, gpt-oss-120b');
});

test('with no enclave that passed, the status tool says why each was refused and names no model', async () => {
  const rows = [row('Vault Nine', false, [])];
  const lines = await status(() => reply({ line: enclavesLine(rows), rows }));
  assert.ok(lines.includes("enclaves: None of the one enclave on this router's map passed its own check, so a :private prompt is refused for now: Vault Nine (dev report, not hardware)."));
  assert.ok(!lines.some((l) => l.startsWith('models a :private prompt can reach')));
  const none = await status(() => reply({ line: enclavesLine([]), rows: [] }));
  assert.ok(none.includes("enclaves: No node on this router's map claims an enclave, so a :private prompt has nowhere to go yet."));
});

test('a router older than /orrery/enclaves, or one that answers it with something else, leaves both lines out', async () => {
  const before = await status(null);
  assert.ok(!before.some((l) => l.startsWith('enclaves:') || l.startsWith('models a :private prompt can reach')));
  for (const odd of [() => reply(null), () => reply({ rows: [row('Vault Nine', true, ['m'])] }), () => reply({ line: 7 }), () => { throw new Error('fetch failed'); }]) {
    const lines = await status(odd);
    assert.ok(!lines.some((l) => l.startsWith('enclaves:') || l.startsWith('models a :private prompt can reach')));
    assert.ok(lines[0].startsWith('spent today: $0.000016'));
  }
});

test('models shared by two enclaves are named once, odd entries are skipped, and past eight the rest are counted', () => {
  const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
  const text = enclavesStatusText({ line: 'L', rows: [row('One', true, ['a', 'b', 'c']), row('Two', true, ['b', 'c', 'd']), null, { verified: true, privateModels: [7, '', 'e'] }, row('Three', false, ['z'])] });
  assert.equal(text, 'enclaves: L\nmodels a :private prompt can reach: a, b, c, d, e');
  assert.equal(enclavesStatusText({ line: 'L', rows: [row('One', true, many)] }), 'enclaves: L\nmodels a :private prompt can reach: a, b, c, d, e, f, g, h and 2 more');
  assert.equal(enclavesStatusText({ line: 'L', rows: 'none' }), 'enclaves: L');
  assert.equal(enclavesStatusText(undefined), '');
  assert.equal(enclavesStatusText({ line: '' }), '');
});

test('the status tool says, in its description, that it names the enclaves that passed and the models a :private prompt can reach', async () => {
  const list = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }, 'http://r', (async () => reply({})) as never, '0')) as { result: { tools: { name: string; description: string }[] } };
  assert.ok(list.result.tools.find((t) => t.name === 'status')!.description.includes('which nodes on its map claim a GPU enclave and which passed its own check of their hardware report (and the models a :private prompt can reach there)'));
});

test('the status tool ends the enclave lines with the requests that had to go sealed and found no verified enclave, in the router\'s own words', async () => {
  const rows = [row('Vault Nine', true, ['llama-3.3-70b'])];
  const line = enclavesLine(rows);
  const said = 'Since this router started, 8 requests that had to go sealed found no verified enclave serving their model, so nothing was sent: deepseek-v3 (7), bge-m3 (1). None of them has a verified enclave yet.';
  const lines = await status(() => reply({ line, rows, refused: { total: 8, line: said, models: [] } }));
  const at = lines.indexOf(`enclaves: ${line}`);
  assert.ok(at > 0);
  assert.equal(lines[at + 1], 'models a :private prompt can reach: llama-3.3-70b');
  assert.equal(lines[at + 2], `private requests refused: ${said}`);
  const none = await status(() => reply({ line: enclavesLine([]), rows: [], refused: { total: 1, line: 'Since this router started, 1 request that had to go sealed found no verified enclave serving its model, so nothing was sent: deepseek-v3 (1). No verified enclave serves it yet.', models: [] } }));
  const noneAt = none.indexOf("enclaves: No node on this router's map claims an enclave, so a :private prompt has nowhere to go yet.");
  assert.ok(noneAt > 0);
  assert.ok(none[noneAt + 1].startsWith('private requests refused: Since this router started, 1 request '));
});

test('with nothing refused, or from a router that does not count them, the refused line is left out', () => {
  for (const refused of [undefined, null, { total: 0, line: '', models: [] }, { line: 7 }, 'none']) {
    assert.equal(enclavesStatusText({ line: 'L', rows: [], refused }), 'enclaves: L');
  }
  assert.equal(enclavesStatusText({ line: '', refused: { line: 'Since this router started, 1 request …' } }), '');
});

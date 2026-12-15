import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../src/mcp.ts';
import { pinnedImages, pinnedStatusPart, privateJobsPastList } from '../src/spend.ts';

const VAULT = 'e2041c7715ebfcb8a978e2c2f316be99';
const OTHER = 'a3f2b1c4d5e6f708192a3b4c5d6e7f80';
const job = (name: string, extra: Record<string, unknown> = {}) => ({ name, budget: '0.050000', spent: '0.000016', left: '0.049984', answers: 2, sealed: 2, private: true, ...extra });

const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const status = async (tasks: unknown[]) => ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://r', (async (url: string) => {
  if (url.endsWith('/orrery/status')) return reply({ spentToday: '0.000016', channels: [], providers: [] });
  if (url.endsWith('/orrery/tasks')) return reply({ tasks });
  return reply({ rows: [] });
}) as never, '0')) as { result: { content: { text: string }[] } }).result.content[0].text.split('\n');

test('a pinned job\'s line in the status tool says which images it is held to and what that means, after its private mark', async () => {
  const lines = await status([job('rehearsal-pinned-job', { images: [VAULT] }), job('two-builds', { answers: 0, sealed: 0, images: [OTHER, VAULT] })]);
  const at = lines.indexOf('tasks:');
  assert.equal(lines[at + 1], 'rehearsal-pinned-job: $0.000016 of $0.050000 spent, $0.049984 left, 2 answers, 2 of them sealed to an enclave this router verified; private, so a step no verified enclave can answer is refused; pinned to e2041c77…be99, so every answer comes from an enclave this router verified that booted that image');
  assert.equal(lines[at + 2], 'two-builds: $0.000016 of $0.050000 spent, $0.049984 left, 0 answers; private, so a step no verified enclave can answer is refused; pinned to a3f2b1c4…7f80, e2041c77…be99, so every answer comes from an enclave this router verified that booted one of those images');
});

test('a job not pinned, not private, or with images that are not hex reads as before', async () => {
  const plain = (await status([job('docs-note')]))[(await status([job('docs-note')])).indexOf('tasks:') + 1];
  assert.equal(plain, 'docs-note: $0.000016 of $0.050000 spent, $0.049984 left, 2 answers, 2 of them sealed to an enclave this router verified; private, so a step no verified enclave can answer is refused');
  for (const odd of [job('docs-note', { images: [] }), job('docs-note', { images: ['<b>vault</b>', 7] }), job('docs-note', { images: VAULT })]) {
    const lines = await status([odd]);
    assert.equal(lines[lines.indexOf('tasks:') + 1], plain);
  }
  const open = await status([{ ...job('open-job', { images: [VAULT] }), private: false }]);
  assert.ok(!open.some((l) => l.includes('pinned to')));
  assert.deepEqual(pinnedImages({ private: true, images: [VAULT, 'xyz', OTHER.toUpperCase()] }), [VAULT]);
  assert.equal(pinnedStatusPart({ private: false, images: [VAULT] }), '');
});

test('a pinned private job past the newest ten says so in its parentheses, and the others as before', () => {
  assert.equal(privateJobsPastList([job('old-pinned', { images: [VAULT] }), job('old-private'), { ...job('old-open'), private: false }], 10),
    'Private jobs past the newest 10: old-pinned ($0.000016 spent, 2 sealed, pinned to e2041c77…be99), old-private ($0.000016 spent, 2 sealed). orrery tasks --private lists every private job.');
});

test('the status tool says, in its description, that it names the images a pinned job is held to', async () => {
  const list = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }, 'http://r', (async () => reply({})) as never, '0')) as { result: { tools: { name: string; description: string }[] } };
  assert.ok(list.result.tools.find((t) => t.name === 'status')!.description.includes('every task with what it has spent and has left (and, for a job pinned to enclave images, which ones)'));
});

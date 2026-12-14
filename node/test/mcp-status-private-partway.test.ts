import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../src/mcp.ts';
import { privatePartwayLine, privateSinceCell } from '../src/spend.ts';

const AT = Date.parse('2026-12-14T15:33:51.578Z');
const job = (name: string, firstAt?: number, privateAt?: number, priv = true) => ({ name, budget: '0.050000', spent: '0.000018', left: '0.049982', answers: 3, sealed: 2, ...(priv ? { private: true } : {}), ...(firstAt === undefined ? {} : { firstAt }), ...(privateAt === undefined ? {} : { privateAt }) });

test('the jobs made private partway are named with since when, as orrery tasks --private ends their rows', () => {
  const late = job('nightly-review', AT - 47, AT);
  assert.equal(privatePartwayLine([late, job('audit-7', AT, AT), job('docs-fix', AT - 5, AT - 5)]),
    'Made private partway: nightly-review since 2026-12-14 15:33:51 UTC; answers it got before then went out as a plain job\'s. 2 other private jobs were private from their first request.');
  assert.ok(privatePartwayLine([late]).endsWith('as a plain job\'s.'));
  assert.ok(privatePartwayLine([late]).includes(`nightly-review ${privateSinceCell({ private: true, firstAt: late.firstAt, privateAt: late.privateAt }).slice('private '.length)};`));
  assert.equal(privatePartwayLine([late, job('second', AT - 900_000, AT - 600_000), job('audit-7', AT, AT)]),
    'Made private partway: nightly-review since 2026-12-14 15:33:51 UTC, second since 2026-12-14 15:23:51 UTC; answers they got before then went out as plain jobs\'. 1 other private job was private from its first request.');
});

test('with no job made private partway there is no line: from the start, a plain job, or a book without the time', () => {
  assert.equal(privatePartwayLine([job('audit-7', AT, AT), job('plain', AT - 47, AT, false), job('old-book')]), '');
  assert.equal(privatePartwayLine([]), '');
  const many = Array.from({ length: 12 }, (_, i) => job(`j${i}`, AT - 1000, AT + i * 1000));
  assert.ok(privatePartwayLine(many).includes(', j9 since 2026-12-14 15:34:00 UTC, and 2 more; answers they got'));
});

test('the status tool of orrery mcp puts the line under its jobs, and leaves the job lines as they were', async () => {
  const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  const run = async (tasks: unknown[]) => ((await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://r', (async (url: string) => {
    if (url.endsWith('/orrery/status')) return reply({ spentToday: '0.000018', channels: [], providers: [] });
    if (url.endsWith('/orrery/tasks')) return reply({ tasks });
    return reply({ rows: [] });
  }) as never, '0')) as { result: { content: { text: string }[] } }).result.content[0].text.split('\n');
  const lines = await run([job('nightly-review', AT - 47, AT), job('audit-7', AT, AT)]);
  const at = lines.indexOf('tasks:');
  assert.equal(lines[at + 1], 'nightly-review: $0.000018 of $0.050000 spent, $0.049982 left, 3 answers, 2 of them sealed to an enclave this router verified; private, so a step no verified enclave can answer is refused');
  assert.equal(lines[at + 4], 'Made private partway: nightly-review since 2026-12-14 15:33:51 UTC; answers it got before then went out as a plain job\'s. 1 other private job was private from its first request.');
  assert.ok(!(await run([job('audit-7', AT, AT)])).some((l) => l.startsWith('Made private partway')));
});

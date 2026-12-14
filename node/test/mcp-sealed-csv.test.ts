import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../src/mcp.ts';

const CSV = 'at_utc,task,model,node,enclave,image,verdict\n2026-12-14T23:20:00.000Z,docs-note,gpt-oss-120b,Vault Nine,Intel TDX + NVIDIA CC,32634f5dadd915411ed3c3fd2977fb34,TDX quote checked against Intel roots\n';
type Out = { result?: { content?: { text?: string }[]; isError?: boolean; tools?: { name: string; inputSchema: { properties: Record<string, { type: string }> } }[] } };
const call = async (args: Record<string, unknown>, reply: () => Response) => {
  const asked: string[] = [];
  const fetchFn = async (url: string) => { asked.push(url); return reply(); };
  const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sealed', arguments: args } }, 'http://127.0.0.1:7171', fetchFn as never, '0', null)) as Out;
  return { asked, out: out.result };
};

test('with csv: true the sealed tool asks the router for the file and hands it over as it came', async () => {
  const { asked, out } = await call({ task: 'docs-note', csv: true }, () => new Response(CSV, { headers: { 'content-type': 'text/csv; charset=utf-8' } }));
  assert.equal(asked[0], 'http://127.0.0.1:7171/orrery/sealed?since=30d&task=docs-note&format=csv');
  assert.equal(out?.isError, undefined);
  assert.equal(out?.content?.[0]?.text, CSV.trimEnd());
});

test('a router older than the CSV answers with its list: the tool says to restart it, and without csv nothing changes', async () => {
  const { out } = await call({ csv: true }, () => new Response(JSON.stringify({ since: '30d', answers: 0, rows: [] }), { headers: { 'content-type': 'application/json' } }));
  assert.equal(out?.isError, true);
  assert.equal(out?.content?.[0]?.text, 'this router does not give its sealed answers as CSV yet: restart it on this orrery-node');
  const plain = await call({ task: 'docs-note' }, () => new Response(JSON.stringify({ since: '30d', task: 'docs-note', answers: 0, rows: [] }), { headers: { 'content-type': 'application/json' } }));
  assert.equal(plain.asked[0], 'http://127.0.0.1:7171/orrery/sealed?since=30d&task=docs-note');
  assert.ok(!(plain.out?.content?.[0]?.text ?? '').startsWith('at_utc'));
});

test('the tool lists csv among what it takes', async () => {
  const list = (await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, 'http://127.0.0.1:7171', (async () => new Response('{}')) as never, '0', null)) as Out;
  const sealed = list.result?.tools?.find((t) => t.name === 'sealed');
  assert.equal(sealed?.inputSchema.properties.csv?.type, 'boolean');
});

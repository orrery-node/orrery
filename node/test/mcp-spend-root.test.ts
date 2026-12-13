import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handle, rootSpendHint } from '../src/mcp.ts';

const rows = [
  { key: '(no files root stated)', answers: 43, inputTokens: 0, outputTokens: 0, cacheKept: 0, usd: '0.020314' },
  { key: 'llama-3.3-70b:root-e6c16381', answers: 19, inputTokens: 0, outputTokens: 0, cacheKept: 0, usd: '0.001912' },
  { key: 'gpt-oss-120b:root-1db62946', answers: 2, inputTokens: 0, outputTokens: 0, cacheKept: 0, usd: '0.000008' },
];
const total = { key: 'total', answers: 64, inputTokens: 0, outputTokens: 0, cacheKept: 0, usd: '0.022234' };

async function spend(by: string) {
  const f = (async (url: string) => {
    assert.ok(String(url).includes(`by=${by}`));
    return new Response(JSON.stringify({ since: '7d', by, rows: by === 'root' ? rows : [{ ...rows[0], key: 'llama-3.3-70b' }], total }), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { since: '7d', by } } }, 'http://127.0.0.1:1', f, '0.0.0');
  return ((r as { result?: { content?: { text?: string }[] } } | null)?.result?.content?.[0]?.text ?? '');
}

describe('the spend tool of orrery mcp, by files root', () => {
  it('says each :root- row is a name to ask with, for the same weight files', () => {
    assert.equal(rootSpendHint(rows), 'ask with a row\u2019s name to send to the same weight files again (llama-3.3-70b:root-e6c16381, gpt-oss-120b:root-1db62946): only nodes that state that files root answer');
    assert.equal(rootSpendHint([rows[2]]), 'ask with a row\u2019s name to send to the same weight files again (gpt-oss-120b:root-1db62946): only nodes that state that files root answer');
  });

  it('says nothing where no row names a files root', () => {
    assert.equal(rootSpendHint([rows[0]]), '');
    assert.equal(rootSpendHint(undefined), '');
  });

  it('ends the rows by root with it, and adds nothing by any other grouping', async () => {
    const byRoot = (await spend('root')).split('\n');
    assert.equal(byRoot[0], 'last 7d, by root');
    assert.ok(byRoot.includes('gpt-oss-120b:root-1db62946  \u00b7  2 answers  \u00b7  $0.000008'));
    assert.equal(byRoot[byRoot.length - 1], rootSpendHint(rows));
    const byModel = await spend('model');
    assert.ok(!byModel.includes('ask with a row'));
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/mcp.ts';

const reply = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });

async function statusText(status: unknown): Promise<string> {
  const fetchFn = async (url: string) => (url.endsWith('/orrery/status') ? reply(status) : reply({}));
  const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://r', fetchFn, '0')) as { result: { content: { text: string }[] } };
  return out.result.content[0].text;
}

describe('orrery mcp status on a router that keeps its place', () => {
  it('says so, naming the models the wallet gets a $OREY holder price on', async () => {
    const t = await statusText({ spentToday: '0', channels: [], providers: [], keepPlace: true, holderPriceModels: ['gemma-3-27b', 'qwen3-coder'] });
    assert.match(t, /\nkeep your place: every request asks a busy node to hold this wallet's slot for its next step; nodes keep places for wallets at their \$OREY holder price, which this wallet gets on gemma-3-27b and qwen3-coder\n/);
  });

  it('says the wallet gets no holder price anywhere yet, so no node keeps its place', async () => {
    const t = await statusText({ spentToday: '0', channels: [], providers: [], keepPlace: true, holderPriceModels: [] });
    assert.match(t, /\nkeep your place: every request asks for its place, but nodes keep places for wallets at their \$OREY holder price and no node gives this wallet one yet\n/);
  });

  it('says nothing when the router does not ask for its place', async () => {
    assert.doesNotMatch(await statusText({ spentToday: '0', channels: [], providers: [], keepPlace: false, holderPriceModels: ['a'] }), /keep your place/);
    assert.doesNotMatch(await statusText({ spentToday: '0', channels: [], providers: [] }), /keep your place/);
  });
});

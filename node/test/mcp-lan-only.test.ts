import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/mcp.ts';
import { LAN_ONLY_NOT_LISTENING } from '../src/router/policy.ts';

type Reply = { ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> };
const reply = (body: unknown, status = 200): Reply => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });
const ask = async (args: Record<string, unknown>) => {
  const sent: Record<string, string>[] = [];
  const fetchFn = async (_url: string, init?: { headers?: Record<string, string> }) => {
    sent.push(init?.headers ?? {});
    return reply({ choices: [{ message: { content: 'Hello.' } }] });
  };
  await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: args } }, 'http://r', fetchFn as never, '0');
  return sent.at(-1) ?? {};
};

describe('one request kept on this network, through orrery mcp', () => {
  it('lan_only on the ask tool sends x-orrery-lan-only, and nothing when it is not set', async () => {
    assert.equal((await ask({ model: 'm', prompt: 'hi', lan_only: true }))['x-orrery-lan-only'], '1');
    assert.equal((await ask({ model: 'm', prompt: 'hi' }))['x-orrery-lan-only'], undefined);
    assert.equal((await ask({ model: 'm', prompt: 'hi', lan_only: 'yes' }))['x-orrery-lan-only'], undefined);
  });

  it('the ask tool offers lan_only and says what it does', async () => {
    const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'http://r', (async () => reply({})) as never, '0')) as { result: { tools: { name: string; inputSchema: { properties: Record<string, { type: string; description: string }> } }[] } };
    const lan = r.result.tools.find((t) => t.name === 'ask')?.inputSchema.properties.lan_only;
    assert.equal(lan?.type, 'boolean');
    assert.match(lan?.description ?? '', /keep this one request on the router's own network/);
  });

  it('a router that does not listen on its network says why the request went nowhere', () => {
    assert.match(LAN_ONLY_NOT_LISTENING, /does not listen on it \(start it with --lan-listen\)/);
  });
});

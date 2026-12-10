import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { orreryPlugin, type Zod } from '../src/agent-kit.ts';

type Leaf = { t: string; d?: string; describe(d: string): Leaf; optional(): Leaf; int(): Leaf; positive(): Leaf };
const leaf = (t: string): Leaf => ({ t, describe(d) { return { ...leaf(t), d }; }, optional: () => leaf(`${t}?`), int: () => leaf(t), positive: () => leaf(t) });
const z = { object: (shape: Record<string, unknown>) => ({ t: 'object', shape }), string: () => leaf('string'), number: () => leaf('number'), boolean: () => leaf('boolean') } as unknown as Zod;

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (n: string) => headers[n] ?? null }, json: async () => body });

describe('Orrery for Solana Agent Kit', () => {
  it('is a plugin with ORRERY_ASK and ORRERY_MODELS whose schemas are built with the zod it is given', () => {
    const p = orreryPlugin({ z });
    assert.equal(p.name, 'orrery');
    assert.deepEqual(p.actions.map((a) => a.name), ['ORRERY_ASK', 'ORRERY_MODELS']);
    const shape = (p.actions[0].schema as { shape: Record<string, Leaf> }).shape;
    assert.deepEqual(Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, v.t])), { model: 'string', prompt: 'string', system: 'string?', maxTokens: 'number?', holderOnly: 'boolean?' });
    assert.deepEqual(Object.keys(p.methods), ['orreryAsk', 'orreryModels']);
  });

  it('asks the router beside it and says what the node answered, what it was paid and what $OREY took off', async () => {
    const sent: { url: string; init?: { headers?: Record<string, string>; body?: string } }[] = [];
    const p = orreryPlugin({ z, router: 'http://127.0.0.1:9999/', fetch: async (url, init) => {
      sent.push({ url, init });
      return reply(200, { model: 'phi-4', choices: [{ message: { content: 'hi' }, finish_reason: 'stop' }] }, { 'x-orrery-provider': 'Gx1abc', 'x-orrery-provider-name': encodeURIComponent('Hour Glass'), 'x-orrery-cost': '0.000003', 'x-orrery-holder-off': '3500', 'x-orrery-holder-saved': '0.000002' });
    } });
    const out = await p.actions[0].handler(null, { model: 'phi-4', prompt: 'Say hi.', system: 'Be brief.', maxTokens: 16, holderOnly: true });
    assert.equal(sent[0].url, 'http://127.0.0.1:9999/v1/chat/completions');
    assert.equal(sent[0].init?.headers?.['x-orrery-agent'], 'solana-agent-kit');
    assert.equal(sent[0].init?.headers?.['x-orrery-holder-only'], '1');
    assert.deepEqual(JSON.parse(sent[0].init?.body ?? '{}'), { model: 'phi-4', messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Say hi.' }], max_tokens: 16 });
    assert.deepEqual(out, { status: 'success', answer: 'hi', model: 'phi-4', node: 'Hour Glass', paidUsd: '0.000003', holderOffPercent: 35, holder: 'at your $OREY holder price (−35%, $0.000002 off)' });
  });

  it('passes on why the router could not answer, and says how to start one when none is running', async () => {
    const refused = orreryPlugin({ z, fetch: async () => reply(403, { error: { code: 'holders_only', message: 'phi-4 is open to $OREY holders only' } }) });
    assert.deepEqual(await refused.actions[0].handler(null, { model: 'phi-4', prompt: 'hi' }), { status: 'error', message: 'phi-4 is open to $OREY holders only', code: 'holders_only' });
    const none = orreryPlugin({ z, fetch: async () => { throw new Error('connect ECONNREFUSED'); } });
    const out = await none.actions[0].handler(null, { model: 'phi-4', prompt: 'hi' });
    assert.equal(out.status, 'error');
    assert.match(String(out.message), /^no Orrery router at http:\/\/127\.0\.0\.1:8787: start one with `orrery router`/);
    assert.deepEqual(await none.actions[0].handler(null, { prompt: 'hi' }), { status: 'error', message: 'ORRERY_ASK needs a model and a prompt' });
  });

  it('lists the models the router reaches, with how many nodes serve each', async () => {
    const p = orreryPlugin({ z, fetch: async () => reply(200, { data: [{ id: 'llama-3.3-70b', providers: 2 }, { id: 'phi-4-glass', providers: 1, holders_only: { nodes: 1 } }] }) });
    assert.deepEqual(await p.actions[1].handler(null, {}), { status: 'success', models: [{ id: 'llama-3.3-70b', nodes: 2 }, { id: 'phi-4-glass', nodes: 1, holdersOnly: true }] });
  });
});

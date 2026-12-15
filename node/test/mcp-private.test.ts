import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handle, mcpPrivate, PRIVATE_TOOL_LINE, privateAsk, privateRouteRefusal, toolsFor } from '../src/mcp.ts';
import { instructions, MCP_PRIVATE_LINE, routerNote } from '../src/connect.ts';

type Reply = { ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> };
const reply = (body: unknown, status = 200): Reply => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });
type Result = { result: { content: { text: string }[]; isError?: boolean } };

const call = async (name: string, args: Record<string, unknown>, opts: { private?: boolean } = { private: true }) => {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  const fetchFn = async (url: string, init?: { body?: string }) => {
    sent.push({ url, body: init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {} });
    if (url.endsWith('/v1/models')) return reply({ data: [{ id: 'gpt-oss-120b', providers: 2, pricing: { prompt_per_million: 0.04, completion_per_million: 0.15 }, context_length: 131072 }] });
    if (url.endsWith('/v1/embeddings')) return reply({ data: [{ embedding: [0.1, 0.2] }], usage: { prompt_tokens: 2 } });
    if (url.endsWith('/v1/rerank')) return reply({ results: [{ index: 0, relevance_score: 0.9 }], usage: { total_tokens: 3 } });
    return reply({ choices: [{ message: { content: 'Hello.' } }] });
  };
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, 'http://r', fetchFn as never, '0', null, opts)) as Result;
  return { sent, text: r.result.content[0]?.text ?? '', isError: !!r.result.isError };
};

describe('orrery mcp --private', () => {
  it('is turned on by --private or by ORRERY_PRIVATE=1', () => {
    assert.equal(mcpPrivate(['node', 'cli.ts', 'mcp', '--private'], {}), true);
    assert.equal(mcpPrivate(['node', 'cli.ts', 'mcp'], { ORRERY_PRIVATE: '1' }), true);
    assert.equal(mcpPrivate(['node', 'cli.ts', 'mcp'], { ORRERY_PRIVATE: '0' }), false);
    assert.equal(mcpPrivate(['node', 'cli.ts', 'mcp', '--near'], {}), false);
  });

  it('sends every model with :private last, and turns down one that names another route', () => {
    assert.equal(privateAsk('qwen3-32b'), 'qwen3-32b:private');
    assert.equal(privateAsk('qwen3-32b:private'), 'qwen3-32b:private');
    assert.equal(privateAsk('qwen3-32b:privacy'), 'qwen3-32b:privacy');
    assert.equal(privateAsk('llama-3.3-70b:lan'), 'llama-3.3-70b:lan:private');
    assert.equal(privateAsk('gemma-3-27b:holder'), 'gemma-3-27b:holder:private');
    for (const m of ['qwen3-32b:cheap', 'qwen3-32b:fast', 'qwen3-32b:trusted', 'qwen3-32b:near', 'qwen3-32b:floor', 'qwen3-32b:burn']) assert.equal(privateAsk(m), null, m);
  });

  it('asks the router for the :private name on ask, embed and rerank', async () => {
    const asked = await call('ask', { model: 'qwen3-32b', prompt: 'hi' });
    assert.equal(asked.isError, false);
    assert.equal(asked.sent.at(-1)?.url, 'http://r/v1/chat/completions');
    assert.equal(asked.sent.at(-1)?.body.model, 'qwen3-32b:private');
    assert.equal((await call('embed', { model: 'bge-m3', input: 'a document' })).sent.at(-1)?.body.model, 'bge-m3:private');
    assert.equal((await call('rerank', { model: 'bge-reranker-v2-m3', query: 'q', documents: ['a'] })).sent.at(-1)?.body.model, 'bge-reranker-v2-m3:private');
  });

  it('sends nothing for a model that names another route, and says why', async () => {
    const cheap = await call('ask', { model: 'qwen3-32b:cheap', prompt: 'hi' });
    assert.equal(cheap.isError, true);
    assert.equal(cheap.sent.length, 0);
    assert.equal(cheap.text, privateRouteRefusal('qwen3-32b:cheap'));
    assert.match(cheap.text, /^this MCP server runs with --private: every call goes sealed to an enclave your router verified, or is refused\. qwen3-32b:cheap names another route, so nothing was sent/);
    const fastEmbed = await call('embed', { model: 'bge-m3:fast', input: 'x' });
    assert.equal(fastEmbed.isError, true);
    assert.equal(fastEmbed.sent.length, 0);
  });

  it('leaves the model as asked without --private', async () => {
    assert.equal((await call('ask', { model: 'qwen3-32b:cheap', prompt: 'hi' }, {})).sent.at(-1)?.body.model, 'qwen3-32b:cheap');
    assert.equal((await call('ask', { model: 'qwen3-32b', prompt: 'hi' }, {})).sent.at(-1)?.body.model, 'qwen3-32b');
  });

  it('runs every agent job as private: true', async () => {
    const job = await call('agent', { job: 'Summarize the memo.' });
    assert.equal(job.isError, true);
    assert.equal(job.text, 'no chat model on this router has a private node yet; the models tool says how many nodes in an enclave this router verified serve each');
    assert.ok(job.sent.every((s) => s.url.endsWith('/v1/models')));
  });

  it('says so in the description of each tool that asks the network, and only with --private', () => {
    const on = toolsFor({ private: true }), off = toolsFor({});
    for (const name of ['ask', 'agent', 'embed', 'rerank', 'image']) {
      assert.ok(on.find((t) => t.name === name)?.description.endsWith(PRIVATE_TOOL_LINE), name);
      assert.ok(!off.find((t) => t.name === name)?.description.includes('--private'), name);
    }
    for (const name of ['models', 'status', 'spend', 'sealed', 'quote']) assert.equal(on.find((t) => t.name === name)?.description, off.find((t) => t.name === name)?.description, name);
  });

  it('orrery connect mcp --private prints the command with --private and what it does', () => {
    const said = instructions('mcp', 'http://127.0.0.1:7171', 'gpt-oss-120b:private', '');
    assert.ok(said.startsWith('Command for an MCP client: npx -y orrery-node mcp --router http://127.0.0.1:7171 --private\nClaude Code: claude mcp add orrery -- npx -y orrery-node mcp --router http://127.0.0.1:7171 --private\n'));
    assert.ok(said.endsWith(`\n${MCP_PRIVATE_LINE}`));
    assert.ok(!instructions('mcp', 'http://127.0.0.1:7171', 'gpt-oss-120b', '').includes('--private'));
    const base = { client: 'mcp' as const, router: 'http://127.0.0.1:7171', asked: false, hasWallet: true, model: 'gpt-oss-120b:private' };
    assert.equal(routerNote({ ...base, models: [{ id: 'gpt-oss-120b', private_providers: 1 }] }), null);
    assert.equal(routerNote({ ...base, models: [{ id: 'gpt-oss-120b' }] }), 'note: no node on your router runs in an enclave it verified yet, so every call this MCP server makes would be refused and nothing sent');
    assert.equal(routerNote({ ...base, model: 'gpt-oss-120b', models: [{ id: 'gpt-oss-120b' }] }), null);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { noToolsSentence } from '../src/provider/tools.ts';
import { droppedNote, numCtx, offGpuNote, offGpuShare, roomToListNote, servedByServer, servedInitNote, type ServedFetch } from '../src/provider/served.ts';
import { draftConfig } from '../src/provider/init.ts';

/** A model server that answers the given paths (method + path) with JSON, and remembers what it was asked. */
const server = (routes: Record<string, (body: unknown) => unknown>) => {
  const asked: string[] = [];
  const fetchFn: ServedFetch = async (url, init) => {
    const path = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    asked.push(path);
    const route = routes[path];
    if (!route) return { ok: false, json: async () => ({}) };
    const out = route(init?.body ? JSON.parse(init.body) : undefined);
    return { ok: true, json: async () => out };
  };
  return { fetchFn, asked };
};

const ollama = server({
  'GET /api/ps': () => ({ models: [
    { name: 'llama3.1:8b', model: 'llama3.1:8b', size: 6_000_000_000, size_vram: 6_000_000_000, context_length: 32_768 },
    { name: 'qwen3:32b', model: 'qwen3:32b', size: 25_000_000_000, size_vram: 15_000_000_000, context_length: 16_384 },
    { name: 'not-listed:1b', model: 'not-listed:1b', size: 1, size_vram: 0, context_length: 2_048 },
  ] }),
  'POST /api/show': (b) => ((b as { model: string }).model === 'gemma3:12b' ? { capabilities: ['completion', 'vision'], parameters: 'temperature                    1\nnum_ctx                        8192\nstop                           "<end_of_turn>"' } : { capabilities: (b as { model: string }).model === 'nomic:1b' ? ['embedding'] : ['completion', 'tools'], parameters: 'temperature 0.7\nnum_ctx 512'.slice(0, (b as { model: string }).model === 'llama3.1:8b' ? 99 : 15) }),
});

describe('what the model server says it serves, beyond /models', () => {
  it('reads num_ctx out of an Ollama Modelfile, and nothing out of parameters without it', () => {
    assert.equal(numCtx('temperature 1\nnum_ctx                        8192\n'), 8192);
    assert.equal(numCtx('num_ctx 0'), null);
    assert.equal(numCtx('temperature 0.7'), null);
    assert.equal(numCtx(undefined), null);
  });

  it('works out the share of a loaded model kept outside GPU memory, and none when it all fits', () => {
    assert.equal(offGpuShare(25_000_000_000, 15_000_000_000), 40);
    assert.equal(offGpuShare(6_000_000_000, 6_000_000_000), null);
    assert.equal(offGpuShare(1_000, 999), 1);
    assert.equal(offGpuShare(undefined, 0), null);
  });

  it('asks Ollama what each loaded model reads, and the Modelfile of the rest, at the address without /v1', async () => {
    const s = await servedByServer('Ollama', 'http://127.0.0.1:11434/v1', ['llama3.1:8b', 'qwen3:32b', 'gemma3:12b', 'mistral:7b'], ollama.fetchFn);
    assert.deepEqual(s.contexts, { 'llama3.1:8b': 32_768, 'qwen3:32b': 16_384, 'gemma3:12b': 8_192 });
    assert.deepEqual(s.from, { 'llama3.1:8b': 'loaded', 'qwen3:32b': 'loaded', 'gemma3:12b': 'modelfile' });
    assert.deepEqual(s.offGpu, { 'qwen3:32b': 40 });
    assert.deepEqual(ollama.asked, ['GET /api/ps', ...Array(4).fill('POST /api/show')]);
  });

  it('hears from Ollama which chat models cannot use tools, loaded or not, and says what helps', async () => {
    const s = await servedByServer('any', 'http://127.0.0.1:11434/v1', ['llama3.1:8b', 'gemma3:12b', 'nomic:1b'], ollama.fetchFn);
    assert.deepEqual(s.noTools, ['gemma3:12b']);
    assert.match(noToolsSentence(s.noTools)!, /^gemma3:12b cannot use tools in your model server, so requests that bring some, as every step of an agent does, go to other nodes\. In Ollama it takes a model with the "tools" tag/);
    assert.equal((await servedByServer('Ollama', 'http://127.0.0.1:11434/v1', ['llama3.1:8b'], ollama.fetchFn)).noTools, undefined);
  });

  it('asks llama.cpp for n_ctx in /props, for the one model it serves', async () => {
    const one = server({ 'GET /props': () => ({ default_generation_settings: { n_ctx: 16_384 } }) });
    assert.deepEqual((await servedByServer('llama.cpp', 'http://127.0.0.1:8080/v1', ['gpt-oss-20b'], one.fetchFn)).contexts, { 'gpt-oss-20b': 16_384 });
    assert.deepEqual(one.asked, ['GET /props']);
  });

  it('asks a server it does not know both ways, and asks vLLM nothing (it says max_model_len in /models)', async () => {
    const cpp = server({ 'GET /props': () => ({ default_generation_settings: { n_ctx: 4_096 } }) });
    const s = await servedByServer('your server', 'http://10.0.0.5:9000/v1', ['m1'], cpp.fetchFn);
    assert.deepEqual(s.contexts, { m1: 4_096 });
    assert.deepEqual(cpp.asked, ['GET /api/ps', 'GET /props']);
    const vllm = server({});
    assert.deepEqual(await servedByServer('vLLM', 'http://127.0.0.1:8000/v1', ['Qwen/Qwen3-32B'], vllm.fetchFn), { contexts: {}, offGpu: {}, from: {} });
    assert.deepEqual(vllm.asked, []);
  });

  it('a server that does not answer is simply not read from', async () => {
    const down: ServedFetch = async () => { throw new Error('ECONNREFUSED'); };
    assert.deepEqual(await servedByServer('Ollama', 'http://127.0.0.1:11434/v1', ['llama3.1:8b'], down), { contexts: {}, offGpu: {}, from: {} });
  });

  it('init lists the context the server reads, with a quarter of it for the answer, and says where each number came from', async () => {
    const s = await servedByServer('Ollama', 'http://127.0.0.1:11434/v1', ['llama3.1:8b', 'gemma3:12b', 'mistral:7b'], server({
      'GET /api/ps': () => ({ models: [{ name: 'llama3.1:8b', size: 1, size_vram: 1, context_length: 32_768 }] }),
      'POST /api/show': (b) => ((b as { model: string }).model === 'gemma3:12b' ? { parameters: 'num_ctx 8192' } : {}),
    }).fetchFn);
    const c = draftConfig({ name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['llama3.1:8b', 'gemma3:12b', 'mistral:7b'], contexts: s.contexts });
    assert.deepEqual(c.models.map((m) => [m.id, m.context, m.maxOutput]), [['llama3.1-8b', 32_768, 4_096], ['gemma3-12b', 8_192, 2_048], ['mistral-7b', 4_096, 1_024]]);
    assert.equal(servedInitNote('Ollama', s), 'read from Ollama itself: llama3.1:8b is loaded with 32,768, gemma3:12b has in its Modelfile 8,192 tokens of context; provider.json lists those, with "maxOutput" at a quarter, up to 4,096');
    assert.equal(servedInitNote('vLLM', { contexts: {}, offGpu: {}, from: {} }), null);
  });

  it('names a model kept partly outside GPU memory, with the share', () => {
    assert.equal(offGpuNote({ contexts: {}, from: {}, offGpu: { 'qwen3:32b': 40 } }), 'the model server keeps 40% of qwen3:32b outside GPU memory, so it answers slower than a model that fits: a smaller quantization, or a shorter context, fits on the GPU');
    assert.equal(offGpuNote({ contexts: {}, from: {}, offGpu: { a: 10, b: 55 } }), 'the model server keeps part of b (55%), a (10%) outside GPU memory, so those answer slower than a model that fits: a smaller quantization, or a shorter context, fits on the GPU');
    assert.equal(offGpuNote({ contexts: {}, from: {}, offGpu: {} }), null);
  });

  it('says when provider.json lists less context than the server reads, and which number to set', () => {
    const served = { contexts: { 'llama3.1:8b': 32_768, 'gemma3:12b': 8_192 }, from: {}, offGpu: {} };
    assert.equal(roomToListNote([{ id: 'llama3.1-8b', upstreamModel: 'llama3.1:8b', context: 4_096 }, { id: 'gemma3-12b', upstreamModel: 'gemma3:12b', context: 8_192 }], served),
      'the model server reads 32,768 tokens of context for llama3.1-8b, and provider.json lists 4,096: set "context" to 32,768 to take longer prompts (and "maxOutput" up to a quarter of it), then provider register');
    assert.match(roomToListNote([{ id: 'a', upstreamModel: 'llama3.1:8b', context: 4_096 }, { id: 'b', upstreamModel: 'gemma3:12b', context: 2_048 }], served) ?? '', /^the model server reads more context than provider\.json lists for a \(32,768, listed 4,096\) and b \(8,192, listed 2,048\): raise each "context"/);
    assert.equal(roomToListNote([{ id: 'x', upstreamModel: 'llama3.1:8b', context: 32_768 }], served), null);
  });

  it('says when provider.json lists more than Ollama reads, which Ollama drops without an error, and leaves llama.cpp to the refusal check', () => {
    const served = { contexts: { 'gemma3:12b': 8_192, one: 4_096 }, from: { 'gemma3:12b': 'modelfile' as const, one: 'server' as const }, offGpu: {} };
    assert.equal(droppedNote([{ id: 'gemma3-12b', upstreamModel: 'gemma3:12b', context: 16_384 }], served),
      'provider.json lists 16,384 tokens of context for gemma3-12b, but Ollama reads 8,192 and drops the start of a longer prompt without an error, so the answer misses it: set "context" to 8,192 or less, or raise it in Ollama');
    assert.equal(droppedNote([{ id: 'one', context: 8_192 }], served), null);
    assert.equal(droppedNote([{ id: 'gemma3-12b', upstreamModel: 'gemma3:12b', context: 8_192 }], served), null);
  });
});

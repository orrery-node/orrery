import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findUpstream, firstModel, FIRST_MODELS, NoUpstream, type Found } from '../src/provider/init.ts';
import { modelAsk, modelServer } from '../src/provider/join.ts';

const GB = 2 ** 30;
const serves = (up: Record<string, string[]>) => (async (url: string) => {
  const models = up[url.replace(/\/models$/, '')];
  if (!models) throw new Error('refused');
  return { ok: true, json: async () => ({ data: models.map((id) => ({ id })) }) };
}) as unknown as Parameters<typeof findUpstream>[1];
const OLLAMA = 'http://127.0.0.1:11434/v1';

describe('orrery join on a computer that serves no model yet', () => {
  it('names a first model that leaves half of the memory free, and the smallest when none does', () => {
    assert.deepEqual([4, 8, 16, 24, 32, 64, 96, 128, 512].map((n) => firstModel(n * GB)[0]),
      ['llama3.2:3b', 'llama3.2:3b', 'llama3.1:8b', 'llama3.1:8b', 'gpt-oss:20b', 'gpt-oss:20b', 'gpt-oss:20b', 'gpt-oss:120b', 'gpt-oss:120b']);
    for (const n of [8, 16, 24, 32, 64, 96, 128]) assert.ok(firstModel(n * GB)[1] * 1e9 <= (n * GB) / 2, `${n} GB`);
    assert.deepEqual(FIRST_MODELS.map(([, gb]) => gb), FIRST_MODELS.map(([, gb]) => gb).toSorted((a, b) => b - a), 'the largest first');
  });

  it('tells no server from a server with no model in it', async () => {
    const kind = (up: Record<string, string[]>) => findUpstream(undefined, serves(up)).then(() => 'found', (e) => (e instanceof NoUpstream ? e.server : 'other'));
    assert.equal(await kind({}), null);
    assert.equal(await kind({ [OLLAMA]: [] }), 'Ollama');
    assert.equal(await kind({ 'http://127.0.0.1:1234/v1': [] }), 'LM Studio');
    assert.equal(await kind({ [OLLAMA]: ['m'] }), 'found');
  });

  it('says the steps for this computer, and the one step that is left when a server is up', () => {
    assert.match(modelAsk(null, { memoryBytes: 32 * GB }), /With its 32 GB of memory:\n\n {2}1\. install Ollama .*\n {2}2\. in another window: ollama pull gpt-oss:20b {5}about 14 GB\n\nLeave this open: it goes on by itself.*--upstream <url>/);
    assert.match(modelAsk('Ollama', { memoryBytes: 8 * GB }), /^\nOllama is running and has no model in it yet\. In another window:\n\n {2}ollama pull llama3\.2:3b {5}about 2 GB\n\nLeave this open/);
    assert.match(modelAsk('LM Studio', { memoryBytes: 8 * GB }), /^\nLM Studio is running and has no model in it yet\. Load one in it\.\n\nLeave this open/);
  });

  it('waits, says each thing once, and goes on by itself when the model is there', async () => {
    const up: Record<string, string[]> = {}, said: string[] = [];
    let asked = 0;
    const found = await modelServer(async () => {
      asked++;
      if (asked === 4) up[OLLAMA] = [];
      if (asked === 8) up[OLLAMA] = ['gpt-oss:20b'];
      return findUpstream(undefined, serves(up));
    }, { memoryBytes: 32 * GB, say: (l) => said.push(l), everyMs: 1 });
    assert.equal(found.baseUrl, OLLAMA);
    assert.equal(asked, 8);
    assert.deepEqual(said, [modelAsk(null, { memoryBytes: 32 * GB }), modelAsk('Ollama', { memoryBytes: 32 * GB }), 'Ollama serves gpt-oss:20b now. Going on']);
  });

  it('says nothing when a model is served already, and does not wait out another fault', async () => {
    const said: string[] = [], o = { memoryBytes: 8 * GB, say: (l: string) => void said.push(l), everyMs: 1 };
    await modelServer(async () => ({ name: 'Ollama', baseUrl: OLLAMA, models: ['m'] }) satisfies Found, o);
    await assert.rejects(modelServer(async () => { throw new Error('something else'); }, o), /something else/);
    assert.deepEqual(said, []);
  });
});

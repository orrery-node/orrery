import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LOCAL_RECEIPT, LocalServer, localBase, localSize, localUpToFrom, type LocalFetch } from '../src/router/local.ts';
import { parseReceipt, receiptHeader, receiptSentence } from '../src/privacy.ts';
import { handle } from '../src/mcp.ts';

/** A model server that answers /models with these ids (or fails), and remembers what it was asked. */
const server = (ids: string[] | 'down' | 'not-a-list') => {
  const asked: { url: string; method: string; body?: string }[] = [];
  const fetchFn: LocalFetch = async (url, init) => {
    asked.push({ url, method: init?.method ?? 'GET', ...(typeof init?.body === 'string' ? { body: init.body } : {}) });
    if (ids === 'down') throw new Error('connect ECONNREFUSED 127.0.0.1:11434');
    if (url.endsWith('/models')) return new Response(JSON.stringify(ids === 'not-a-list' ? { error: 'nope' } : { object: 'list', data: ids.map((id) => ({ id, object: 'model' })) }), { status: ids === 'not-a-list' ? 404 : 200 });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'From here.' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetchFn, asked };
};

describe('the model server on this computer (orrery router --local)', () => {
  it('takes the address as given, adding /v1 when it has no path, and refuses one that is not http', () => {
    assert.equal(localBase('http://127.0.0.1:11434'), 'http://127.0.0.1:11434/v1');
    assert.equal(localBase('http://127.0.0.1:11434/'), 'http://127.0.0.1:11434/v1');
    assert.equal(localBase('http://127.0.0.1:11434/v1/'), 'http://127.0.0.1:11434/v1');
    assert.equal(localBase('http://localhost:1234/api/v1'), 'http://localhost:1234/api/v1');
    assert.throws(() => localBase('ftp://127.0.0.1:11434'), /an http or https address/);
    assert.throws(() => localBase('11434'), /the address of the model server on this computer/);
  });

  it('reads the models the server lists, and keeps them when a later read gets no answer', async () => {
    const up = server(['llama3.1:8b', 'qwen3:32b']);
    const local = new LocalServer('http://127.0.0.1:11434', up.fetchFn);
    await local.refresh();
    assert.deepEqual(local.models, ['llama3.1:8b', 'qwen3:32b']);
    assert.equal(local.answering, true);
    assert.equal(local.has('llama3.1:8b'), true);
    assert.equal(local.has('llama3.1:8b:private'), false);
    assert.deepEqual(up.asked, [{ url: 'http://127.0.0.1:11434/v1/models', method: 'GET' }]);
    (local as unknown as { fetchFn: LocalFetch }).fetchFn = server('down').fetchFn;
    await local.refresh();
    assert.equal(local.answering, false);
    assert.deepEqual(local.models, ['llama3.1:8b', 'qwen3:32b']);
    const odd = new LocalServer('http://127.0.0.1:11434/v1', server('not-a-list').fetchFn);
    await odd.refresh();
    assert.equal(odd.answering, false);
    assert.deepEqual(odd.models, []);
  });

  it('sends a request to the server as it came', async () => {
    const up = server(['m']);
    const r = await new LocalServer('http://127.0.0.1:11434/v1', up.fetchFn).ask('chat/completions', { model: 'm', messages: [{ role: 'user', content: 'hi' }], user: 'me' });
    assert.equal(r.status, 200);
    assert.deepEqual(up.asked, [{ url: 'http://127.0.0.1:11434/v1/chat/completions', method: 'POST', body: '{"model":"m","messages":[{"role":"user","content":"hi"}],"user":"me"}' }]);
  });

  it('says at start which models it answers, and what happens when the server does not answer', async () => {
    const local = new LocalServer('http://127.0.0.1:11434', server(['llama3.1:8b', 'qwen3:32b', 'gemma3:12b', 'mistral:7b', 'phi4:14b']).fetchFn);
    await local.refresh();
    assert.equal(local.startLine(), 'local: llama3.1:8b, qwen3:32b, gemma3:12b, mistral:7b and 1 more are answered by the model server on this computer (http://127.0.0.1:11434/v1), with no channel, payment or seal, since nothing leaves it; every other model goes to the network');
    const down = new LocalServer('http://127.0.0.1:11434', server('down').fetchFn);
    await down.refresh();
    assert.equal(down.startLine(), 'local: the model server at http://127.0.0.1:11434/v1 did not answer /models; it is asked again on every refresh, and until it answers every request goes to the network');
  });

  it('--local-up-to: a request past that many tokens, prompt and max_tokens together, does not fit, and the start line says where it goes', async () => {
    assert.equal(localUpToFrom(undefined), undefined);
    assert.equal(localUpToFrom(''), undefined);
    assert.equal(localUpToFrom('4096'), 4096);
    assert.equal(localUpToFrom(2048), 2048);
    assert.throws(() => localUpToFrom('0'), /^Error: --local-up-to is a number of tokens above 0, like 4096: a request past it goes to the network \(got 0\)$/);
    assert.throws(() => localUpToFrom('lots'), /\(got lots\)$/);
    assert.throws(() => localUpToFrom('1.5'), /\(got 1\.5\)$/);
    assert.throws(() => new LocalServer('http://127.0.0.1:11434', server(['qwen3:32b']).fetchFn, '-3'), /--local-up-to is a number of tokens above 0/);
    const small = { model: 'qwen3:32b', messages: [{ role: 'user', content: 'Hi there.' }] };
    const long = { model: 'qwen3:32b', messages: [{ role: 'user', content: 'x'.repeat(4_000) }] };
    assert.ok(localSize(small) < 50, String(localSize(small)));
    assert.ok(localSize(long) > 1_000, String(localSize(long)));
    assert.equal(localSize({ ...small, max_tokens: 900 }), localSize(small) + 900);
    assert.equal(localSize({ ...small, max_completion_tokens: 700, max_tokens: 900 }), localSize(small) + 700);
    assert.equal(localSize({ ...small, max_tokens: 'many' }), localSize(small));
    const local = new LocalServer('http://127.0.0.1:11434', server(['qwen3:32b']).fetchFn, 1_000);
    assert.equal(local.upTo, 1_000);
    assert.equal(local.fits(small), true);
    assert.equal(local.fits(long), false);
    assert.equal(local.fits({ ...small, max_tokens: 2_000 }), false);
    const unlimited = new LocalServer('http://127.0.0.1:11434', server(['qwen3:32b']).fetchFn);
    assert.equal(unlimited.upTo, undefined);
    assert.equal(unlimited.fits(long), true);
    await local.refresh();
    assert.equal(local.startLine(), 'local: qwen3:32b is answered by the model server on this computer (http://127.0.0.1:11434/v1), with no channel, payment or seal, since nothing leaves it; every other model goes to the network, and so does a request past 1,000 tokens (prompt and max_tokens) when a node serves its model');
    await unlimited.refresh();
    assert.ok(unlimited.startLine().endsWith('every other model goes to the network'));
  });

  it('a local answer has a receipt of its own: nothing sealed, sent or paid, and it reads that way', () => {
    assert.equal(receiptHeader(LOCAL_RECEIPT), 'seal=none; payment=none; sent=0; withheld=none; path=local; paced=0');
    assert.deepEqual(parseReceipt(receiptHeader(LOCAL_RECEIPT)), LOCAL_RECEIPT);
    for (const h of ['seal=wire; payment=inside; sent=1024; withheld=none; path=local; paced=0', 'seal=none; payment=none; sent=1024; withheld=none; path=local; paced=0', 'seal=none; payment=none; sent=0; withheld=none; path=direct; paced=0']) assert.equal(parseReceipt(h), null, h);
    assert.equal(receiptSentence(LOCAL_RECEIPT), 'nowhere: the model server on this computer answered it, so no node, relay or proxy saw the prompt, and no channel paid for it');
  });

  it('the ask tool of orrery mcp says a local answer came from this computer, traveled nowhere and cost nothing', async () => {
    const headers: Record<string, string> = { 'x-orrery-local': '1', 'x-orrery-privacy': receiptHeader(LOCAL_RECEIPT), 'x-orrery-cost': '0', 'x-orrery-route': 'local', 'x-orrery-ttft-ms': '42' };
    const fetchFn = async () => ({ ok: true, status: 200, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, json: async () => ({ choices: [{ message: { content: 'From here.' } }] }) });
    const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'llama3.1:8b', prompt: 'hi' } } }, 'http://r', fetchFn as never, '0')) as { result: { content: { text: string }[] } };
    const said = r.result.content[0].text;
    assert.match(said, /^From here\.\n\n— answered by the model server on this computer in 42 ms, nothing paid\n— traveled nowhere: the model server on this computer answered it, so no node, relay or proxy saw the prompt, and no channel paid for it/);
    assert.doesNotMatch(said, /via route|paid \$/);
  });
});

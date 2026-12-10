import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/mcp.ts';
import { bookedBackLine, bookedLine, bookNoHolderNode, bookNoneTook, bookText } from '../src/router/book.ts';

type Reply = { ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> };
const reply = (body: unknown, status = 200): Reply => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });

describe('booking a GPU before a job, from the router', () => {
  it('says what it booked, where the next request goes, and why nothing was booked', () => {
    assert.equal(bookedLine('mistral-small-steps', 'Long Haul', 10, 3500, 'OREY'), 'mistral-small-steps: booked a slot on Long Haul ahead of a job, held 10 s (−35% for holding $OREY)');
    assert.equal(bookedBackLine('mistral-small-steps', 'Long Haul', 9_412), 'mistral-small-steps: to Long Haul, where this wallet booked a slot ahead of its job, 9.4 s left');
    assert.equal(bookNoHolderNode('gpt-oss-120b', 'OREY'), 'booking a GPU ahead of a job is for $OREY holders; no node serving gpt-oss-120b gives this wallet its holder price');
    assert.equal(bookNoneTook('m', [{ name: 'Kestrel', said: 'this node does not book slots ahead of a job' }, { name: 'Long Haul', said: 'every slot is answering' }]),
      "no node serving m at this wallet's holder price could book a slot now (Kestrel: this node does not book slots ahead of a job; Long Haul: every slot is answering); send the request when the job starts");
    assert.equal(bookNoneTook('m', []), "no node serving m at this wallet's holder price could book a slot now; send the request when the job starts");
  });

  it('orrery mcp books through the router and says how long the slot is held, or why it was not booked', async () => {
    const asked: { url: string; body: string }[] = [];
    const fetchFn = async (url: string, init?: { body?: string }) => {
      asked.push({ url, body: String(init?.body ?? '') });
      return reply({ booked: true, model: 'mistral-small-steps', node: 'Long Haul', holdSecs: 10, off: 3500 });
    };
    const out = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'book', arguments: { model: 'mistral-small-steps' } } }, 'http://r', fetchFn as never, '0')) as { result: { content: { text: string }[]; isError?: boolean } };
    assert.equal(asked[0].url, 'http://r/orrery/book');
    assert.deepEqual(JSON.parse(asked[0].body), { model: 'mistral-small-steps' });
    assert.equal(out.result.isError, undefined);
    assert.equal(out.result.content[0].text, "booked: Long Haul holds a slot for your next mistral-small-steps request for 10 s (−35% for holding $OREY). Send the job's first request through this router within that time and it goes straight in, ahead of anyone waiting. Nothing is paid for a booking.");

    const refused = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'book', arguments: { model: 'gpt-oss-120b' } } }, 'http://r', (async () => reply({ error: { code: 'holders_only', message: bookNoHolderNode('gpt-oss-120b', 'OREY') } }, 403)) as never, '0')) as { result: { content: { text: string }[]; isError?: boolean } };
    assert.equal(refused.result.isError, true);
    assert.equal(refused.result.content[0].text, 'not booked: booking a GPU ahead of a job is for $OREY holders; no node serving gpt-oss-120b gives this wallet its holder price');

    const none = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'book', arguments: {} } }, 'http://r', (async () => reply({})) as never, '0')) as { result: { content: { text: string }[]; isError?: boolean } };
    assert.equal(none.result.isError, true);
    assert.equal(none.result.content[0].text, 'book needs a model');

    const listed = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'http://r', (async () => reply({})) as never, '0')) as { result: { tools: { name: string; inputSchema: { required?: string[] } }[] } };
    assert.deepEqual(listed.result.tools.find((t) => t.name === 'book')?.inputSchema.required, ['model']);
  });

  it('marks a booking it already held', () => {
    assert.match(bookText({ booked: true, model: 'm', node: 'N', holdSecs: 7, off: 1000, already: true }, 'OREY'), /^booked: N holds a slot for your next m request for 7 s \(−10% for holding \$OREY\), the booking it already held\./);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readBill, renderBill } from '../src/run.ts';

const line = 'One of these answers was paid in full at a node that charges $OREY holders up to 35% less: up to $0.000004 off at its holder price.';
const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

describe('the bill orrery run prints says what the $OREY holder price would have taken off', () => {
  it('reads it from the router when the router read this job alone', async () => {
    const fetchFn = (async (url: string) => (String(url).includes('/orrery/tasks')
      ? answer({ tasks: [{ name: 'notes', budget: '0', spent: '0.000012', answers: 1 }] })
      : answer({ task: 'notes', rows: [{ key: 'notes', answers: 1, inputTokens: 10, outputTokens: 16, usd: '0.000012' }], holderCould: { answers: 1, usd: '0.000004', off: 3500, line } }))) as unknown as typeof fetch;
    const b = await readBill('http://127.0.0.1:7171', 'notes', fetchFn as never);
    assert.equal(b?.could, line);
    const out = renderBill(b, 'notes').split('\n');
    assert.equal(out[2], `  ${line}`);
    assert.equal(out[3], '  each answer paid from your wallet to the node that served it');
  });

  it('leaves it out when the router read every job together, or there was none', async () => {
    const fetchFn = (async (url: string) => (String(url).includes('/orrery/tasks')
      ? answer({ tasks: [{ name: 'notes', budget: '0', spent: '0.000012', answers: 1 }] })
      : answer({ rows: [{ key: 'notes', answers: 1, inputTokens: 10, outputTokens: 16, usd: '0.000012' }], holderCould: { answers: 1, usd: '0.000004', off: 3500, line } }))) as unknown as typeof fetch;
    const b = await readBill('http://127.0.0.1:7171', 'notes', fetchFn as never);
    assert.equal(b?.could, undefined);
    assert.ok(!renderBill(b, 'notes').includes('paid in full'));
  });
});

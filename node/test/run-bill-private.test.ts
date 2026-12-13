import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readBill, renderBill } from '../src/run.ts';

const line = '4 of these 4 answers went to an enclave this router verified, $0.000033 of the total (orrery sealed lists them).';
const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
const router = (spend: unknown) => (async (url: string) => (String(url).includes('/orrery/tasks')
  ? answer({ tasks: [{ name: 'private-job', budget: '0.050000', spent: '0.000033', answers: 4 }] })
  : answer(spend))) as never;

describe('the bill orrery agent and orrery run print says how many of the job’s answers went to an enclave', () => {
  it('reads the line from the router when the router read this job alone, and prints it above the last line', async () => {
    const b = await readBill('http://127.0.0.1:7171', 'private-job', router({ task: 'private-job', rows: [{ key: 'private-job', answers: 4, inputTokens: 400, outputTokens: 80, usd: '0.000033' }], private: { answers: 4, usd: '0.000033', line } }));
    assert.deepEqual(b?.private, { answers: 4, usd: '0.000033', line });
    assert.equal(renderBill(b, 'private-job'), `orrery · private-job\n  4 answers · 480 tokens (400 in, 80 out) · $0.000033 of $0.05 budget\n  ${line}\n  each answer paid from your wallet to the node that served it`);
  });

  it('leaves it out when no answer of the job went to an enclave, or the router read every job together', async () => {
    const none = await readBill('http://127.0.0.1:7171', 'private-job', router({ task: 'private-job', rows: [{ key: 'private-job', answers: 4, inputTokens: 400, outputTokens: 80, usd: '0.000033' }], private: { answers: 0, usd: '0.000000', line: '' } }));
    assert.equal(none?.private, undefined);
    assert.ok(!renderBill(none, 'private-job').includes('enclave'));
    const all = await readBill('http://127.0.0.1:7171', 'private-job', router({ rows: [{ key: 'private-job', answers: 4, inputTokens: 400, outputTokens: 80, usd: '0.000033' }], private: { answers: 9, usd: '0.000100', line: '9 of these 30 answers went to an enclave this router verified, $0.000100 of the total (orrery sealed lists them).' } }));
    assert.equal(all?.private, undefined);
    assert.ok(!renderBill(all, 'private-job').includes('enclave'));
  });
});

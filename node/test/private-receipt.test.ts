import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { TEE_KINDS } from '../src/chain/program.ts';
import { checkedAgo, receiptSentence } from '../src/privacy.ts';
import { enclaveReadLine } from '../src/provider/reach.ts';
import { AGENT_SAYS, NODE_SAYS, RECEIPT } from '../../web/src/lib/private-receipt.ts';

// The private inference page lists what a sealed answer tells you about where it ran. Each part is held here to the
// code that writes it: the router's headers, its log, orrery mcp's sentence and a node's status line.
describe('the private inference page on what a sealed answer tells you', () => {
  const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');

  it('names the headers the router sets on a sealed answer, and the hardware they can name', () => {
    const headers = RECEIPT.map((r) => r.where).filter((w) => w.startsWith('x-orrery-enclave'));
    assert.deepEqual(headers, ['x-orrery-enclave', 'x-orrery-enclave-image', 'x-orrery-enclave-key', 'x-orrery-enclave-verdict', 'x-orrery-enclave-checked']);
    for (const h of headers) assert.ok(server.includes(`'${h}': enclave.`), h);
    for (const kind of TEE_KINDS.filter((k) => k !== 'none')) {
      const named = kind.replace('NVIDIA CC', 'NVIDIA confidential computing').replace(' + ', ' with ');
      assert.ok(RECEIPT[0].says.includes(named), kind);
    }
    assert.ok(server.includes("req.headers['x-orrery-receipt']"));
    assert.ok(RECEIPT.some((r) => r.where === '~/.orrery/router/trips.jsonl'));
  });

  it('quotes what orrery mcp tells an agent and what a node\'s status says, word for word', () => {
    const at = Date.parse('2026-12-18T12:30:00.000Z');
    const r: Parameters<typeof receiptSentence>[0] = { path: 'direct', seal: 'enclave', payment: 'inside', sent: 4096, withheld: [], paced: 0 };
    assert.equal(receiptSentence(r, 'AMD SEV-SNP', checkedAgo('2026-12-18T12:29:37.000Z', at)).split(', payment')[0], AGENT_SAYS);
    assert.equal(enclaveReadLine({ lastHour: 41, lastAt: at - 23_000, upMs: 3_600_000 }, at), NODE_SAYS);
  });

  it('shows them on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /What a sealed answer tells you/);
    assert.match(page, /RECEIPT\.map/);
    assert.match(page, /AGENT_SAYS/);
    assert.match(page, /NODE_SAYS/);
  });
});

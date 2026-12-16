import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { providerConsolePage } from '../src/provider/console.ts';
import { sealedEarnedLine } from '../src/provider/sealed-books.ts';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const trip = (minsAgo: number, cost: string, sealed?: boolean) => ({ at: NOW - minsAgo * 60_000, model: 'qwen3-32b', provider: 'p', providerName: 'p', inputTokens: 100, outputTokens: 20, cost, ...(sealed ? { sealed: true } : {}) });

describe('the node console on a node in an enclave, under its table of the last 24 hours', () => {
  it('says what share of the billing came sealed to the enclave key, as provider earnings --by sealed says it first', () => {
    const trips = [trip(5, '0.000030', true), trip(10, '0.000010'), trip(20, '0.000060'), trip(60 * 30, '0.500000', true)];
    assert.equal(sealedEarnedLine({ name: 'Vault Nine', since: '24h', trips, sinceMs: 86_400_000, recordedFrom: NOW - 3_600_000, now: NOW }),
      "1 of the 3 answers in the last 24h came sealed to this node's enclave key: $0.000030 of $0.000100 billed (30%), prompts only the enclave could read");
    assert.equal(sealedEarnedLine({ name: 'Vault Nine', since: '24h', trips: [trip(5, '0.000010')], sinceMs: 86_400_000, recordedFrom: NOW - 3_600_000, now: NOW }),
      "none of the 1 answer in the last 24h came sealed to this node's enclave key; a router seals a request only to an enclave whose hardware report it verified");
  });

  it('says nothing when the node served nothing in the window', () => {
    assert.equal(sealedEarnedLine({ name: 'Vault Nine', since: '24h', trips: [trip(60 * 30, '0.000010', true)], sinceMs: 86_400_000, recordedFrom: null, now: NOW }), null);
    assert.equal(sealedEarnedLine({ name: 'Vault Nine', since: '24h', trips: [], sinceMs: 86_400_000, recordedFrom: null, now: NOW }), null);
  });

  it('has a line under the table, filled from /orrery/earnings and hidden when the route says nothing', () => {
    const page = providerConsolePage();
    assert.ok(page.includes('<tbody id="earn"></tbody></table></div><p class="lede" id="sealedearn" hidden></p>'));
    assert.ok(page.includes("const sb=e.sealed&&e.sealed.line,sbe=document.getElementById('sealedearn');sbe.textContent=sb?'Private inference billed: '+sb+'.':'';sbe.hidden=!sb;"));
  });
});

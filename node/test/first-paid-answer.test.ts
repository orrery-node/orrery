import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstAnswerConsole, firstAnswerLine, firstAnswerNotice, firstAnswerSentence, firstPayoutSoon, paidBefore, readFirstAnswer, writeFirstAnswer } from '../src/provider/firstanswer.ts';
import { noticeSentence, readNotice, writeNotice } from '../src/provider/payouts.ts';
import { providerConsolePage } from '../src/provider/console.ts';

const AT = Date.parse('2026-12-22T02:15:24Z');
const first = { at: AT, model: 'gemma-3-27b', units: '15' };
const dir = () => mkdtempSync(join(tmpdir(), 'orrery-first-'));

describe('a node’s first paid answer', () => {
  it('is said in the log with what was signed, and when it reaches the wallet', () => {
    assert.equal(firstAnswerSentence(first, 300, true), 'first paid answer: a router signed $0.000015 to this node for gemma-3-27b. It goes to your wallet in a few seconds');
    assert.equal(firstAnswerSentence(first, 45, true), 'first paid answer: a router signed $0.000015 to this node for gemma-3-27b. It goes to your wallet in a few seconds');
    assert.equal(firstAnswerSentence(first, 3_600, true), 'first paid answer: a router signed $0.000015 to this node for gemma-3-27b. It goes to your wallet at the next payout round (every 60 min)');
    assert.equal(firstAnswerSentence(first, 300, false), 'first paid answer: a router signed $0.000015 to this node for gemma-3-27b. It goes to your wallet with the next payout');
  });

  it('is paid out by itself unless the operator set the payout rounds more than ten minutes apart', () => {
    assert.deepEqual([1, 60, 300, 600, 601, 3_600].map(firstPayoutSoon), [true, true, true, true, false, false]);
  });

  it('gives the webhook the same line under the node’s name, and the answer as JSON without the channel that paid', () => {
    const said = firstAnswerSentence(first, 300, true);
    const n = firstAnswerNotice('Halo', said, first);
    assert.equal(n.text, `Halo: ${said}`);
    assert.equal(n.content, n.text);
    assert.deepEqual(n.firstAnswer, { node: 'Halo', at: '2026-12-22T02:15:24.000Z', model: 'gemma-3-27b', signed: '0.000015' });
  });

  it('is kept once: a second write does not take the first one’s place, and a cut file reads as none', () => {
    const path = join(dir(), 'first.json');
    assert.equal(readFirstAnswer(path), null);
    writeFirstAnswer(path, first);
    writeFirstAnswer(path, { at: AT + 1000, model: 'other', units: '99' });
    assert.deepEqual(readFirstAnswer(path), first);
    assert.equal(readFileSync(path, 'utf8').trim(), '{"at":1797905724000,"model":"gemma-3-27b","units":"15"}');
    writeFileSync(path, '{"at":17979');
    assert.equal(readFirstAnswer(path), null);
    writeFileSync(path, '{"at":1797905724000,"model":"","units":"15"}');
    assert.equal(readFirstAnswer(path), null);
    writeFileSync(path, '{"at":1797905724000,"model":"m","units":"-1"}');
    assert.equal(readFirstAnswer(path), null);
  });

  it('is not claimed by a node that was already paid, by its log or by its channels; free answers do not count', () => {
    assert.equal(paidBefore([], []), false);
    assert.equal(paidBefore([{ cost: '0.000000' }], [0n]), false);
    assert.equal(paidBefore([{ cost: '0.000000' }, { cost: '0.000001' }], []), true);
    assert.equal(paidBefore([], [0n, 1n]), true);
  });

  it('stays in provider status, and in the console for a week', () => {
    assert.equal(firstAnswerLine(first), '  first paid answer     2026-12-22 02:15 UTC, gemma-3-27b, $0.000015');
    const said = 'Your first paid answer came on 2026-12-22 at 02:15 UTC: gemma-3-27b, $0.000015, signed by the router that asked.';
    assert.equal(firstAnswerConsole(first, AT + 60_000), said);
    assert.equal(firstAnswerConsole(first, AT + 7 * 86_400_000 - 1), said);
    assert.equal(firstAnswerConsole(first, AT + 7 * 86_400_000), '');
    assert.equal(firstAnswerConsole(null, AT), '');
    assert.equal(firstAnswerConsole(undefined, AT), '');
  });

  it('the last notice sent can be this one, and says so', () => {
    const path = join(dir(), 'notice.json');
    writeNotice(path, { at: AT, what: 'answer', status: 204 });
    assert.deepEqual(readNotice(path), { at: AT, what: 'answer', status: 204 });
    assert.equal(noticeSentence('hooks.slack.com', readNotice(path), AT + 120_000), 'to hooks.slack.com; the last, the first paid answer 2 min ago, got through (HTTP 204)');
  });

  it('the node says it after the answer’s own log line, once, from the record in its folder', () => {
    const src = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    const served = src.indexOf('this.log(`served ${offer.id}'), say = src.indexOf('if (first) this.sayFirstPaid(first);');
    const looked = src.indexOf('const first = this.firstPaid(offer.id, record.cost);'), logged = src.indexOf('appendTrip(`${this.dir}/served.jsonl`');
    assert.ok(looked > 0 && looked < logged, 'looked up before this answer is in the log');
    assert.ok(served > 0 && say > served, 'said after the served line');
    assert.match(src, /if \(this\.firstPaidDone \|\| cost <= 0n\) return null;\n {4}this\.firstPaidDone = true;/);
  });

  it('the console page carries the sentence and a place for it', () => {
    const page = providerConsolePage();
    assert.ok(page.includes('id="first"'));
    assert.ok(page.includes('const firstAnswerConsole=function firstAnswerConsole('));
  });
});

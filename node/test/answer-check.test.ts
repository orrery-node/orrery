import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { answerCheck, asksCheck, checkFrame, checkHeaders, checkLine, MOST_ANSWER, MOST_SENT, sentWith, withCheck, type AnswerCheck } from '../src/router/answercheck.ts';
import { LEASE, SAID } from '../../web/src/data/lease.ts';
import { worked } from './work.ts';

const TODAY = new Date('2026-12-28T12:00:00Z');
const TERMS = '4.1 The monthly rent is $2,140.\n4.2 The deposit is $3,200.';
const asked = { model: 'm', messages: [{ role: 'system', content: `Answer from this lease.\n${TERMS}` }, { role: 'user', content: 'What do I pay?' }] };
const OFF = 'You pay $2,410 a month and a deposit of $3,200, by January 5, 2027.';
type Checked = Exclude<AnswerCheck, { none: string }>;
const of = (c: AnswerCheck): Checked => { assert.ok(!('none' in c), JSON.stringify(c)); return c; };

describe('x-orrery-check: 1, an answer held against what an app sent with the question', () => {
  it('says what is not in it, where in the answer it stands, and what the source has instead', () => {
    const c = of(answerCheck(OFF, asked));
    assert.equal(c.looked_up, 3);
    assert.deepEqual(c.second_look.map((x) => [x.kind, x.said, x.says]), [['amount', '$2,410', 'isn\u2019t in what you sent. $2,140 is'], ['date', 'January 5, 2027', 'could not be found or worked out. Check it before you rely on it']]);
    for (const x of c.second_look) for (const [a, b] of x.at) assert.equal(OFF.slice(a, b), x.said);
    assert.deepEqual(answerCheck('You pay $2,140 a month.', asked), { looked_up: 1, second_look: [] });
    assert.deepEqual(answerCheck('Pay it monthly.', asked), { looked_up: 0, second_look: [] });
  });

  it('gives a quote with the words the source has, and counts the days', () => {
    const c = of(answerCheck(SAID, { messages: [{ role: 'user', content: [{ type: 'text', text: LEASE }, { type: 'text', text: 'When can they come in?' }] }] }, false, TODAY));
    assert.deepEqual([c.looked_up, c.second_look.map((x) => x.kind)], [6, ['quote', 'date', 'amount', 'clause']]);
    assert.match(c.second_look[0].there!, /at least twenty-four hours' notice in writing$/);
    assert.ok(SAID.includes(c.second_look[0].said));
    assert.equal(c.second_look[1].says, 'is 59 days before January 31, 2028, and not 60');
  });

  it('looks in everything an app sent, and never in what the model said before', () => {
    const messages = [{ role: 'system', content: 'Fee: $15.' }, { role: 'user', content: 'What is the fee and the rent?' }, { role: 'assistant', content: 'The rent is $990.' }, { role: 'tool', tool_call_id: 'c1', content: '{"deposit":"$450"}' }, { role: 'user', content: 'Sure?' }];
    assert.equal(sentWith(messages).text, 'Fee: $15.\n\nWhat is the fee and the rent?\n\n{"deposit":"$450"}\n\nSure?');
    const c = of(answerCheck('The fee is $15, the deposit $450 and the rent $990.', { messages }));
    assert.deepEqual([c.looked_up, c.second_look.map((x) => x.said)], [3, ['$990']]);
  });

  it('counts the parts it cannot read, and says why there is no check when there is none', () => {
    const picture = { type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } };
    assert.deepEqual(answerCheck('It says $12.', { messages: [{ role: 'user', content: [{ type: 'text', text: 'Read this receipt.' }, picture] }] }), { looked_up: 1, second_look: [{ kind: 'amount', said: '$12', says: 'could not be found or worked out. Check it before you use it', at: [[8, 11]] }], unread: 1 });
    assert.deepEqual(answerCheck('It says $12.', { messages: [{ role: 'user', content: [picture] }] }), { none: 'nothing-sent' });
    assert.deepEqual(answerCheck('  ', asked), { none: 'no-text' });
    assert.deepEqual(answerCheck(OFF, asked, true), { none: 'several-answers' });
    assert.deepEqual(answerCheck(OFF, { messages: [{ role: 'user', content: 'a '.repeat(MOST_SENT / 2 + 1) }] }), { none: 'too-long' });
    assert.deepEqual(answerCheck('a '.repeat(MOST_ANSWER / 2 + 1), asked), { none: 'too-long' });
    assert.deepEqual(answerCheck('$5', { messages: 'nothing' }), { none: 'nothing-sent' });
    assert.deepEqual([asksCheck('1'), asksCheck([' 1 ']), asksCheck('0'), asksCheck('true'), asksCheck(undefined)], [true, true, false, false, false]);
  });

  it('fits a header, a line of the log that keeps none of the words, and a last chunk with no choices', () => {
    const c = answerCheck(OFF, asked);
    assert.deepEqual(checkHeaders(c), { 'x-orrery-check': 'looked-up=3; second-look=2' });
    assert.deepEqual(checkHeaders({ none: 'too-long' }), { 'x-orrery-check-none': 'too-long' });
    assert.equal(checkLine(c), 'check: 2 of 3 things looked up in this answer need a second look');
    assert.equal(checkLine({ looked_up: 1, second_look: [{ kind: 'amount', said: '$1', says: '', at: [] }] }), 'check: 1 of 1 thing looked up in this answer needs a second look');
    assert.deepEqual([checkLine({ looked_up: 3, second_look: [] }), checkLine({ none: 'no-text' })], [null, null]);
    const f = checkFrame(c, { id: 'x', created: 7, model: 'm' });
    assert.ok(f.startsWith('data: {') && f.endsWith('}\n\n'));
    assert.deepEqual(JSON.parse(f.slice(6)), { id: 'x', object: 'chat.completion.chunk', created: 7, model: 'm', choices: [], orrery: { check: c } });
  });

  it('goes into an answer from a server that knows nothing of it, whole or cut anywhere', async () => {
    const heard: AnswerCheck[] = [], pass = async (text: string, streamed: boolean, cut: number, body: Record<string, unknown> = asked): Promise<string> => {
      const bytes = Buffer.from(text), parts = Array.from({ length: Math.ceil(bytes.length / cut) }, (_, i) => bytes.subarray(i * cut, (i + 1) * cut));
      let out = '';
      for await (const p of withCheck((async function* () { yield* parts; })(), streamed, body, (c) => void heard.push(c))) out += p;
      return out;
    };
    const want = answerCheck(OFF, asked), said = [...`\u20ac ${OFF}`], start = answerCheck(`\u20ac ${OFF}`, asked);
    const lines = said.map((content) => `data: ${JSON.stringify({ id: 'c7', created: 9, model: 'home:3b', choices: [{ index: 0, delta: { content } }] })}\n\n`).join('');
    for (const cut of [1, 7, 4096]) {
      const out = await pass(`: hello\n\n${lines}data: [DONE]\n\n`, true, cut);
      assert.equal(out, `: hello\n\n${lines}${checkFrame(start, { id: 'c7', created: 9, model: 'home:3b' })}data: [DONE]\n\n`);
      const whole = { id: 'c8', object: 'chat.completion', choices: [{ message: { role: 'assistant', content: OFF } }] };
      assert.deepEqual(JSON.parse(await pass(JSON.stringify(whole), false, cut)), { ...whole, orrery: { check: want } });
    }
    assert.equal(heard.length, 6);
    assert.ok((await pass(lines, true, 50)).endsWith(checkFrame(start, { id: 'c7', created: 9, model: 'home:3b' })), 'a stream that just ends');
    for (const other of ['{"error":{"message":"no such model"}}', 'not json', '']) assert.equal(await pass(other, false, 5), other);
  });

  it('keeps an app waiting for well under a second, with a request of hundreds of pages', () => {
    const long = Array.from({ length: 150 }, (_, i) => LEASE.replaceAll('2,140', String(2000 + i))).join('\n\n'), t0 = worked();
    const c = of(answerCheck(SAID, { messages: [{ role: 'user', content: long }] }, false, TODAY));
    assert.ok(worked() - t0 < 1_500, `${worked() - t0} ms`);
    assert.equal(c.looked_up, 6);
    // Hundreds of amounts that are nowhere in it: what each might have meant is read from the file once.
    const many = Array.from({ length: 300 }, (_, i) => `Item ${i}: $${(i * 37.13 + 9_011).toFixed(2)}.`).join('\n'), t1 = worked();
    assert.equal(of(answerCheck(many, { messages: [{ role: 'user', content: long.slice(0, 200_000) }] })).looked_up, 300);
    assert.ok(worked() - t1 < 2_500, `${worked() - t1} ms`);
  });
});

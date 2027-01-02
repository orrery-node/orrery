// orrerynode.com/at-work: who gets a copy of a question, by the account and the computer it is asked with.
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { copiesOf, PLANS, READ, SAMPLE, saidOf, type Where } from '../../web/src/lib/atwork.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
const ALL = (['work', 'own', 'none'] as const).flatMap((account) => (['company', 'mine'] as const).map((computer): Where => ({ account, computer })));
const of = (w: Where) => copiesOf(w).map((c) => c.of);

describe('who gets a copy of a question at work', () => {
  it('is the employer on a work account and on a company computer, and here too on the second', () => {
    assert.deepEqual(ALL.filter((w) => of(w).includes('Your employer')), ALL.filter((w) => w.account === 'work' || w.computer === 'company'));
    assert.match(saidOf({ account: 'none', computer: 'company' }).why, /This site can do nothing about that either\. Ask from your own phone/);
    assert.match(copiesOf({ account: 'work', computer: 'company' })[0].why, /runs the account.*watch the screen/);
  });
  it('always has somebody who reads it: the AI company with a name on it, or the computer that answers without one', () => {
    for (const w of ALL) assert.equal(of(w).at(-1), w.account === 'none' ? 'The computer that answers' : 'The AI company');
    assert.match(copiesOf({ account: 'none', computer: 'mine' })[0].why, /has to read it/);
  });
  it('says "nothing" of an employer only where there is no sheet for one', () => {
    for (const w of ALL) assert.equal(/employer gets nothing/.test(saidOf(w).lead), !of(w).includes('Your employer'), JSON.stringify(w));
  });
});

describe('what the plans say', () => {
  it('stands there in their makers\u2019 words, with the page and its date', () => {
    for (const p of PLANS) { assert.match(p.url, /^https:\/\/(openai\.com|privacy\.claude\.com|learn\.microsoft\.com)\//); assert.match(p.of, /^\d{1,2} [A-Z][a-z]+ 202\d$/); assert.ok(p.quote.split(' ').length < 15, p.quote); }
    assert.match(READ, /2027$/);
    assert.match(src('app/at-work/page.tsx'), /Whether your employer may look is another matter/);
  });
});

describe('the form', () => {
  it('puts the work account away before it asks, and asks the way every other box does', () => {
    const form = src('components/AtWork.tsx');
    assert.match(form, /setAt\(\{ \.\.\.at, account: 'none' \}\);[\s\S]*await ask\(words\)/);
    assert.doesNotMatch(form, /fetch\(|localStorage|console/);
    assert.ok(SAMPLE.length < 60);
  });
  it('shares the answer, and the field to go on with, with the postcard', () => {
    for (const f of ['AtWork', 'Postcard']) assert.match(src(`components/${f}.tsx`), /<Reply asked=\{asked\}/);
    assert.match(src('app/vpn/page.tsx'), /href="\/at-work"/);
  });
});

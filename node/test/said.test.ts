import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { said } from '../../web/src/lib/said.ts';

// An answer on the site is shown the way the model meant it, marks read and nothing else let through.
const flat = (text: string, live = false) => said(text, live).map((r) => (r.as ? `<${r.as}>${r.text}</${r.as}>` : r.text)).join('');

describe('the marks in a model\u2019s answer', () => {
  it('bold, leaning, code, headings and bullets are read; the line breaks stay', () => {
    assert.equal(flat('**1. Own the deficit.**\nLead with *the numbers*, then `npm test`.'), '<b>1. Own the deficit.</b>\nLead with <em>the numbers</em>, then <code>npm test</code>.');
    assert.equal(flat('## The ask\n* one\n- two\n  - three'), '<b>The ask</b>\n\u2022 one\n\u2022 two\n  \u2022 three');
    assert.equal(flat('*\u201cI know the Q3 numbers.\u201d* Get those in writing.'), '<em>\u201cI know the Q3 numbers.\u201d</em> Get those in writing.');
    assert.equal(flat('**A** and **B**'), '<b>A</b> and <b>B</b>');
  });

  it('stars that are not marks stay stars', () => {
    for (const s of ['2*3*4 = 24', 'a * b * c', '5 ** 2', 'f(*args, **kwargs)', '***', 'rated 4* or 5*', 'an odd ** one']) assert.equal(flat(s), s);
  });

  it('while the answer is coming, a mark that has not closed yet does not flash by; once it has ended, it is shown as written', () => {
    assert.equal(flat('First.\n**2. Pivot to', true), 'First.\n<b>2. Pivot to</b>');
    assert.equal(flat('*\u201cGiven the', true), '<em>\u201cGiven the</em>');
    assert.equal(flat('**2. Pivot to'), '**2. Pivot to');
    assert.equal(flat('an open **mark\nand a new line', true), 'an open **mark\nand a new line');
  });

  it('nothing in an answer becomes a link or a tag, and every letter is kept', () => {
    assert.deepEqual(said('<img src=x onerror=alert(1)> [here](https://a.example)'), [{ text: '<img src=x onerror=alert(1)> [here](https://a.example)' }]);
    const long = 'Wait for the **dust** to settle.\n\n1. *Then* ask.\n2. `Write` it down **now';
    assert.equal(said(long).map((r) => r.text).join(''), long.replace('**dust**', 'dust').replace('*Then*', 'Then').replaceAll('`', ''));
  });

  it('a long answer is read in no time, marks open or not', () => {
    const t = Date.now();
    said('**a *b `c '.repeat(4000), true);
    said(`${'*x '.repeat(20_000)}`);
    assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`);
  });
});

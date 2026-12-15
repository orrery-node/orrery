import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listedIn, parseSealWords, refusedForListedLine, sealedForListedLine, sealWordsLine } from '../src/router/secrets.ts';

const LIST = ['# clients', 'Halcyon Freight', '', 'Falcon', '/INV-\\d{6}/', '  # a comment after spaces', 'Έργο Βορράς', 'acme.io'].join('\n');
const ask = (content: string) => ({ model: 'llama-3.3-70b', messages: [{ role: 'user', content }] });

test('a list reads one term a line, skips blank lines and comments, and keeps each term’s line number', () => {
  const terms = parseSealWords(LIST);
  assert.deepEqual(terms.map((t) => t.line), [2, 4, 5, 7, 8]);
});

test('a plain term matches in any case and as a whole word; a pattern matches as written', () => {
  const terms = parseSealWords(LIST);
  assert.equal(listedIn(ask('Draft a reply to HALCYON FREIGHT about the late pallets.'), terms), 2);
  assert.equal(listedIn(ask("What is left on project falcon's launch plan?"), terms), 4);
  assert.equal(listedIn(ask('A short history of falconry in Europe.'), terms), null);
  assert.equal(listedIn(ask('Look up invoice INV-204917 and the one after it.'), terms), 5);
  assert.equal(listedIn(ask('INV-12 is too short to be one of ours.'), terms), null);
  assert.equal(listedIn(ask('Έργο Βορράς: το πρόγραμμα της εβδομάδας'), terms), 7);
  assert.equal(listedIn(ask('Send it to billing@acme.io today.'), terms), 8);
  assert.equal(listedIn(ask('acmexio is a different word.'), terms), null);
  assert.equal(listedIn(ask('Say hello.'), terms), null);
});

test('a term is found wherever the request carries text, and image data is skipped', () => {
  const terms = parseSealWords(LIST);
  assert.equal(listedIn({ system: 'You work for Halcyon Freight.', messages: [{ role: 'user', content: 'hi' }] }, terms), 2);
  assert.equal(listedIn({ messages: [{ role: 'tool', tool_call_id: 't', content: 'grep: INV-000231 found in ledger.csv' }] }, terms), 5);
  assert.equal(listedIn({ messages: [{ role: 'assistant', tool_calls: [{ id: 't', type: 'function', function: { name: 'mail', arguments: '{"to":"ops@acme.io"}' } }] }] }, terms), 8);
  assert.equal(listedIn({ messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', data: 'Falcon Falcon' } }] }] }, terms), null);
});

test('a pattern’s g or y flag is left out, so asking twice gives the same answer', () => {
  const terms = parseSealWords('/secret-\\w+/gi');
  assert.equal(listedIn(ask('the SECRET-plan'), terms), 1);
  assert.equal(listedIn(ask('the SECRET-plan'), terms), 1);
});

test('a list that does not parse names its path and the line that is wrong; an empty list is refused', () => {
  assert.throws(() => parseSealWords('Falcon\n/[unclosed/\n', 'words.txt'), /^Error: words\.txt line 2 is not a regular expression: /);
  assert.throws(() => parseSealWords('# only comments\n\n', 'words.txt'), /words\.txt lists no term/);
});

test('the start line, the log line and the refusal give a line number and never a term', () => {
  const terms = parseSealWords(LIST);
  assert.equal(sealWordsLine(terms.length, '~/.orrery/seal-words.txt'), 'sealing your words: a request whose text mentions any of the 5 terms in ~/.orrery/seal-words.txt goes sealed to an enclave this router verified, or is not sent; no term is logged');
  for (const line of [sealedForListedLine(2, 'llama-3.3-70b'), refusedForListedLine(5, 'deepseek-v3')]) {
    assert.ok(!/Halcyon|INV-|Falcon|acme/i.test(line), line);
    assert.match(line, /line [25] of your --seal-words list/);
  }
});

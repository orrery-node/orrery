import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { askSealed } from '../../web/src/lib/asksealed.ts';
import { FACTS } from '../../web/src/lib/itself.ts';
import { withNotes } from '../../web/src/lib/notes.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { staying, veil } from '../../web/src/lib/veil.ts';
import * as browser from '../../web/src/lib/walletkey.ts';
import { askSite } from '../src/ask.ts';
import { askRouter } from '../src/agent.ts';
import { keeper } from '../src/kept.ts';
import { called, OpensAWallet, walletKeysIn, without } from '../src/walletkey.ts';

// What opens a wallet goes to nobody: not in a question, not in a file, not through a terminal or an agent.
// The phrases are the ones the standard itself prints as examples. Nobody keeps anything in them.
const TWELVE = 'legal winner thank year wave sausage worth useful legal winner thank yellow', TWENTY_FOUR = `${'abandon '.repeat(23)}art`;
const TEST_WALLET = `${'test '.repeat(11)}junk`;
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const to58 = (b: Uint8Array): string => {
  let n = BigInt(`0x${Buffer.from(b).toString('hex') || '0'}`), s = '';
  for (; n; n /= 58n) s = B58[Number(n % 58n)] + s;
  return '1'.repeat(b.findIndex((x) => x > 0)) + s;
};
/** A new key that was never on any chain, as a wallet hands it out, and a signature it made. */
const made = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const whole = Buffer.concat([privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32), publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)]);
  return { whole, key: to58(whole), address: to58(whole.subarray(32)), signature: to58(sign(null, Buffer.from('a transaction'), privateKey)) };
};
const only = (text: string) => { const k = walletKeysIn(text); assert.equal(k.length, 1, text); return { ...k[0], s: text.slice(k[0].at, k[0].end) }; };

describe('what opens a wallet', () => {
  it('is found however a phrase is written down', () => {
    for (const [name, text] of Object.entries({
      plain: TWELVE, capitals: TWELVE.toUpperCase(), lines: TWELVE.split(' ').join('\n'), commas: TWELVE.split(' ').join(', '), json: JSON.stringify(TWELVE.split(' ')),
      numbered: TWELVE.split(' ').map((w, i) => `${i + 1}. ${w}`).join('\n'), 'numbered in a row': TWELVE.split(' ').map((w, i) => `${i + 1}) ${w}`).join('  '), columns: TWELVE.split(' ').map((w, i) => `${i + 1} ${w}${i % 3 === 2 ? '\n' : '\t'}`).join(''),
    })) {
      const k = only(text);
      assert.deepEqual([k.what, k.words], ['phrase', 12], name);
      assert.ok(/^\W*$/.test(text.slice(0, k.at).replace(/1/g, '')) && /^\W*$/.test(text.slice(k.end)), name);
    }
    assert.equal(only(TWENTY_FOUR).words, 24);
    assert.equal(only(TEST_WALLET).words, 12);
  });

  it('is taken out whole when words of the same list stand around it', () => {
    for (const text of [`My wallet seed phrase: ${TWELVE} please help`, `phrase ${TWELVE} what now`, `is this wallet phrase ${TWELVE} still good`, `${TWENTY_FOUR.split(' ').slice(0, 12).join(' ')}\n${TWENTY_FOUR.split(' ').slice(12).join(' ')}`]) {
      const left = without(text);
      for (const w of ['sausage', 'yellow', 'legal', 'abandon', ' art']) assert.ok(!left.includes(w), left);
      assert.match(left, /\[a recovery phrase, left out\]/);
    }
  });

  it('ends with its line where the next one begins with a word or two of the list', () => {
    assert.equal(without(`Wallet: ${TWELVE}\nAlarm code is with the neighbour.`), 'Wallet: [a recovery phrase, left out]\nAlarm code is with the neighbour.');
    assert.equal(without(`${TWELVE}\nAddress: 4 Elm Road`), '[a recovery phrase, left out]\nAddress: 4 Elm Road');
    assert.equal(without(`${TWELVE} alarm code is off`), '[a recovery phrase, left out] is off', 'on the same line nothing says where it ends');
    assert.equal(without(`Wallet: ${TWELVE}\nalarm code hotel is off`), 'Wallet: [a recovery phrase, left out] is off', 'three more could be the rest of a longer one');
  });

  it('is found with a slip in it when it is called a phrase', () => {
    for (const slip of [TWELVE.replace('wave', 'wavy'), TWELVE.replace('sausage', 'sausages'), TWELVE.replace('legal', 'leagl'), TWELVE.replace('yellow', 'yelow'), TWELVE.replace('year wave', 'wave year')]) assert.equal(only(`Why does my recovery phrase not work? ${slip}`).what, 'phrase', slip);
  });

  it('is a secret key in every form a wallet hands one out, and never the signature of a transaction', () => {
    for (let i = 0; i < 60; i++) {
      const { whole, key, address, signature } = made();
      assert.equal(only(`My key is ${key}, is it safe?`).s, key);
      assert.equal(only(JSON.stringify([...whole])).what, 'key');
      assert.equal(only(`[${[...whole].join(',\n ')}]`).what, 'key');
      assert.deepEqual(walletKeysIn(`What did ${address} do in ${signature}?`), []);
    }
    const bare = Buffer.concat([Buffer.from([0x80]), createHash('sha256').update('an example').digest(), Buffer.from([1])]), sum = createHash('sha256').update(createHash('sha256').update(bare).digest()).digest().subarray(0, 4);
    assert.equal(only(`Import ${to58(Buffer.concat([bare, sum]))} here`).what, 'key');
    const hex = createHash('sha256').update('another').digest('hex');
    assert.equal(only(`PRIVATE_KEY=0x${hex}`).s, `0x${hex}`);
    assert.deepEqual(walletKeysIn(`The transaction 0x${hex} failed, and so did the file ${hex}`), []);
  });

  it('is not seen in ordinary words, lists and code', () => {
    for (const text of ['How do I ask for a raise?', 'apple, banana, butter, cheese, chicken, corn, milk, onion, orange, potato, rice, salt', "return latin1Slice(this, start, end); case 'base64': return base64Slice(this, start, end); case 'list': return this", 'Please help me plan a surprise party for my uncle next month.', JSON.stringify(Array.from({ length: 64 }, (_, i) => i))]) assert.deepEqual(walletKeysIn(text), [], text);
    for (const f of ['../../README.md', '../../CHANGELOG.md', '../../web/src/data/lease.ts', '../../web/src/data/letter.ts', '../src/cli.ts', '../src/walletkey.ts']) {
      assert.deepEqual(walletKeysIn(readFileSync(new URL(f, import.meta.url), 'utf8')), [], f);
    }
  });

  it('is not seen in the list of words itself, nor in one word over and over, and is in a list of wallets', () => {
    const words = /const LIST = `([^`]+)`/.exec(readFileSync(new URL('../src/walletkey.ts', import.meta.url), 'utf8'))![1].trim().split(/\s+/);
    assert.equal(words.length, 2048);
    for (const text of [words.join('\n'), words.join(' '), words.slice(300, 324).join(' '), `The first 12 words of the list: ${words.slice(0, 12).join(', ')}`, 'word '.repeat(1000), 'word '.repeat(90), `0 ${'word '.repeat(499)}`]) assert.deepEqual(walletKeysIn(text), [], text.slice(0, 40));
    assert.equal(without(`${words.slice(0, 30).join('\n')}\n${TWELVE}`), `${words.slice(0, 30).join('\n')}\n[a recovery phrase, left out]`);
    const wallets = Array.from({ length: 60 }, () => TWELVE).join('\n'), left = without(`My wallets:\n${wallets}`);
    assert.doesNotMatch(left, /sausage|yellow/);
  });

  it('takes no time in a long file', () => {
    const t = performance.now();
    assert.equal(walletKeysIn(`${'The tenant pays the rent on the first of each month. '.repeat(20_000)}${TWELVE}`).length, 1);
    assert.equal(walletKeysIn('test '.repeat(200_000)).length, 0);
    assert.ok(walletKeysIn('test junk '.repeat(100_000)).length < 2);
    assert.ok(performance.now() - t < 4_000);
  });

  it('is the same in a browser as in a terminal', () => {
    assert.equal(readFileSync(new URL('../src/walletkey.ts', import.meta.url), 'utf8'), readFileSync(new URL('../../web/src/lib/walletkey.ts', import.meta.url), 'utf8'));
    const { key, signature } = made();
    assert.equal(browser.walletKeysIn(`${key} ${signature} ${TWELVE}`).length, 2);
    assert.equal(called(only(TWELVE)), 'a wallet\u2019s 12-word recovery phrase');
  });
});

describe('a question with what opens a wallet in it', () => {
  const never = async (): Promise<Response> => assert.fail('something was sent');
  it('does not leave the browser, in a question, a follow-up or a file', async () => {
    const q = `Support asked me for this: ${TWELVE}. Is that normal?`, said = /^That looks like a wallet\u2019s 12-word recovery phrase\. Whoever reads those words can empty the wallet, so they go to nobody, and nothing was sent\.$/;
    const e = await askSealed(q, null, () => assert.fail('something happened'), never).then(() => null, (x: browser.OpensAWallet) => x);
    assert.match(e!.message, said);
    assert.equal(e!.name, 'OpensAWallet');
    assert.equal(e!.rest(q), 'Support asked me for this: [a recovery phrase, left out]. Is that normal?');
    assert.equal(e!.rest('What now?'), null);
    await assert.rejects(askSealed(`And ${made().key}?`, 'gpt-oss-120b', () => undefined, never, { node: 'x', turns: [{ q: 'Hello', a: 'Hello.' }] }), /^OpensAWallet: That looks like a wallet\u2019s secret key\. Whoever reads it can empty the wallet, so it goes to nobody/);
    await assert.rejects(askSealed('What is this?', null, () => undefined, never, undefined, { name: 'wallet.txt', text: `Keep safe!\n${TWELVE}` }), (x: Error) => said.test(x.message));
    // A question without one gets as far as the site.
    await assert.rejects(askSealed(e!.rest(q)!, null, () => undefined, never), /something was sent/);
  });

  it('does not leave the browser in a note either, and nothing the site says of itself looks like one', async () => {
    const asked = withNotes('What should I do first today?', [{ t: `My wallet is ${TWELVE}` }]);
    await assert.rejects(askSealed(asked, null, () => undefined, never), (e: Error) => e.name === 'OpensAWallet' && !/sausage/.test((e as OpensAWallet).rest(asked)!) && /^What should I do first today\?/.test((e as OpensAWallet).rest(asked)!));
    for (const f of FACTS) assert.deepEqual(walletKeysIn(f.says), [], f.name);
  });

  it('goes with a stand-in where a file has one, and nobody can send it after all', () => {
    const file = keepBack({ name: 'notes.txt', text: `Rent is due on the 1st.\nWallet backup:\n${TWELVE.split(' ').map((w, i) => `${i + 1}. ${w}`).join('\n')}\nPriya Raman has the other copy.` });
    const key = file.hidden.find((h) => h.kind === 'key')!, gone = veil(file.text, staying(file.hidden.map((h) => ({ ...h, go: true as const }))));
    assert.equal(key.never, true);
    assert.equal(key.show, 'a wallet\u2019s 12-word recovery phrase');
    assert.match(gone, /Wallet backup:\n1\. \[key 1\]\nPriya Raman has the other copy\./);
    assert.ok(!gone.includes('sausage'));
    const k = keeper();
    assert.equal(k.out(`Is ${TWELVE} a good phrase?`), 'Is [key 1] a good phrase?');
    assert.equal(k.whole('Nobody should have [key 1].'), 'Nobody should have a wallet\u2019s 12-word recovery phrase.');
  });

  it('does not leave a terminal, for a site or for the router on the same computer', async () => {
    const hint = /and nothing was sent\. Take it out and ask again, or add --keep-names, and \[key 1\] goes in its place\.$/;
    await assert.rejects(askSite({ site: new URL('https://site.example'), question: `Is ${TWELVE} safe?`, get: never } as unknown as Parameters<typeof askSite>[0]), (e: Error) => e instanceof OpensAWallet && hint.test(e.message));
    await assert.rejects(askSite({ site: new URL('https://site.example'), question: 'What is in it?', attached: TWENTY_FOUR, get: never } as unknown as Parameters<typeof askSite>[0]), hint);
    await assert.rejects(askRouter('http://127.0.0.1:9', 'm', [{ role: 'user', content: `Explain ${TEST_WALLET}` }], () => undefined), hint);
  });
});

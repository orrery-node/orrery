import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inkOf, joinedRows, readyText, row, servedText, tilde, wrap } from '../src/provider/window.ts';
import { modelServer } from '../src/provider/join.ts';
import { NoUpstream, type Found } from '../src/provider/init.ts';
import { pullShown } from '../src/provider/pull.ts';

const LISTING = 'FZYLXz7YQPH2bg59QZvcHnm1N8LTLcrJrHoTsEdcSwJy';
const model = (id: string) => ({ id, price: { input: 500_000, output: 1_000_000 } });

describe('what orrery join says in a window', () => {
  it('puts a thing in one row, broken between words and never inside a link', () => {
    assert.equal(row('wallet', 'one two'), '  wallet    one two');
    const lines = row('way in', 'Carrier, 1 ms away. It passes on sealed bytes and can read none of them, and this goes on', 60).split('\n');
    assert.ok(lines.length === 2 && lines.every((l) => l.length < 60) && lines[1].startsWith(' '.repeat(12)) && lines[1][12] !== ' ');
    assert.equal(lines.map((l) => l.slice(12)).join(' '), 'Carrier, 1 ms away. It passes on sealed bytes and can read none of them, and this goes on');
    const link = `orrerynode.com/address/${LISTING}`;
    assert.equal(row('page', link, 40), `  page      ${link}`);
    // A window whose width is not known, and one as wide as a wall.
    assert.equal(row('a', 'x '.repeat(90).trim(), 400).split('\n')[0].length <= 100, true);
  });

  it('colours the name of a row, and green is for being ready and for money that arrived', () => {
    const ink = inkOf({ TERM: 'xterm' }), bare = (s: string) => s.replace(/\x1b\[\d+m/g, '');
    assert.equal(row('wallet', 'one', 80, ink), '  \x1b[90mwallet    \x1b[39mone');
    assert.equal(row('paid', '$1 arrived', 80, ink), '  \x1b[32mpaid      \x1b[39m\x1b[32m$1 arrived\x1b[39m');
    assert.equal(readyText('My Mac', 'go', ink), '\n\x1b[32mMy Mac is ready to earn\x1b[39m\ngo\n');
    assert.equal(bare(joinedRows({ ...all, stay: true }, 80, ink)), joinedRows({ ...all, stay: true }));
    for (const env of [{ TERM: 'xterm', NO_COLOR: '1' }, { TERM: 'dumb' }]) assert.equal(row('paid', 'x', 80, inkOf(env)), '  paid      x');
    assert.deepEqual(wrap('one two three', 7), ['one two', 'three']);
    assert.deepEqual(wrap('a longer-than-wide b', 6), ['a', 'longer-than-wide', 'b']);
  });

  it('names a file under home the way it is typed', () => {
    assert.equal(tilde('/Users/ann/.orrery/wallet.json', '/Users/ann'), '~/.orrery/wallet.json');
    assert.equal(tilde('/Users/anna/x', '/Users/ann'), '/Users/anna/x');
    assert.equal(tilde('npx orrery-node', '/Users/ann'), 'npx orrery-node');
  });

  it('says what is served and at what price', () => {
    assert.equal(servedText([model('llama3.1-8b')]), 'llama3.1-8b, $0.50 in and $1.00 out per million tokens');
    assert.equal(servedText([model('a'), model('b')]), 'a, $0.50 in and $1.00 out per million tokens, and 1 more model');
    assert.equal(servedText([model('a'), model('b'), model('c')]), 'a, $0.50 in and $1.00 out per million tokens, and 2 more models');
  });

  const all = { models: [model('llama3.1-8b')], listing: LISTING, page: true, console: 'http://127.0.0.1:7272/?key=00', settings: '/x/provider.json', typed: 'npx orrery-node' };
  const labels = (s: string) => s.split('\n').filter((l) => /^ {2}\S/.test(l)).map((l) => l.slice(2, 12).trim());

  it('has a row for what this node has, and none for what it has not', () => {
    assert.deepEqual(labels(joinedRows(all)), ['serves', 'listed', 'page', 'console', 'settings', 'window']);
    assert.deepEqual(labels(joinedRows({ ...all, wallet: '/x/wallet.json', stay: true, awake: true, lend: true })), ['serves', 'listed', 'page', 'console', 'settings', 'cash out', 'stay on', 'window', 'lend']);
    assert.match(joinedRows(all), /window {4}closing it stops the node$/);
    assert.match(joinedRows({ ...all, open: true }), /window {4}closing it stops the node, and so does this computer going to sleep/);
    assert.match(joinedRows({ ...all, awake: true }), /window {4}closing it or the lid stops the node/);
    assert.match(joinedRows({ ...all, page: false }), new RegExp(`page {6}${LISTING}`));
    assert.match(joinedRows({ ...all, tx: '2hvuLEUkp5NsyuiaWPww' }), /listed {4}on Solana, tx 2hvuLEUkp5Ns\u2026/);
  });

  it('fits a window of 80 columns, a row to a line', () => {
    const rows = joinedRows({ ...all, tx: 'x', paidBy: { site: 'orrerynode.com', left: 19 }, console: `http://127.0.0.1:7272/?key=${'0'.repeat(32)}`, wallet: '/x/wallet.json', stay: true, awake: true, lend: true }).split('\n');
    assert.equal(rows.length, 9);
    assert.ok(rows.every((l) => l.length <= 80), rows.map((l) => l.length).join(' '));
  });

  it('says who paid for the listing and how many more it pays for', () => {
    const by = (left: number) => joinedRows({ ...all, tx: 'x', paidBy: { site: 'orrerynode.com', left } }, 100).split('\n').slice(1, 3).join(' ').replace(/ {2,}/g, ' ');
    assert.match(by(19), /on Solana\. orrerynode\.com paid, as it does for the next 19 nodes/);
    assert.match(by(1), /paid, as it does for the next node page/);
    assert.match(by(0), /orrerynode\.com paid page/);
  });

  it('is what the site shows of it', () => {
    const page = readFileSync(new URL('../../web/src/app/run/page.tsx', import.meta.url), 'utf8'), cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.ok(joinedRows({ ...all, paidBy: { site: 'orrerynode.com', left: 0 } }).includes('listed    on Solana. orrerynode.com paid\n') && page.includes("row: ['listed', 'on Solana. orrerynode.com paid']"));
    for (const s of [page, cli]) assert.ok(s.includes('ms away. It carries sealed bytes it cannot read'));
  });

  it('ends with how the first question comes', () => {
    assert.equal(readyText('My Mac', 'orrerynode.com asks it one').trim(), 'My Mac is ready to earn\norrerynode.com asks it one');
    assert.match(readyText('My Mac'), /My Mac is ready to earn\nIts first payout goes to your wallet/);
  });

  it('ends a download with what came and how long it took, and does not say it twice', async () => {
    let at = 0;
    const out: string[] = [], shown = pullShown('m', { tty: true, write: (s) => out.push(s), now: () => at });
    shown.on({ done: 0, total: 4.9e9 });
    at = 32_000;
    shown.on({ done: 4.9e9, total: 4.9e9 });
    shown.end(true);
    assert.match(out.at(-2)!, /^\rm: 4\.9 GB downloaded in 32 s *$/);
    assert.equal(out.at(-1), '\n');
    const found: Found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['m'] };
    const says = async (brief: boolean, comes: boolean) => {
      const said: string[] = [];
      let n = 0;
      await modelServer(() => (n++ ? Promise.resolve(found) : Promise.reject(new NoUpstream('none', 'Ollama', found.baseUrl))), { memoryBytes: 16 * 2 ** 30, freeBytes: 2e11, everyMs: 1, brief, say: (l) => said.push(l), pull: async () => comes });
      return said.filter((l) => l.includes('serves m now')).length;
    };
    assert.deepEqual([await says(false, true), await says(true, true), await says(true, false)], [1, 0, 1]);
  });
});

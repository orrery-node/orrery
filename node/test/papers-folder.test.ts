import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LEASE } from '../../web/src/data/lease.ts';
import { size } from '../src/closest.ts';
import { lookUpDaysOf } from '../src/days.ts';
import { Folder, heldTo, sourced, sourcedText, sourcing, type Went } from '../src/folder.ts';
import { about, moreIn, notIn, readIn, sendsIn } from '../src/folders.ts';
import { keeper } from '../src/kept.ts';
import { receiptFrame } from '../src/router/streamreceipt.ts';
import { papersIn } from '../src/shelf.ts';
import { worked } from './work.ts';

const at = mkdtempSync(join(tmpdir(), 'orrery-folder-'));
after(() => rmSync(at, { recursive: true, force: true }));
let made = 0;
const folder = (files: Record<string, string>) => {
  const dir = join(at, `f${++made}`);
  mkdirSync(dir);
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
  return dir;
};
const filler = (who: string, n = 30) => Array.from({ length: n }, (_, i) => `${i + 1}. ${who} keeps the lamps on level ${i + 1} clean, and paints the railing beside them in the colour that was agreed for that level, every second spring and at no other time of the year.`);
const paper = (who: string, clause: string, where = 20) => ({ name: `${who.toLowerCase()}.pdf`, text: [`Terms of ${who}`, ...filler(who, where), `${where + 1}. ${clause}`, ...filler(who)].join('\n\n') });
const names = (went: readonly Went[]) => went.map((w) => w.name).sort();

describe('one question about a whole folder', () => {
  const gym = paper('Tidewater', 'The membership renews on its own for twelve months unless it is cancelled thirty days before.'), van = paper('Osprey', 'The van comes back clean and with a full tank.'), phone = paper('Larkspur', 'This plan renews automatically every month.'), pets = paper('Halo', 'One pelican may live in the lighthouse.');
  const all = new Folder([gym, van, phone, pets]);

  it('takes the parts that are close to the question, out of every file that has one, and leaves the rest here', () => {
    const r = all.find('Which of these renew on their own?', 12_000);
    assert.deepEqual(names(r.went), ['larkspur.pdf', 'tidewater.pdf']);
    assert.ok(r.text.includes('renews on its own for twelve months') && r.text.includes('renews automatically every month'));
    assert.ok(!/pelican|Osprey/.test(r.text) && r.text.length < 2_500, `${r.text.length} characters, with room for 12,000`);
    assert.deepEqual(names(all.find('May I keep a pelican?', 12_000).went), ['halo.pdf']);
  });

  it('puts a number over each file and no name, says how it begins, and marks what is left out', () => {
    const { text, went } = all.find('May I keep a pelican?', 12_000);
    assert.match(text, /^\[1\] begins: Terms of Halo\n\[\u2026\]\n/);
    assert.ok(text.endsWith('\n[\u2026]') && !text.includes('.pdf'));
    assert.deepEqual([went[0].n, went[0].whole], [1, false]);
    const short = new Folder([{ name: 'note.txt', text: 'The key is under the pelican.' }]).find('Where is the key?', 4_000);
    assert.deepEqual([short.text, short.went[0].whole, short.more], ['[1]\nThe key is under the pelican.', true, 0]);
  });

  it('keeps to the bytes it is given, whatever the files are written in, and counts the files there was no room for', () => {
    const many = new Folder(Array.from({ length: 60 }, (_, i) => paper(`Firm${i}`, `The plan renews every year. \u5951\u7ea6\u6bcf\u5e74\u7eed\u7ea6 "${i}"\t\\`)));
    for (const bytes of [900, 3_000, 12_000]) {
      const r = many.find('What renews every year?', bytes);
      assert.ok(size(r.text) <= bytes && r.went.length >= 1, `${size(r.text)} of ${bytes}`);
      assert.equal(r.went.length + r.more, 60);
    }
  });

  it('knows a file by its name, and the paper that is meant by what it says it is', () => {
    const lease = { name: 'scan_0042.pdf', text: LEASE }, shelf = new Folder([gym, van, lease, { name: 'rent-2026.csv', text: 'Paid to Hollin Gate, 1,000.00' }]);
    const pets = shelf.find('What does the lease say about pets?', 12_000);
    assert.deepEqual(names(pets.went), ['scan_0042.pdf']);
    assert.ok(pets.text.includes('one cat or one dog') && pets.text.length < 2_000);
    // With nothing else asked, it is all of that one.
    assert.ok(shelf.find('What does my lease say?', 12_000).went[0].whole);
    assert.equal(shelf.find('What is in rent 2026?', 12_000).went[0].name, 'rent-2026.csv');
  });

  it('counts a word and the ones that mean the same once, so a statement full of words for money is not close to all of them', () => {
    const bank = { name: 'bank.csv', text: `money pay payment fee fees charge charges price amount deposit penalty interest expense\n${'payment fee charge amount deposit\n'.repeat(40)}` };
    const offer = { name: 'offer.pdf', text: [...filler('Fenwick', 12), 'The signing payment is $8,000.', ...filler('Fenwick', 12)].join('\n\n') };
    assert.equal(new Folder([bank, offer]).find('How much is the signing payment?', 12_000).went[0].name, 'offer.pdf');
  });

  it('takes the beginning of every file when nothing in them is asked for by a word', () => {
    const r = all.find('What is in here?', 12_000);
    assert.deepEqual([r.heads, r.went.length], [true, 4]);
    assert.ok(['Tidewater', 'Osprey', 'Larkspur', 'Halo'].every((w) => r.text.includes(`Terms of ${w}`)) && size(r.text) <= 12_000);
    const few = all.find('What is in here?', 400);
    assert.ok(size(few.text) <= 400 && few.went.length + few.more === 4);
  });

  it('goes on from the question before, and a file keeps its number to the end of a conversation', () => {
    const numbers = new Map<number, number>(), one = all.find('May I keep a pelican?', 12_000, { numbers }), two = all.find('And how much does it cost?', 12_000, { numbers, before: 'Which of these renew on their own?' });
    assert.deepEqual(one.went.map((w) => [w.n, w.name]), [[1, 'halo.pdf']]);
    assert.deepEqual(names(two.went), ['larkspur.pdf', 'tidewater.pdf']);
    assert.deepEqual(two.went.map((w) => w.n).sort(), [2, 3]);
    assert.equal(all.find('The pelican again?', 12_000, { numbers }).went[0].n, 1);
  });

  it('searches two thousand long papers in the time it takes to press Enter', () => {
    const words = LEASE.split(/\s+/), text = (i: number) => Array.from({ length: 9 }, (_, k) => Array.from({ length: 90 }, (_, j) => words[(i * 31 + k * 17 + j * (1 + (i % 7))) % words.length]).join(' ')).join('.\n\n');
    const docs = Array.from({ length: 2_000 }, (_, i) => ({ name: `${i}.pdf`, text: text(i) }));
    const from = worked(), f = new Folder(docs), read = worked() - from;
    f.find('What do I owe, when is it due, and what happens when I am late?', 24_000);
    const found = worked() - from - read;
    // Beside a full test run this lands on a slow core, where the reading takes as many times longer as the search does.
    assert.ok(read < 12_000 && (found < 2_000 || found < read * 4), `${read} ms to read them, ${found} ms to find`);
  });
});

describe('the numbers in an answer', () => {
  const went = ['lease.pdf', 'offer.pdf', 'older/gym.pdf'].map((name, i): Went => ({ n: i + 1, name, doc: i, parts: [], at: [], whole: true }));

  it('are the files they stand for, side by side as one place, and stay when they stand for none', () => {
    assert.equal(sourcedText('It renews [1]. So does the gym [3][1], as [2, 3] say.', went), 'It renews (lease.pdf). So does the gym (older/gym.pdf, lease.pdf), as (offer.pdf, older/gym.pdf) say.');
    assert.equal(sourcedText('See [file 2] and (document 1), \u30103\u3011 too.', went), 'See (offer.pdf) and (lease.pdf), (older/gym.pdf) too.');
    for (const s of ['He pays (2) times.', 'Clause [9] is new.', 'A list[0] of [sic] things (1).', 'In [2026] it ends.']) assert.equal(sourcedText(s, went), s);
    const held = heldTo('It renews [1] on June 3 [2].\nThe gym (file 3) does too.\n[9] is nobody.\nThat is all\n[2]', went, [went[0]], (w) => `words of ${w.name}`);
    assert.equal(held.answer, 'It renews on June 3.\nThe gym does too.\n[9] is nobody.\nThat is all\n');
    assert.deepEqual(held.lines.map((l) => l.from.map((f) => f.slice(9))), [['lease.pdf', 'offer.pdf'], ['older/gym.pdf'], [], ['offer.pdf'], ['offer.pdf']]);
    assert.deepEqual(held.files, ['words of lease.pdf', 'words of offer.pdf', 'words of older/gym.pdf']);
    assert.deepEqual(sourced('Yes [1].', went).map((s) => ('text' in s ? s.text : s.from.map((w) => w.n))), ['Yes', [1], '.']);
  });

  it('are the same however the answer is cut on its way', () => {
    const said = 'Two renew: the lease [1], and the gym [3] [1]. (Not the offer.) It is [2, 3]; see [file 2]. An open [bracket stays, [9] too', whole = sourcedText(said, went);
    for (let n = 1; n < 12; n++) {
      const s = sourcing(() => went);
      let out = '';
      for (let i = 0; i < said.length; i += n) out += s.more(said.slice(i, i + n));
      assert.equal(out + s.end(), whole, `in pieces of ${n}`);
    }
    // What can't be a number any more is not waited with.
    assert.equal(sourcing(() => went).more('One [thing that goes on and on without ever closing the bracket it began with'), 'One [thing that goes on and on without ever closing the bracket it began with');
  });
});

describe('the papers in a folder', () => {
  it('are the ones people write, in the folders inside it too, each once, and nothing that is hidden or of another kind is opened', async () => {
    const dir = folder({ 'b.txt': 'The second one.', 'a.md': 'The first one.', 'older/2019/c.txt': 'The third one.', 'copy of b.txt': 'The second one.\n', '.env': 'KEY=1', 'older/.secret/d.txt': 'no', 'node_modules/e/README.md': 'no', 'id_rsa': 'no', 'photo.jpg': 'no', 'settings.json': '{}', 'empty.txt': '  \n', 'scan.pdf': '%PDF-1.4\nnothing in it' });
    writeFileSync(join(at, 'outside.txt'), 'Outside.');
    symlinkSync(join(at, 'outside.txt'), join(dir, 'link.txt'));
    const seen: number[] = [], p = await papersIn(dir, (n) => seen.push(n));
    assert.deepEqual(p.docs, [{ name: 'a.md', text: 'The first one.' }, { name: 'b.txt', text: 'The second one.' }, { name: 'older/2019/c.txt', text: 'The third one.' }]);
    assert.deepEqual([p.same, p.other, p.without.map((w) => w.split(' ')[0])], [1, 3, ['empty.txt', 'scan.pdf']]);
    assert.deepEqual([seen[0], seen.at(-1)], [0, 6]);
    assert.equal(readIn(p), '3 files, 9 words. Read and searched on this computer');
    assert.match(notIn(p)!, /^empty\.txt has no words in it, scan\.pdf .+\. 1 file with the same words as another\. 3 files of other kinds, not opened$/);
  });

  it('keep of a lab report and a hospital bill only what may ever leave', async () => {
    const samples = fileURLToPath(new URL('../../web/public/samples/', import.meta.url)), dir = folder({ 'note.txt': 'The doctor called about Imogen.' });
    for (const f of ['blood-results.pdf', 'hospital-bill.pdf']) writeFileSync(join(dir, f), readFileSync(join(samples, f)));
    const f = new Folder((await papersIn(dir)).docs.filter((d) => d.name !== 'note.txt'));
    for (const q of ['What did the doctor find?', 'Who is the patient, Imogen Ashdown or Rosalind Achterberg?', 'What is in here?', 'Where is Fennel Row, and Harrow Vale?', 'What is the account number?']) assert.doesNotMatch(f.find(q, 60_000).text, /Imogen|Ashdown|Rosalind|Achterberg|Fennel|Harrow|Wren/, q);
  });

  it('are not looked for where there are none, in a file, or in everything somebody has', async () => {
    await assert.rejects(papersIn(join(at, 'nowhere')), /^Error: --folder takes a folder, and there is none at /);
    await assert.rejects(papersIn(join(folder({ 'a.txt': 'x' }), 'a.txt')), /a\.txt is a file\. For one file: ask/);
    await assert.rejects(papersIn(folder({ 'a.jpg': 'x', 'b.zip': 'x' })), /there is nothing to read in .*and the 2 files there are of another kind/);
    await assert.rejects(papersIn(folder({ 'a.txt': ' ' })), /no file in .* has words to read: a\.txt has no words in it/);
    for (const all of [homedir(), '/']) await assert.rejects(papersIn(all), /is everything you have\. Name the folder the papers are in/);
  });

  it('say what goes along before it goes, and what found no room', () => {
    const papers = { docs: [{ name: 'a.txt', text: 'The lamp renews in May.' }, { name: 'b.txt', text: `${filler('Halo', 40).join('\n\n')}\n\nThe pump renews in June.` }], without: [], same: 0, other: 0 };
    const talk = about(papers, null);
    talk.picks('What renews?')(4_000);
    assert.match(sendsIn(talk.last()), /^parts of 2 of them, [\d,]+ words: (?:a\.txt, b\.txt|b\.txt, a\.txt)\. The names stay here, and so does the rest$/);
    assert.equal(moreIn(talk.last()), null);
    assert.equal(moreIn({ ...talk.last(), more: 1 }), '1 more file has something close to the question and did not fit. --each asks about every file on its own');
    assert.equal(notIn(papers), null);
  });

  it('go with stand-ins for the names in them, and the names of the files stand in the answer', () => {
    const kept = keeper(), talk = about({ docs: [{ name: 'Marlow.txt', text: 'Between Hollis & Wren Studio and Jordan Marlow, jordan@example.com.\nThe pelican belongs to Jordan Marlow.' }], without: [], same: 0, other: 0 }, kept);
    const text = talk.picks('Whose is the pelican?')(4_000);
    assert.doesNotMatch(text, /Jordan|Marlow|example\.com/);
    const as = kept.list().find((h) => h.show === 'Jordan Marlow')!.as, back = kept.back(), named = talk.named();
    assert.equal(named.more(back.more(`It is ${as}'s [1].`)) + named.more(back.end()) + named.end(), 'It is Jordan Marlow\'s (Marlow.txt).');
  });
});

describe('a name in one paper', () => {
  it('stays here when another paper of the folder says whose it is, in the parts and in the question', () => {
    const docs = [{ name: 'gym.txt', text: 'Marrow Street Gym\nThe pelican room is for Odalys Brennecke alone.' }, { name: 'lease.txt', text: 'Apartment lease\nTenant: Odalys Brennecke' }];
    const kept = keeper(), talk = about({ docs, without: [], same: 0, other: 0 }, kept), text = talk.picks('Who may use the pelican room?')(4_000);
    assert.match(text, /The pelican room is for Person A alone\./);
    assert.equal(kept.out('May Odalys Brennecke lend it?'), 'May Person A lend it?');
    assert.deepEqual(kept.list().map((h) => h.show), ['Odalys Brennecke']);
    const first = keeper();
    about({ docs, without: [], same: 0, other: 0 }, first);
    assert.equal(first.out('What may Odalys Brennecke use?'), 'What may Person A use?');
    const page = readFileSync(new URL('../../web/src/components/FolderBox.tsx', import.meta.url), 'utf8');
    assert.match(page, /alsoFound\(words, kept\.current\.seen, kept\.current\.hidden, who\)/, 'the page knows it too');
    assert.match(page, /if \(whose\.current\?\.docs !== papers\.docs\) whose\.current = \{ docs: papers\.docs, who: whoIn\(papers\.docs\.map\(\(d\) => d\.text\)\) \};/, 'and other papers are looked in again');
  });
});

describe('orrery ask --folder', () => {
  const open: Server[] = [];
  after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), tsx = import.meta.resolve('tsx');
  const run = (args: string[]) => new Promise<{ out: string; err: string; code: number | null }>((done) => {
    const p = spawn(process.execPath, ['--import', tsx, cli, 'ask', ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORRERY_HOME: join(at, 'home'), NO_COLOR: '1' } });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => done({ out, err: err.replace(/\n {12}(?=\S)/g, ' '), code }));
  });
  const router = async (answer: string) => {
    const seen: { role: string; content: string }[][] = [];
    const s = createServer((req, res) => {
      if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'muse', context_length: 32_000 }] }));
      let body = '';
      req.on('data', (d) => (body += d)).on('end', () => {
        seen.push((JSON.parse(body) as { messages: { role: string; content: string }[] }).messages);
        res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`${answer.match(/[\s\S]{1,3}/g)!.map((d) => `data: ${JSON.stringify({ choices: [{ delta: { content: d } }] })}\n\n`).join('')}${receiptFrame({ provider: 'x', node: 'Porch Node', model: 'muse', cost: '0.000100' } as never)}data: [DONE]\n\n`);
      });
    });
    open.push(s);
    await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
    return { seen, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}` };
  };
  const files = { 'gym.txt': 'Tidewater Gym\nThe membership renews on its own on March 3, 2027, for $480.00.', 'contracts/phone.txt': 'Larkspur Phone\nThe plan renews automatically on May 9, 2027, for $25.00.', 'recipes.txt': 'Pancakes\nTwo eggs, some flour and a pelican.' };

  it('sends parts under numbers, prints the files in their place, and looks the amounts and dates up in the files', async () => {
    const dir = folder(files), r = await router('Two of them: the gym on March 3, 2027 for $480.00 [2], and the phone on May 8, 2027 for $26.00 [1].');
    const got = await run(['--folder', dir, 'Which of these renew on their own?', '--router', r.url]);
    assert.equal(got.code, 0, got.err);
    const [system, user] = r.seen[0];
    assert.ok(system.role === 'system' && /each file under a number in brackets/.test(system.content));
    assert.match(user.content, /^Which of these renew on their own\?\n\n\[1\]\n/);
    assert.ok(user.content.includes('Tidewater Gym') && user.content.includes('Larkspur Phone'));
    assert.doesNotMatch(JSON.stringify(r.seen), /pelican|Pancakes|gym\.txt|phone\.txt|recipes|contracts/, 'neither the rest nor a name');
    const first = /\[1\]\nTidewater/.test(user.content) ? ['contracts/phone.txt', 'gym.txt'] : ['gym.txt', 'contracts/phone.txt'];
    assert.equal(got.out, `Two of them: the gym on March 3, 2027 for $480.00 (${first[0]}), and the phone on May 8, 2027 for $26.00 (${first[1]}).\n`);
    assert.match(got.err, /folder\s+3 files, \d+ words\. Read and searched on this computer/);
    assert.match(got.err, /sends\s+2 of them, \d+ words: .*gym\.txt.*\. The names stay here, and so does the rest/);
    assert.match(got.err, /amounts\s+.*\$26\.00/);
    assert.match(got.err, /dates\s+.*May 8, 2027/);
    assert.doesNotMatch(got.err, /amounts\s+.*\$480\.00 is not/);
  });

  it('gives a program the files that went, and with --look nothing leaves', async () => {
    const dir = folder(files), r = await router('The gym [1].');
    const got = await run(['--folder', dir, 'Which membership renews?', '--router', r.url, '--json']), j = JSON.parse(got.out) as { answer: string; read: number; sent: { file: string; whole: boolean }[] };
    assert.deepEqual([j.answer, j.read, j.sent[0].file, j.sent[0].whole], ['The gym (gym.txt).', 3, 'gym.txt', true]);
    const look = await run(['--look', '--folder', dir, 'Which membership renews?', '--router', r.url]);
    assert.deepEqual([look.code, r.seen.length], [0, 1], look.err);
    assert.match(look.out, /^Which membership renews\?\n\n\[1\]\nTidewater Gym/);
    assert.match(look.err, /\[1\]  gym\.txt[\s\S]*Nothing was sent\. 3 files/);
  });

  it('says what is missing, and what does not go together', async () => {
    const dir = folder(files);
    for (const [args, why] of [[['--folder'], /--folder takes the folder with the papers in it/], [['--folder', dir], /what do you want to know\?/], [['--folder', dir, '--look'], /what do you want to know\?/], [['--folder', dir, '--was', 'x', 'q'], /--was does not go with --folder/], [['--each', dir, '--folder', dir, 'q'], /--folder does not go with --each/], [['--folder', join(dir, 'nope'), 'q'], /there is none at/]] as const) {
      const got = await run([...args]);
      assert.equal(got.code, 1, args.join(' '));
      assert.match(got.err, why);
    }
  });
});

describe('the page and the command', () => {
  it('search alike, and the page keeps the files in the browser', () => {
    const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const f of ['folder.ts', 'closest.ts', 'due.ts']) assert.equal(read(`../../web/src/lib/${f}`), read(`../src/${f}`), f);
    for (const f of ['../src/folder.ts', '../src/due.ts', '../../web/src/components/Ahead.tsx']) assert.doesNotMatch(read(f), /fetch|localStorage|sessionStorage|sendBeacon/, f);
  });
});

describe('the dates in an answer about several contracts', () => {
  const GYM = 'Your membership began on March 3, 2026 for twelve months. It renews for twelve more unless we have your cancellation in writing at least thirty days before the twelve months are over.';
  const RENT = 'The policy began on September 1, 2026 and runs for a year. It continues for another year each time unless you end it at least sixty days before the year is over. A claim is paid within 21 days.';
  // Fifteen more, each with a beginning and three lengths of time: together they come to nearly every day there is.
  const REST = Array.from({ length: 15 }, (_, i) => `Plan ${i} began on ${['January', 'April', 'June', 'October', 'December'][i % 5]} ${3 + i}, 2026 for ${['six', 'twelve', 'eighteen'][i % 3]} months. Tell us ${10 + i} days before it ends, and within ${40 + 3 * i} days after a change. Bills are due in ${12 + 2 * i} days.`);
  const files = [GYM, RENT, ...REST], went = files.map((_, i): Went => ({ n: i + 1, name: `${i}.pdf`, doc: i, parts: [], at: [], whole: true })), of = (answer: string) => { const h = heldTo(answer, went, went, (w) => files[w.doc]); return lookUpDaysOf(h.lines, h.files, 'Which renew, and by when do I have to say no?')!.days; };
  const is = (answer: string) => of(answer).map((d) => (d.is && typeof d.is === 'object' ? ('way' in d.is ? d.is.way : d.is.off) : d.is));

  it('counts each one from the file its line names', () => {
    assert.deepEqual(is('- The gym is over on March 3, 2027, so write by February 1, 2027 [1].\n- The insurance runs until August 31, 2027. Say no by July 2, 2027 [2].'), ['12 months after March 3, 2026', '30 days before March 3, 2027', 'the last day of 1 year from September 1, 2026', '60 days before August 31, 2027'].map((x) => x));
    assert.deepEqual(is('**Gym [1]**\n- Over on March 3, 2027\n\n**Insurance [2]**\n- Began on September 1, 2026'), ['12 months after March 3, 2026', null]);
  });

  it('says so when the file it names does not come to it, whatever the others do', () => {
    const wrong = is('- Tell the gym by January 12, 2027 [1].\n- Tell the insurer by August 2, 2027 [2].');
    assert.deepEqual(wrong, ['unknown', 'unknown']);
    let slipped = 0;
    for (let d = 0; d < 300; d++) { const t = new Date(Date.UTC(2027, 0, 1 + d)), say = `${t.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })} ${t.getUTCDate()}, 2027`; if (is(`Tell the gym by ${say} [1].`)[0] !== 'unknown') slipped++; }
    assert.ok(slipped <= 12, `${slipped} of 300`);
  });

  it('finds a day that simply stands in another file, and counts from none of them for a line that names none', () => {
    assert.deepEqual(is('The first began on March 3, 2026 [2].'), [null]);
    assert.deepEqual(is('All of it is over by May 5, 2027. The one from March 3, 2026 goes first.'), ['unknown', null]);
    assert.equal(lookUpDaysOf([{ text: 'No day at all.', from: [GYM] }], [GYM], ''), null);
  });
});

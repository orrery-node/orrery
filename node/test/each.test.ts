import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { asksFor, cellsIn, columnsIn, csvLine, csvRows, eachLine, filesIn, inTurn, notThere, Sheet, stands } from '../src/each.ts';
import { PLAIN } from '../src/provider/window.ts';
import { receiptFrame } from '../src/router/streamreceipt.ts';

const at = mkdtempSync(join(tmpdir(), 'orrery-each-'));
after(() => rmSync(at, { recursive: true, force: true }));
let made = 0;
const folder = (files: Record<string, string>) => {
  const dir = join(at, `f${++made}`);
  mkdirSync(dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
};

describe('one question for every file in a folder', () => {
  it('takes the files of that folder in the order people count, and says why when there are none', () => {
    const dir = folder({ 'invoice 10.txt': 'x', 'invoice 2.txt': 'x', '.hidden': 'x', 'table.csv': 'x' });
    mkdirSync(join(dir, 'older'));
    assert.deepEqual(filesIn(dir, join(dir, 'table.csv')), ['invoice 2.txt', 'invoice 10.txt']);
    assert.throws(() => filesIn(join(dir, 'table.csv')), /takes a folder, and .*table\.csv is a file\. Put the files you mean in a folder/);
    assert.throws(() => filesIn(join(dir, 'nowhere')), /there is none at/);
    assert.throws(() => filesIn(folder({})), /there are no files in/);
    assert.throws(() => filesIn(folder(Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`${i}.txt`, 'x'])))), /has 501 files in it, and up to 500/);
  });

  it('takes the columns as they are typed, and none that the table has already', () => {
    assert.deepEqual(columnsIn('vendor,  invoice   date ,total'), ['vendor', 'invoice date', 'total']);
    for (const [typed, why] of [[undefined, /--columns names what to look for/], ['--out', /--columns names what to look for/], [' , ', /--columns names what to look for/], ['total, Total', /names Total twice/], ['File, total', /a column called File already/], ['!!, total', /!! cannot be a column/], [Array.from({ length: 13 }, (_, i) => `c${i}`).join(','), /up to 12 columns, and --columns names 13/]] as const) assert.throws(() => columnsIn(typed), why);
    assert.equal(asksFor('What does it want from me?', null), 'What does it want from me?');
    assert.match(asksFor('', ['the "due" date']), /^Read the file and reply with one JSON object and nothing else\. Its keys are exactly these: "the \\"due\\" date"\./);
    assert.match(asksFor('Amounts in dollars.', ['total']), /^Amounts in dollars\.\n\nRead the file/);
  });

  it('finds the row in an answer, however much stands around it', () => {
    const c = ['vendor', 'due date', 'total'];
    assert.deepEqual(cellsIn('{"vendor":"Kestrel Labs","due date":"2026-12-04","total":1204.5}', c), ['Kestrel Labs', '2026-12-04', '1204.5']);
    assert.deepEqual(cellsIn('Sure!\n```json\n{ "Vendor": "Kestrel \\"K\\" Labs}", "due_date": null, "TOTAL": ["$5", "$6"] }\n```\nAnything else?', c), ['Kestrel "K" Labs}', '', '$5; $6']);
    assert.deepEqual(cellsIn('First {"vendor":"a draft"} and then {"vendor":"Halo","total":"n/a","paid":true}', c), ['Halo', '', '']);
    assert.deepEqual(cellsIn('{"rows":1} {broken', c), null);
    assert.deepEqual(cellsIn('The vendor is Kestrel.', c), null);
    assert.deepEqual(cellsIn('{"vendor":"two\\nlines\\u0007  of it","total":false}', c), ['two lines of it', '', 'no']);
  });

  it('looks every number and date up in the file, in whichever way the file writes it', () => {
    const text = 'Invoice INV-0042 of December 4, 2026\nDue 3.1.2027, or 05/02/27\nSubtotal 1,204.50\nTax\t96.36\nTotal: $1,300.86 for 12 hours, 25 000 km and 1.234,56 \u20ac';
    for (const v of ['2026-12-04', '2027-01-03', '2027-05-02', '2027-02-05', 'INV-0042', 'inv 0042', '$1,300.86', '1300.86', '1300.860', '12 hours', '25000', '1234.56', 'Kestrel', '']) assert.equal(stands(v, text), true, v);
    for (const v of ['2026-12-05', '2027-03-02', 'INV-0043', '1300.68', '$1,301', '13 hours', '96']) assert.equal(stands(v, text), false, v);
    assert.deepEqual(notThere(['Kestrel', '2026-12-09', '1300.86'], ['vendor', 'date', 'total'], text), ['date']);
    for (const [said, wrote] of [['2026-03-09', '9 March 2026'], ['2026-03-09', '9th of March, 2026'], ['2026-03-09', 'Mar. 9 2026'], ['2026-03-09', '2026/3/9'], ['2026-03-09', '20260309'], ['2026-03-09', '09-Mar-26'], ['2026-09-30', 'Sept 30, 2026']]) assert.equal(stands(said, `Dated ${wrote}.`), true, wrote);
    assert.equal(stands('2026-13-40', 'Dated 2026.'), false);
  });

  it('writes a table a spreadsheet opens, where nothing out of a file runs as a formula', () => {
    const cells = ['a.pdf', '=HYPERLINK("http://x","pay")', '+1 555 0100', '-12.50', '-$3', '@me', 'two, "three"', '- see note'];
    assert.equal(csvLine(cells), 'a.pdf,"\'=HYPERLINK(""http://x"",""pay"")",\'+1 555 0100,-12.50,-$3,\'@me,"two, ""three""",\'- see note');
    assert.deepEqual(csvRows(`${csvLine(cells)}\n`), [cells]);
    assert.deepEqual(csvRows('a,"b\nc"\r\nd,e\nf,cut o'), [['a', 'b\nc'], ['d', 'e']], 'a row that was cut off is asked about again');
  });

  it('goes on with a table that is there, and leaves any other file alone', () => {
    const path = join(folder({}), 'out.csv'), head = ['file', 'total', 'check'], s = new Sheet(path, head);
    s.add(['b.txt', '2', '']); s.add(['a.txt', '1', '']);
    writeFileSync(path, `${readFileSync(path, 'utf8')}c.txt,"cut o`);
    const again = new Sheet(path, head);
    assert.deepEqual([again.has('a.txt'), again.has('c.txt'), again.size], [true, false, 2]);
    again.add(['c.txt', '3', 'total']);
    again.save(['a.txt', 'b.txt', 'c.txt']);
    assert.equal(readFileSync(path, 'utf8'), 'file,total,check\na.txt,1,\nb.txt,2,\nc.txt,3,total\n');
    writeFileSync(path, 'my,own,notes\n1,2,3\n');
    assert.throws(() => new Sheet(path, head), /is there already and has other columns\. Name another file with --out/);
    assert.equal(readFileSync(path, 'utf8'), 'my,own,notes\n1,2,3\n');
  });

  it('asks a few at once, goes past one that fails, and stops when the same goes wrong three times in a row', async () => {
    const files = Array.from({ length: 12 }, (_, i) => `${i}`);
    let most = 0, now = 0;
    const missed: string[] = [], done: string[] = [];
    const one = async (f: string) => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 2)); now--; if (f === '3') throw new Error('only this one'); done.push(f); };
    assert.equal(await inTurn(files, 4, one, (f) => void missed.push(f)), null);
    assert.deepEqual([most, missed, done.length], [4, ['3'], 11]);
    const asked: string[] = [];
    assert.equal(await inTurn(files, 1, async (f) => { asked.push(f); throw new Error('the same'); }, () => undefined), 'the same');
    assert.equal(asked.length, 3);
    asked.length = 0;
    assert.equal(await inTurn(files, 1, async (f) => { asked.push(f); throw new Error('no more today'); }, () => undefined, (e) => (/today/.test(e.message) ? 'every file' : 'who knows')), 'no more today');
    assert.equal(asked.length, 1);
    // One long file after another says nothing about the short ones behind them.
    asked.length = 0;
    assert.equal(await inTurn(files, 1, async (f) => { asked.push(f); if (Number(f) < 6) throw new Error('too long'); }, () => undefined, () => 'this file'), null);
    assert.equal(asked.length, 12);
  });

  it('shows a file on one line, however long its name and its cells are', () => {
    const l = eachLine('3 of 41', 'a very long name of an invoice from december.pdf', ['Kestrel Labs', '', 'x'.repeat(200)], 100, PLAIN);
    assert.equal(l.length <= 100 && l.startsWith('  3 of 41    a very long name o\u2026ember.pdf') && l.includes('Kestrel Labs  \u00b7  \u2013  \u00b7  xxx') && l.endsWith('\u2026'), true, l);
    assert.equal(eachLine('1 of 2', 'a.txt', ['$1,204.50'], 80, PLAIN, 6), '  1 of 2     a.txt   $1,204.50');
  });
});

describe('orrery ask --each', () => {
  const open: Server[] = [];
  after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), tsx = import.meta.resolve('tsx');
  const run = (args: string[], more: Record<string, string> = {}) => new Promise<{ out: string; err: string; code: number | null }>((done) => {
    const p = spawn(process.execPath, ['--import', tsx, cli, 'ask', ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORRERY_HOME: join(at, 'home'), NO_COLOR: '1', ...more } });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    // A long line goes on under its own words. Read here as one.
    p.on('close', (code) => done({ out, err: err.replace(/\n {12}(?=\S)/g, ' '), code }));
  });
  /** A router on this computer: a model that reads what is in front of it, on two nodes in turn. */
  const router = async (answers: (asked: string, n: number) => string | number) => {
    const seen: { asked: string; system: string; headers: Record<string, unknown>; model: string }[] = [];
    const s = createServer((req, res) => {
      if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'muse', context_length: 32_000 }] }));
      let body = '';
      req.on('data', (d) => (body += d)).on('end', () => {
        const j = JSON.parse(body) as { model: string; messages: { role: string; content: string }[] }, asked = j.messages.at(-1)!.content;
        seen.push({ asked, system: j.messages.length > 1 ? j.messages[0].content : '', headers: req.headers, model: j.model });
        const a = answers(asked, seen.length);
        if (typeof a === 'number') return void res.writeHead(a, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: 'the budget for this job is spent' } }));
        res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`data: ${JSON.stringify({ choices: [{ delta: { content: a } }] })}\n\n${receiptFrame({ provider: 'x', node: seen.length % 2 ? 'Porch Node' : 'Attic Node', model: 'muse', cost: '0.000100' } as never)}data: [DONE]\n\n`);
      });
    });
    open.push(s);
    await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
    return { seen, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}` };
  };
  const invoice = (who: string, total: string, day: string) => `${who}\nInvoice of ${day}\nTotal due: ${total}\n`;
  const reads = (asked: string) => { const [, who, day, total] = /The file:\n(.*)\nInvoice of (.*)\nTotal due: (.*)/.exec(asked)!; return JSON.stringify({ vendor: who, date: new Date(`${day} UTC`).toISOString().slice(0, 10), total }); };

  it('asks about each file on its own, writes the table, and says which number is not in its file', async () => {
    const dir = folder({ '1.txt': invoice('Kestrel Labs', '$1,204.50', 'December 4, 2026'), '2.txt': invoice('Halo Paper', '$88.00', 'November 30, 2026'), '10.txt': invoice('=cmd()', '$7.10', 'October 1, 2026'), 'photo.jpg': '\u0000\u0001\u0002\ufffd' }), out = join(at, 'invoices.csv');
    const r = await router((asked) => (asked.includes('Halo') ? reads(asked).replace('$88.00', '$880.00') : reads(asked)));
    const got = await run(['--each', dir, '--columns', 'vendor, date, total', '--out', out, '--router', r.url, '--budget', '0.05']);
    assert.equal(got.code, 0, got.err);
    assert.equal(readFileSync(out, 'utf8'), 'file,vendor,date,total,check\n1.txt,Kestrel Labs,2026-12-04,"$1,204.50",\n2.txt,Halo Paper,2026-11-30,$880.00,total\n10.txt,\'=cmd(),2026-10-01,$7.10,\n');
    assert.equal(got.out, '');
    assert.equal(r.seen.length, 3);
    for (const [who, others] of [['Kestrel', /Halo|cmd/], ['Halo', /Kestrel|cmd/]] as const) assert.doesNotMatch(r.seen.find((x) => x.asked.includes(who))!.asked, others, 'no file goes along with another');
    assert.ok(r.seen.every((x) => !x.asked.includes('.txt') && x.headers['x-orrery-task-budget'] === '0.05' && /^each-[0-9a-f]{8}$/.test(String(x.headers['x-orrery-task'])) && x.headers['x-orrery-task'] === r.seen[0].headers['x-orrery-task']));
    assert.match(got.err, /files\s+4\. Each is sealed and asked about on its own/);
    assert.match(got.err, /paid\s+\$0\.000300 from your wallet, to 2 computers\. None of them read more than 2 of the 3/);
    assert.match(got.err, /look at\s+2\.txt: total\. What it says there is not in the file/);
    assert.match(got.err, /left out\s+photo\.jpg is not a text file/);
    // Once more, with one file more: only that one is asked about.
    writeFileSync(join(dir, '3.txt'), invoice('Fennel Row', '$3.00', 'December 9, 2026'));
    const more = await run(['--each', dir, '--columns', 'vendor, date, total', '--out', out, '--router', r.url]);
    assert.deepEqual([more.code, r.seen.length, readFileSync(out, 'utf8').split('\n').map((l) => l.split(',')[0])], [0, 4, ['file', '1.txt', '2.txt', '3.txt', '10.txt', '']]);
    assert.match(more.err, /files\s+5, and .*invoices\.csv has 3 of them already/);
  });

  it('keeps the names here, puts them back into the table, and hands it to a pipe', async () => {
    const dir = folder({ 'a.txt': 'Dear Tomasz Nowak,\nyou owe Kestrel Labs Inc. $40 by 9 March 2026.\nGrace Holloway, grace@kestrel.example\n' });
    const r = await router((asked) => { assert.doesNotMatch(asked, /Tomasz|Nowak|Kestrel|Grace|Holloway/); return `{"who owes":"${/Dear (Person \w)/.exec(asked)![1]}","amount":"$40"}`; });
    const got = await run(['--each', dir, '--columns', 'who owes, amount', '--keep-names', '--router', r.url]);
    assert.deepEqual([got.code, got.out], [0, 'file,who owes,amount,check\na.txt,Tomasz Nowak,$40,\n'], got.err);
    assert.match(r.seen[0].system, /Person A/);
    assert.match(got.err, /kept here\s+\d names and numbers\. The nodes read stand-ins/);
    const json = await run(['--each', dir, '--json', '--router', (await router(() => 'He owes money.')).url, 'What is it about?']);
    assert.deepEqual([JSON.parse(json.out), json.err], [{ file: 'a.txt', answer: 'He owes money.', model: 'muse', node: 'Porch Node', cost: '0.000100' }, '']);
  });

  it('asks once more when the columns do not come, and stops when nothing better will', async () => {
    const files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${i}.txt`, invoice('Halo', `$${i}.00`, 'December 4, 2026')])), dir = folder(files), out = join(at, 'stops.csv');
    const beside = await router((asked, n) => (n === 1 ? 'What a nice invoice.' : reads(asked)));
    const once = await run(['--each', folder({ 'a.txt': files['1.txt'] }), '--columns', 'vendor, total', '--router', beside.url]);
    assert.deepEqual([once.code, beside.seen.length, once.out.split('\n')[1]], [0, 2, 'a.txt,Halo,$1.00,'], once.err);
    const spent = await router((asked, n) => (n > 4 ? 402 : reads(asked)));
    const r = await run(['--each', dir, '--columns', 'vendor, total', '--out', out, '--router', spent.url]);
    assert.equal(r.code, 1);
    assert.match(r.err, /stopped after 4 of 12: the budget for this job is spent\. The same command goes on where this ended/);
    assert.equal(readFileSync(out, 'utf8').trim().split('\n').length, 5);
    assert.ok(spent.seen.length <= 8, String(spent.seen.length));
  });

  it('says what is missing before anything is sent', async () => {
    const dir = folder({ 'a.txt': 'x' }), r = await router(() => 'x');
    for (const [args, why] of [
      [['--each', dir], /what do you want to know about each file\?/], [['--each'], /--each takes the folder with the files in it/], [['--each', dir, '--look', 'x'], /--look does not go with --each/],
      [['--each', dir, '--budget', 'lots', 'What?'], /--budget takes the most all of it may cost/], [['--columns', 'a, b'], /--columns goes with --each and a folder/], [['--each', dir, '--holder', 'k.json', 'What?'], /--holder goes with --paid-by/],
      [['--each', dir, '--out', '--json', 'What?'], /--out takes the name of the table/],
    ] as const) {
      const got = await run([...args, '--router', r.url]);
      assert.deepEqual([got.code, why.test(got.err)], [1, true], got.err);
    }
    assert.equal(r.seen.length, 0);
  });
});

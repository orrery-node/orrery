import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { size } from '../src/closest.ts';
import { FOLDER_NOTE } from '../src/folder.ts';
import { dayWritten, todayNo } from '../src/due.ts';
import { ROUTER_PARTS, SITE_PARTS } from '../src/folders.ts';
import { agentKeeper } from '../src/kept.ts';
import { aboutThis, handle, toolsFor, type McpOptions } from '../src/mcp.ts';
import { NotRead, papersIn, Shelf } from '../src/shelf.ts';

// `ask` with "folder": an agent asks about everything in the folder it was given and learns the answer, with the names of the
// files it is from, and nothing else of what is in there.
const at = mkdtempSync(join(tmpdir(), 'orrery-mcp-folder-'));
after(() => rmSync(at, { recursive: true, force: true }));
let made = 0;
const folder = (files: Record<string, string>) => {
  const dir = join(at, `f${++made}`);
  mkdirSync(dir);
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
  return dir;
};
const filler = (who: string, n = 20) => Array.from({ length: n }, (_, i) => `${i + 1}. ${who} keeps the lamps on level ${i + 1} clean, and paints the railing beside them in the colour that was agreed for that level, every second spring.`);
const paper = (who: string, clause: string) => [`Terms of ${who}`, ...filler(who), `21. ${clause}`, ...filler(who)].join('\n\n');
const HOUSE = {
  'gym/tidewater.txt': paper('Tidewater', 'The membership renews on its own for twelve months unless it is cancelled in writing by May 2, 2028.'),
  'phone/larkspur.txt': paper('Larkspur', 'This plan renews automatically every month at $38.00.'),
  'van.txt': paper('Osprey', 'The van comes back clean and with a full tank.'),
  'pets.txt': paper('Halo', 'Pelicans are kept on the lead.'),
  '.env': 'TOKEN=renews-secret',
};

type Asked = { model?: string; messages: { role: string; content: string }[] };
type Said = { content: { text: string }[]; isError?: boolean };
/** An agent at a server in front of a site or of a router, which answers with `says`, and what that one was sent. */
function agentAt(home: string, says: (asked: Asked, n: number) => string | Response, more: McpOptions = { paidBy: 'pays.example' }) {
  const sent: Asked[] = [], opts = { shelf: new Shelf(home), ...more };
  const net = async (url: string, init?: { body?: string }) => {
    if (!url.endsWith('/v1/chat/completions')) return Response.json({}, { status: 404 });
    const asked = JSON.parse(init!.body!) as Asked, said = says(asked, sent.push(asked));
    return typeof said === 'string' ? Response.json({ model: 'muse', choices: [{ message: { content: said }, finish_reason: 'stop' }] }, { headers: { 'x-orrery-provider-name': 'Attic Mac', 'x-orrery-cost': '0.000483' } }) : said;
  };
  const ask = async (args: Record<string, unknown>) => {
    const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'muse', ...args } } }, 'http://r.example', net as never, '9', null, opts))!.result as Said;
    return { text: r.content[0].text, wrong: r.isError === true };
  };
  return { sent, ask, opts };
}
const under = (asked: Asked) => asked.messages.at(-1)!.content;
const numberOf = (asked: Asked, who: string) => new RegExp(`\\[(\\d+)\\](?: begins:)?\\sTerms of ${who}`).exec(under(asked))![1];
const both: [string, McpOptions][] = [['a site that pays', { paidBy: 'pays.example' }], ['your own router', {}]];

describe('an agent that asks about a whole folder', () => {
  for (const [where, more] of both) {
    it(`gets one answer out of all the files, with their names in it, and shows the model neither a name nor the rest: ${where}`, async () => {
      const a = agentAt(folder(HOUSE), (q) => `Two of them.\n- Tidewater does, cancel by May 2, 2028 [${numberOf(q, 'Tidewater')}]\n- Larkspur does, at $38.00 [${numberOf(q, 'Larkspur')}]`, more);
      const r = await a.ask({ prompt: 'Which of these renew on their own?', folder: '.' }), q = under(a.sent[0]);
      assert.equal(a.sent.length, 1);
      assert.ok(q.startsWith('Which of these renew on their own?\n\n[') && q.includes('renews on its own for twelve months') && q.includes('renews automatically every month'));
      assert.doesNotMatch(q, /\.txt|gym|phone|Osprey|Halo|Pelican|TOKEN|renews-secret/);
      assert.equal(a.sent[0].messages[0].role, 'system');
      assert.ok(a.sent[0].messages[0].content.includes(FOLDER_NOTE));
      assert.match(r.text, /^Two of them\.\n- Tidewater does, cancel by May 2, 2028 \(gym\/tidewater\.txt\)\n- Larkspur does, at \$38\.00 \(phone\/larkspur\.txt\)\n/);
      assert.match(r.text, /\n\u2014 this computer read and searched 4 files, [\d,]+ words, and sent parts of 2 of them, \d+ words: gym\/tidewater\.txt, phone\/larkspur\.txt\. The model that answered read numbers in place of their names, and nothing of the rest\n?/);
      assert.doesNotMatch(r.text, /railing|Pelicans|full tank/, 'the agent has the answer, and none of what is in the files');
      assert.equal(r.wrong, false);
    });
  }

  it('takes the names it reads back in "files", so that it can go on with one of them', async () => {
    const a = agentAt(folder(HOUSE), (q, n) => (n === 1 ? `Larkspur [${numberOf(q, 'Larkspur')}]` : 'Every month.')), name = /\((.+?)\)/.exec((await a.ask({ prompt: 'Which plan renews automatically?', folder: 'phone' })).text)![1];
    assert.equal(name, 'phone/larkspur.txt');
    assert.equal((await a.ask({ prompt: 'How often?', files: [name] })).wrong, false);
    assert.ok(under(a.sent[1]).includes('This plan renews automatically every month'));
  });

  it('looks up what the answer says in the files each line of it is from', async () => {
    const home = folder({ 'a.txt': 'Terms of Alder\n\n1. The term ends on January 31, 2028. Say no sixty days before it ends.', 'b.txt': 'Terms of Birch\n\n1. The term ends on June 30, 2028. Say no ninety days before it ends.', 'c.txt': 'Terms of Cedar\n\n1. The term ends on March 31, 2028. Say no thirty days before it ends, or pay $1,200.00.' });
    const a = agentAt(home, (q) => `- Alder: by December 2, 2027 [${numberOf(q, 'Alder')}]\n- Birch: by May 30, 2028 [${numberOf(q, 'Birch')}]\n- Cedar: "Say no thirty days before it ends, or pay $1,300.00" [${numberOf(q, 'Cedar')}]`), r = await a.ask({ prompt: 'By when do I say no before the term ends?', folder: '.' });
    assert.match(r.text, /\n\u2014 [^\n]*December 2, 2027 is 60 days before January 31, 2028/);
    assert.match(r.text, /May 30, 2028[^\n]*(?:is not|isn\u2019t|could not|and not)/, 'thirty days are what another file says');
    assert.match(r.text, /\$1,300(?:\.00)? could not be found or worked out/);
    assert.match(r.text, /quote[^\n]*word for word[^\n]*there it says \u201cSay no thirty days before it ends, or pay \$1,200\.00\u201d/);
  });

  it('keeps every name here with --keep-names, those of the files too, and shows the agent stand-ins', async () => {
    const letter = (who: string, sum: string) => `Dear ${who},\nYou owe Kestrel Labs Inc. ${sum} because you left before March.\nSigned, Tomasz Nowak\n`;
    const home = folder({ 'Raman-letter.txt': letter('Priya Raman', '$8,000'), 'old/Osei-letter.txt': letter('Kwame Osei', '$2,500'), 'old/Lindqvist-photo.jpg': 'x' });
    const REAL = /Priya|Raman|Kwame|Osei|Kestrel|Tomasz|Nowak|Lindqvist/;
    for (const [, more] of both) {
      const a = agentAt(home, (q) => `${/Dear (.+?),\nYou owe .+? \$8,000/.exec(under(q))![1]} owes the most, $8,000 [${/\[(\d)\]\nDear .+\nYou owe .+? \$8,000/.exec(under(q))![1]}]`, { ...more, kept: agentKeeper() });
      const r = await a.ask({ prompt: 'Who owes more to Kestrel Labs Inc., the one in Raman-letter.txt or in old/Osei-letter.txt? Leave Lindqvist-photo.jpg out.', folder: '.' }), out = JSON.stringify(a.sent);
      assert.doesNotMatch(out, REAL);
      assert.match(under(a.sent[0]), /^Who owes more to Company [A-Z], the one in \[\d\] or in \[\d\]\? Leave another file out\.\n/);
      assert.match(r.text, /^Person [A-Z] owes the most, \$8,000 \(Raman-letter\.txt\)\n/);
      assert.doesNotMatch(r.text.replace(/[\w/]+-letter\.txt/g, ''), REAL);
      assert.match(r.text, /\n\u2014 kept on this computer: /);
    }
  });

  it('sends what a site has room for, and says how many files there was none for', async () => {
    const home = folder(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`firm${i}.txt`, paper(`Firm${i}`, `The plan of Firm${i} renews every year on its own, and the price goes up with it by as much as the index of that year.`)])));
    const small = agentAt(home, (q) => { const long = size(under(q)); return long > 3_000 ? Response.json({ error: { message: 'too long' } }, { status: 413, headers: { 'x-orrery-over': String(long - 3_000) } }) : 'All of them.'; });
    const r = await small.ask({ prompt: 'Which plans renew every year?', folder: '.' });
    assert.equal(r.wrong, false);
    assert.ok(size(under(small.sent[0])) <= SITE_PARTS + 200 && size(under(small.sent.at(-1)!)) <= 3_000 && small.sent.length <= 3, `${small.sent.length} looks`);
    const n = [...under(small.sent.at(-1)!).matchAll(/^\[\d+\]/gm)].length;
    assert.match(r.text, new RegExp(`\\n\u2014 ${60 - n} more files have something close to the question and did not fit\\. A narrower question reaches them, or a folder inside this one`));
    const own = agentAt(home, () => 'All of them.', {});
    await own.ask({ prompt: 'Which plans renew every year?', folder: '.' });
    assert.ok(size(under(own.sent[0])) > SITE_PARTS && size(under(own.sent[0])) <= ROUTER_PARTS + 200);
  });

  it('sends the beginnings when the question names nothing to look for, and says so', async () => {
    const a = agentAt(folder(HOUSE), () => 'Terms.'), r = await a.ask({ prompt: 'What is in here?', folder: '.' });
    assert.match(r.text, /and sent the beginning of all of them, [^\n]+ and nothing of the rest\n\u2014 no part of a file is close to what was asked, so beginnings went\. /);
  });

  it('sends of a lab report its results alone, however the question goes', async () => {
    const lab = ['FENNEL ROW DIAGNOSTICS', 'Patient: Imogen Ashdown  DOB 04/11/1986', 'Test  Result  Units  Reference range', 'Ferritin 9 ng/mL 15-150', 'Hemoglobin 11.2 g/dL 12.0-15.5', 'TSH 2.1 mIU/L 0.4-4.5', 'Glucose 88 mg/dL 70-99', 'Imogen lives on Tarrow Street.'].join('\n');
    const a = agentAt(folder({ 'ashdown.txt': lab, 'van.txt': HOUSE['van.txt'] }), () => 'Ferritin.');
    for (const prompt of ['Which result is low, ferritin or hemoglobin?', 'Who lives on Tarrow Street?', 'What is in here?']) await a.ask({ prompt, folder: '.' });
    assert.ok(a.sent.some((q) => /Ferritin/.test(under(q))));
    for (const q of a.sent) assert.doesNotMatch(under(q).split('\n\n').slice(1).join('\n\n'), /Imogen|Ashdown|Tarrow|1986|FENNEL/i);
  });

  it('reads no folder but its own, and sends nothing when there is none to read', async () => {
    const home = folder({ ...HOUSE, '.keys/a.txt': 'secret' }), a = agentAt(home, () => 'ok'), else_ = folder({ 'x.txt': 'elsewhere' });
    symlinkSync(else_, join(home, 'away'));
    for (const f of ['..', '../f1', '/', at, 'nowhere', '.keys', 'away', 'gym/tidewater.txt']) {
      const r = await a.ask({ prompt: 'What renews?', folder: f });
      assert.deepEqual([r.wrong, r.text], [true, `there is no folder ${f} in the folder this server was given. "." is all of it. Nothing was sent`]);
    }
    assert.match((await a.ask({ prompt: 'What renews?', folder: 7 })).text, /^folder takes the name of a folder/);
    mkdirSync(join(home, 'empty'));
    const none = await a.ask({ prompt: 'What renews?', folder: 'empty' });
    assert.deepEqual([none.wrong, none.text], [true, 'there is nothing to read in empty. PDF, Word, email, text and CSV files are read. Nothing was sent']);
    assert.equal(a.sent.length, 0);
    assert.equal((await a.ask({ prompt: 'What renews?', folder: home })).wrong, false, 'its whole path is the same folder');
    assert.equal((await a.ask({ prompt: 'What renews?', folder: true })).wrong, false);
    const house = agentAt(homedir(), () => 'ok'), r = await house.ask({ prompt: 'What renews?', folder: '.' });
    assert.deepEqual([house.sent.length, r.text], [0, 'this folder is everything you have. Name the folder the papers are in. Nothing was sent']);
    const bare = agentAt(home, () => 'ok', { paidBy: 'pays.example', shelf: undefined });
    assert.match((await bare.ask({ prompt: 'What renews?', folder: '.' })).text, /^this server was not given a folder to read files from/);
  });

  it('goes without files, lines and was, and takes the ones a client leaves empty for none', async () => {
    const a = agentAt(folder(HOUSE), () => 'ok');
    for (const more of [{ files: ['van.txt'] }, { lines: '1-3' }, { was: 'van.txt' }]) assert.match((await a.ask({ prompt: 'What renews?', folder: '.', ...more })).text, /^folder goes without files, lines and was/);
    assert.equal(a.sent.length, 0);
    assert.equal((await a.ask({ prompt: 'What renews?', folder: '.', files: [], lines: '', was: '' })).wrong, false);
    assert.equal((await a.ask({ prompt: 'What does the van need?', folder: '', files: ['van.txt'] })).wrong, false);
    assert.ok(under(a.sent[1]).includes('--- van.txt ---'));
    assert.equal((await a.ask({ prompt: 'Hello', folder: false })).wrong, false);
    assert.equal(under(a.sent[2]), 'Hello');
  });

  it('names what it could not read', async () => {
    const r = await agentAt(folder({ 'note.txt': 'The plan renews in May.', 'blank.txt': '  \n', 'photo.jpg': 'x' }), () => 'May.').ask({ prompt: 'What renews?', folder: '.' });
    assert.match(r.text, /\n\u2014 not read: blank\.txt has no words in it\. 1 file of other kinds, not opened/);
    assert.match(r.text, /read and searched 1 file, 5 words, and sent it, \d words: note\.txt\. The model that answered read a number in place of its name\n/);
  });

  it('tells an agent about it only where there is a folder', () => {
    const shelf = new Shelf(folder(HOUSE)), ask = (o: McpOptions) => toolsFor(o).find((t) => t.name === 'ask')!, has = (o: McpOptions) => 'folder' in (ask(o).inputSchema as { properties: object }).properties;
    for (const [, more] of both) {
      assert.deepEqual([has(more), has({ ...more, shelf })], [false, true]);
      assert.match(ask({ ...more, shelf }).description, /put "\." in "folder"/);
      assert.doesNotMatch(ask(more).description, /"folder"/);
    }
    assert.match(aboutThis({ shelf })!, /put "\." in its "folder"/);
  });
});

describe('what an agent\u2019s folder says, between its questions', () => {
  it('is read once, and again when a file is another one', async () => {
    const home = folder({ 'a.txt': 'The plan renews in May.', 'b.txt': 'The lease ends in June.' }), known = new Map(), read = async () => (await papersIn(home, () => {}, { known })).docs.map((d) => d.text);
    assert.deepEqual(await read(), ['The plan renews in May.', 'The lease ends in June.']);
    for (const [f, k] of known) known.set(f, { ...k, text: `kept: ${k.text}` });
    assert.deepEqual(await read(), ['kept: The plan renews in May.', 'kept: The lease ends in June.'], 'nothing was read again');
    writeFileSync(join(home, 'a.txt'), 'The plan renews in July.');
    assert.deepEqual(await read(), ['The plan renews in July.', 'kept: The lease ends in June.']);
    utimesSync(join(home, 'b.txt'), 1, 1);
    assert.deepEqual(await read(), ['The plan renews in July.', 'The lease ends in June.']);
    rmSync(join(home, 'b.txt'));
    await read();
    assert.deepEqual([...known.keys()].map((f) => f.split('/').at(-1)), ['a.txt']);
  });

  it('is read over several calls when there is more of it than one may wait for', async () => {
    const shelf = new Shelf(folder(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`f${String(i).padStart(2, '0')}.txt`, `Paper ${i} renews.`])))), far: number[] = [];
    for (let i = 0; i < 60; i++) {
      const r = await shelf.papers('.', -1).catch((e: Error) => e);
      if (!(r instanceof Error)) { assert.equal(r.docs.length, 40); break; }
      assert.ok(r instanceof NotRead);
      far.push(Number(/^(\d+) of the 40 files are read so far\. Ask the same again and this computer goes on from there/.exec(r.message)![1]));
    }
    assert.ok(far.length < 60 && far.every((n, i) => !i || n > far[i - 1]), far.join(' '));
  });

  it('asks again for a file that would not open', { skip: process.getuid?.() === 0 }, async () => {
    const home = folder({ 'a.txt': 'The plan renews in May.', 'b.txt': 'The lease ends in June.' }), shelf = new Shelf(home);
    chmodSync(join(home, 'b.txt'), 0);
    assert.deepEqual((await shelf.papers('.')).without, ['b.txt could not be opened']);
    chmodSync(join(home, 'b.txt'), 0o600);
    assert.equal((await shelf.papers('.')).docs.length, 2);
  });
});

describe('an agent that asks what is coming up', () => {
  const now = todayNo(), PAPERS = {
    'home/lease.txt': `Residential Lease\n\n1. TERM. The lease runs from ${dayWritten(now - 200)} to ${dayWritten(now + 100)}.\n\n2. RENEWAL. It renews for twelve months unless the tenant gives notice at least sixty days before its last day. The tenant, Ada Marsh, writes to the office.\n`,
    'water.txt': `Acme Water\nInvoice 2201\n\nPlease pay $48.10 by ${dayWritten(now + 10)}.`,
    'pets.txt': 'Pelicans are kept on the lead.',
    'scan.png': 'x',
  };
  const dates = async (home: string, args: Record<string, unknown>, more: McpOptions) => {
    const calls: string[] = [], opts = { shelf: new Shelf(home), ...more }, net = async (url: string) => { calls.push(url); return Response.json({}, { status: 404 }); };
    const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'dates', arguments: args } }, 'http://r.example', net as never, '9', null, opts))!.result as Said;
    return { text: r.content[0].text, wrong: r.isError === true, calls };
  };
  for (const [where, more] of both) {
    it(`gets the days and the names of the files, no line of any of them, and nothing is sent: ${where}`, async () => {
      const r = await dates(folder(PAPERS), {}, more), lines = r.text.split('\n');
      assert.equal(r.wrong, false);
      assert.deepEqual(lines.slice(0, 6), [
        `2 dates are coming up in 3 files. Today is ${dayWritten(now)}.`, '',
        `${dayWritten(now + 10)}, in 10 days \u00b7 To pay \u00b7 water.txt`,
        `${dayWritten(now + 40)}, in 40 days \u00b7 Last day to say no \u00b7 home/lease.txt, clause 2`,
        `  60 days before ${dayWritten(now + 100)}, its last day`, '',
      ]);
      assert.doesNotMatch(r.text, /Ada Marsh|48\.10|Acme|tenant|Pelicans/);
      assert.match(r.text, /with no AI\. Nothing was sent\. You have the days and not the lines/);
      assert.match(r.text, /can miss a date or take one the wrong way/);
      assert.match(r.text, /npx -y orrery-node dates <the folder> --calendar dates\.ics/);
      assert.match(r.text, /not read: 1 file of other kinds, not opened$/);
      assert.deepEqual(r.calls.filter((u) => !u.endsWith('/health')), []);
    });
  }

  it('takes a folder inside the one it was given, and a number of days', async () => {
    const home = folder(PAPERS), more = { paidBy: 'pays.example' };
    assert.match((await dates(home, { folder: 'home' }, more)).text, /^One date is coming up in 1 file\. /);
    const soon = (await dates(home, { within: 14 }, more)).text;
    assert.match(soon, /^One date is coming up in the next 14 days in 3 files\. /);
    assert.match(soon, /\n\u2014 one more comes after that\n/);
    const none = (await dates(home, { folder: '', within: 3 }, more)).text;
    assert.match(none, /^No date is coming up in the next 3 days in 3 files that this computer could find\. /);
    assert.doesNotMatch(none, /calendar/);
    for (const [args, says] of [[{ within: 'soon' }, /within takes a number of days/], [{ within: -1 }, /within takes a number of days/], [{ folder: '../' }, /there is no folder/], [{ folder: 'attic' }, /there is no folder attic/]] as const) {
      const r = await dates(home, args, more);
      assert.deepEqual([r.wrong, says.test(r.text)], [true, true], r.text);
    }
  });

  it('lists forty of them, says how many are left, and is there only with a folder', async () => {
    const many = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`bill ${i}.txt`, `Invoice ${i}\n\nPlease pay $${i + 1}.00 by ${dayWritten(now + i + 1)}.`])), r = await dates(folder(many), {}, {});
    assert.match(r.text, /^45 dates are coming up in 45 files\. /);
    assert.equal(r.text.match(/ \u00b7 To pay \u00b7 /g)!.length, 40);
    assert.match(r.text, /\n\u2014 5 more come after these\. within takes a number of days/);
    const has = (o: McpOptions) => toolsFor(o).map((t) => t.name).includes('dates'), shelf = new Shelf(folder(PAPERS));
    assert.deepEqual([has({ shelf }), has({ shelf, paidBy: 'pays.example' }), has({}), has({ paidBy: 'pays.example' })], [true, true, false, false]);
    assert.match(aboutThis({ shelf })!, /What is due or coming up in them is in dates, which sends nothing\./);
  });
});

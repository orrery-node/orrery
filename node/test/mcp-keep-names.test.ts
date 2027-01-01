import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { agentKeeper } from '../src/kept.ts';
import { handle, toolsFor, type McpOptions } from '../src/mcp.ts';
import { Shelf } from '../src/shelf.ts';

// `orrery mcp --keep-names`: an agent works on a file without learning who is in it, and neither does the model it asks.
const home = mkdtempSync(join(tmpdir(), 'orrery-agent-names-'));
after(() => rmSync(home, { recursive: true, force: true }));
const LETTER = 'Dear Priya Raman,\nYou owe Kestrel Labs Inc. $8,000 because you left before March.\nCall Tomasz Nowak on +1 415 555 0134 or write to tomasz@kestrel.example.\nSigned, Tomasz Nowak\n';
writeFileSync(join(home, 'Raman-letter.txt'), LETTER);
writeFileSync(join(home, 'plain.txt'), 'The rent is due on the first of the month.\n');

type Asked = { messages: { role: string; content: string }[] };
type Said = { content: { text: string }[]; isError?: boolean };
/** An agent at a server whose site (or router) answers with `says`, and what that one was sent. */
function agentAt(says: (asked: Asked) => string, more: McpOptions = { paidBy: 'pays.example' }) {
  const sent: Asked[] = [], kept = agentKeeper(), opts = { shelf: new Shelf(home), kept, ...more };
  const net = async (url: string, init?: { body?: string }) => {
    if (!url.endsWith('/v1/chat/completions')) return Response.json({}, { status: 404 });
    const asked = JSON.parse(init!.body!) as Asked;
    sent.push(asked);
    return Response.json({ model: 'muse', choices: [{ message: { content: says(asked) }, finish_reason: 'stop' }] }, { headers: { 'x-orrery-provider-name': 'Attic Mac', 'x-orrery-cost': '0.000483' } });
  };
  const tool = async (name: string, args: unknown) => {
    const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, 'http://r.example', net as never, '9', null, opts))!.result as Said;
    return { text: r.content[0].text, wrong: r.isError === true };
  };
  return { sent, tool, kept, opts };
}
const REAL = /Priya|Raman|Kestrel|Tomasz|Nowak|0134|kestrel/;

describe('orrery mcp --keep-names', () => {
  it('sends the model stand-ins, and shows the agent stand-ins for whoever only the file names', async () => {
    const a = agentAt(() => 'Person A owes Company A $8,000. Person B, [phone 1], wants it.');
    const r = await a.tool('ask', { prompt: 'Who owes what in Raman-letter.txt?', files: ['Raman-letter.txt'] }), asked = a.sent[0].messages[0].content;
    assert.doesNotMatch(asked, REAL);
    assert.match(asked, /^Who owes what in file 1\.txt\?\n\n\(Names and numbers were taken out.*\)\n\n--- file 1\.txt ---\nDear Person A,\nYou owe Company A \$8,000/s);
    assert.match(r.text, /^Person A owes Company A \$8,000\. Person B, \[phone 1\], wants it\./);
    assert.doesNotMatch(r.text, REAL, 'the agent is not told either');
    assert.match(r.text, /\n\u2014 kept on this computer: 2 names, a company, an email address and a phone number\. The model read stand-ins, and you see them too: Person A is one\. Leave them as they are, and save writes your text to a file with the real ones in it$/);
  });

  it('finds what was changed in a contract that came back, and lets out neither who is in it nor what the two files are called', async () => {
    const was = ['EMPLOYMENT AGREEMENT', 'Between Kestrel Labs Inc. (the "Company") and Tomasz Nowak (the "Employee").', '1. Pay. The Company pays $98,000 a year.', '2. Bonus. A bonus of $8,000 is repaid if the Employee leaves within a year.', '3. Notice. Either side gives two weeks\u2019 notice in writing.', '4. Clients. The Employee keeps the names of clients to himself.'].join('\n\n');
    writeFileSync(join(home, 'Nowak.txt'), was);
    writeFileSync(join(home, 'Nowak back.txt'), was.replace('within a year', 'within five years'));
    for (const more of [{ paidBy: 'pays.example' }, {}]) {
      const a = agentAt(() => 'The bonus. See file 1.txt.', more), r = await a.tool('ask', { model: 'muse', prompt: 'What got worse from Nowak.txt to Nowak back.txt?', files: ['Nowak back.txt'], was: 'Nowak.txt' }), asked = a.sent[0].messages[0].content;
      assert.match(asked, /^What got worse from the version before to file 1\.txt\?\n/);
      assert.match(asked, /\n--- file 1\.txt ---\nThis contract was sent a second time with changes\. One clause is different from the version before:\n- Clause 2 was changed\.\n {2}Before: [^\n]*within a year\.\n {2}Now: [^\n]*within five years\.\n\nThe contract as it is now:\nEMPLOYMENT AGREEMENT\n\nBetween Company A \(the "Company"\) and Person A \(the "Employee"\)/);
      assert.doesNotMatch(asked, REAL);
      assert.match(r.text, /^The bonus\. See Nowak back\.txt\.\n/);
      assert.match(r.text, /\n\u2014 one clause of Nowak back\.txt is different from Nowak\.txt\. This computer compared them word by word and put what was changed on top of the file\n/);
      assert.doesNotMatch(r.text, /Tomasz|Kestrel|five years/, 'the agent has the answer and the count, and neither the names nor the words');
    }
    for (const f of ['Nowak.txt', 'Nowak back.txt']) rmSync(join(home, f));
  });

  it('gives the agent back a name it wrote itself, as it wrote it and no longer', async () => {
    const a = agentAt((q) => `${/Does (.+?) owe/.exec(q.messages[0].content)![1]} owes Company A $8,000, says Person B.`);
    const r = await a.tool('ask', { prompt: 'Does Priya owe anything?', files: ['Raman-letter.txt'] });
    assert.doesNotMatch(a.sent[0].messages[0].content, REAL);
    assert.match(r.text, /^Priya owes Company A \$8,000, says Person B\./);
    assert.doesNotMatch(r.text, /Raman|Kestrel|Tomasz/);
  });

  it('tells the agent which sums in an answer are not in the file it asked about', async () => {
    const a = agentAt(() => 'Person B is owed $16,000, twice $8,000, and a fee of $45.'), r = await a.tool('ask', { prompt: 'What is owed?', files: ['Raman-letter.txt'] });
    assert.match(r.text, /\n\u2014 2 of the 3 amounts in this answer aren\u2019t in the file\. \$45 could not be found or worked out\. Check it before you use it\. \$16,000 is 2 \u00d7 \$8,000/);
    const plain = agentAt(() => 'On the first.');
    assert.doesNotMatch((await plain.tool('ask', { prompt: 'When?', files: ['Raman-letter.txt'] })).text, /amounts? in this answer/);
  });

  it('tells the agent whether what the answer quotes is in the file, and no name that it was not told', async () => {
    const a = agentAt((q) => `It says "${/^You owe .+$/m.exec(q.messages[0].content)![0]}" and "You owe Company A $9,000 because you left before March".`);
    const r = await a.tool('ask', { prompt: 'What does it say?', files: ['Raman-letter.txt'] });
    assert.match(r.text, /\n\u2014 1 of the 2 quotes in this answer isn\u2019t in the file word for word\. \u201cYou owe Company A \$9,000 because you left before March\u201d: there it says \u201cYou owe Company A \$8,000 because you left before March\u201d/);
    assert.doesNotMatch(r.text, REAL);
  });

  it('tells the agent where a date of the answer comes from, counted on this computer', async () => {
    writeFileSync(join(home, 'Nowak-notice.txt'), 'Dear Tomasz Nowak,\nYour last day is March 14, 2028. Pay us within thirty days of it.\n');
    const a = agentAt(() => 'Person A pays by Thursday, April 14, 2028, thirty days after March 14, 2028.'), r = await a.tool('ask', { prompt: 'By when?', files: ['Nowak-notice.txt'] });
    assert.match(r.text, /\n\u2014 1 of the 2 dates in this answer isn\u2019t in the file\. April 14, 2028 is 31 days after March 14, 2028, and not 30\. It is a Friday, and not a Thursday/);
    assert.doesNotMatch(r.text, REAL);
    rmSync(join(home, 'Nowak-notice.txt'));
  });

  it('keeps the same stand-in for the same person from one question to the next, in the system prompt too', async () => {
    const a = agentAt(() => 'ok');
    await a.tool('ask', { prompt: 'What is it about?', files: ['Raman-letter.txt'] });
    await a.tool('ask', { prompt: 'Write to Person A for Tomasz Nowak.', system: 'You work for Kestrel Labs Inc.' });
    assert.deepEqual(a.sent[1].messages.map((m) => m.content.split('\n')[0]), ['You work for Company A', 'Write to Person A for Person B.']);
  });

  it('writes what the agent wrote to a new file with the real names in it, and tells the agent none of them', async () => {
    const a = agentAt(() => 'ok');
    await a.tool('ask', { prompt: 'What is it about?', files: ['Raman-letter.txt'] });
    const r = await a.tool('save', { name: 'reply.md', text: 'Dear Person B,\n\nI will pay Company A in May. Reach me at [email 1].\n\nPerson A\n' });
    assert.equal(readFileSync(join(home, 'reply.md'), 'utf8'), 'Dear Tomasz Nowak,\n\nI will pay Kestrel Labs Inc. in May. Reach me at tomasz@kestrel.example.\n\nPriya Raman\n');
    assert.equal(statSync(join(home, 'reply.md')).mode & 0o777, 0o600);
    assert.deepEqual([r.wrong, r.text], [false, 'saved as reply.md, with 4 stand-ins turned back into what they stand for. The user can open it in the folder; tell them its name']);
  });

  it('never writes over a file, outside the folder, or anything but a text', async () => {
    const a = agentAt(() => 'ok');
    symlinkSync(join(home, 'elsewhere.md'), join(home, 'link.md'));
    for (const [name, why] of [['plain.txt', /save never writes over a file/], ['link.md', /never writes over a file/], ['../out.md', /a plain name/], ['a/b.md', /a plain name/], ['.hidden.md', /a plain name/], ['run.sh', /ends in \.md, \.txt or \.csv/], [7, /a plain name/]] as const) {
      const r = await a.tool('save', { name, text: 'hello' });
      assert.ok(r.wrong && why.test(r.text), `${name}: ${r.text}`);
    }
    assert.equal(readFileSync(join(home, 'plain.txt'), 'utf8'), 'The rent is due on the first of the month.\n');
    assert.equal(existsSync(join(home, 'elsewhere.md')), false);
    assert.equal((await a.tool('save', { name: 'empty.md', text: ' ' })).wrong, true);
    assert.equal((await a.tool('save', { name: 'none.md' })).wrong, true);
  });

  it('says so when it found nothing to keep', async () => {
    const a = agentAt(() => 'On the first.'), r = await a.tool('ask', { prompt: 'When is it due?', files: ['plain.txt'] });
    assert.equal(a.sent[0].messages[0].content, 'When is it due?\n\n--- file 1.txt ---\nThe rent is due on the first of the month.');
    assert.match(r.text, /no names or numbers were found to keep on this computer: the model read the words as they are$/);
  });

  it('does the same in front of a router of one\u2019s own, and offers no tool that would send words as they are', async () => {
    const a = agentAt(() => 'Person A owes it.', {}), r = await a.tool('ask', { model: 'muse', prompt: 'Who owes it?', files: ['Raman-letter.txt'] });
    assert.doesNotMatch(a.sent[0].messages[0].content, REAL);
    assert.match(r.text, /^Person A owes it\..*kept on this computer: 2 names/s);
    const names = toolsFor(a.opts).map((t) => t.name);
    assert.ok(names.includes('save') && names.includes('files') && !['agent', 'embed', 'rerank', 'image'].some((n) => names.includes(n)), names.join());
    const e = await a.tool('embed', { model: 'muse', input: 'Priya Raman' });
    assert.ok(e.wrong && /ask puts stand-ins in first; nothing was sent/.test(e.text) && a.sent.length === 1);
  });

  it('has no name of the file drawn into a picture', async () => {
    const drawn: { prompt: string }[] = [], kept = agentKeeper(), opts = { paidBy: 'pays.example', shelf: new Shelf(home), kept };
    const net = async (url: string, init?: { body?: string }) => {
      if (url.endsWith('/v1/images/generations')) { drawn.push(JSON.parse(init!.body!) as { prompt: string }); return Response.json({ data: [{ b64_json: '/9j/4AAQ' }] }); }
      return Response.json({ model: 'muse', choices: [{ message: { content: 'Person A.' }, finish_reason: 'stop' }] });
    };
    const tool = async (name: string, args: unknown) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, 'http://r.example', net as never, '9', null, opts))!.result as { content: { type: string }[] };
    await tool('ask', { prompt: 'Who owes what?', files: ['Raman-letter.txt'] });
    const r = await tool('draw', { prompt: 'a farewell card for Priya Raman from Kestrel Labs Inc.' });
    assert.deepEqual([r.content[0].type, drawn.length], ['image', 1]);
    assert.doesNotMatch(drawn[0].prompt, REAL);
    assert.match(drawn[0].prompt, /^a farewell card for Person A/);
  });
  it('offers save only with a folder, and says nothing of any of it without --keep-names', () => {
    const shelf = new Shelf(home), names = (o: McpOptions) => toolsFor(o).map((t) => t.name).join();
    assert.equal(names({ paidBy: 'pays.example', shelf, kept: agentKeeper() }), 'ask,models,draw,files,dates,save');
    assert.equal(names({ paidBy: 'pays.example', kept: agentKeeper() }), 'ask,models,draw');
    assert.equal(names({ paidBy: 'pays.example', shelf }), 'ask,models,draw,files,dates');
    assert.doesNotMatch(JSON.stringify(toolsFor({ paidBy: 'pays.example', shelf })), /stand-in/);
    assert.match(toolsFor({ paidBy: 'pays.example', shelf, kept: agentKeeper() })[0].description, /the model reads stand-ins such as Person A/);
  });
});

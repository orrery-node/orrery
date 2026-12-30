// `orrery mcp --notes`: what somebody keeps about themselves goes into an agent's question, and the agent is told how much.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { agentKeeper } from '../src/kept.ts';
import { aboutThis, handle, toolsFor, type McpOptions } from '../src/mcp.ts';
import { notesOf, ownNotes } from '../src/ownnotes.ts';
import { Shelf } from '../src/shelf.ts';

const dir = mkdtempSync(join(tmpdir(), 'orrery-agent-notes-'));
after(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(join(dir, 'lease.txt'), 'The landlord returns the deposit within 30 days.\n');
const MINE = 'I rent an apartment in Texas\n* Explain it without jargon\nI take lisinopril for blood pressure\nMy landlord is Tomasz Nowak\n';

type Asked = { messages: { role: string; content: string }[] };
type Said = { content: { text: string }[]; isError?: boolean };
/** An agent at a server whose site (or router) says it is fine, and what that one was sent. */
function agentAt(more: McpOptions) {
  const sent: Asked[] = [], net = async (url: string, init?: { body?: string }) => {
    if (!url.endsWith('/v1/chat/completions')) return Response.json({}, { status: 404 });
    sent.push(JSON.parse(init!.body!) as Asked);
    return Response.json({ model: 'muse', choices: [{ message: { content: 'Thirty days, Person A has to say why.' }, finish_reason: 'stop' }] });
  };
  return { sent, ask: async (args: object) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'muse', ...args } } }, 'http://r.example', net as never, '9', null, more))!.result as Said; return { text: r.content[0]!.text, wrong: r.isError === true, went: sent.at(-1)?.messages.at(-1)?.content }; } };
}
const notes = () => notesOf(MINE), Q = 'Can my landlord keep my deposit?';

describe('orrery mcp --notes', () => {
  it('puts the lines that have to do with a question into it, and tells the agent how many and none of them', async () => {
    for (const way of [{ paidBy: 'pays.example' }, {}]) {
      const r = await agentAt({ ...way, notes }).ask({ prompt: Q });
      assert.match(r.went!, /^Can my landlord keep my deposit\?\n\nAbout me:\n- Explain it without jargon\n- /);
      assert.ok(r.went!.includes('- I rent an apartment in Texas') && !r.went!.includes('lisinopril'));
      assert.match(r.text, /\n\u2014 3 lines of the user\u2019s own notes were added on this computer\. You were not shown them, and the answer can tell something of what they say/);
      assert.doesNotMatch(r.text, /Texas|jargon|lisinopril/);
    }
  });

  it('leaves them out of a question about a file, of one that has nothing to do with the user, and where nobody turned it on', async () => {
    const shelf = new Shelf(dir);
    for (const [more, args] of [[{ shelf, notes }, { files: ['lease.txt'] }], [{ shelf, notes }, { folder: '.' }], [{ notes }, { notes: false }], [{ notes }, { notes: 'false' }], [{}, {}], [{ notes: () => [] }, {}]] as [McpOptions, object][]) {
      for (const way of [{ paidBy: 'pays.example' }, {}]) {
        const r = await agentAt({ ...way, ...more }).ask({ prompt: Q, ...args });
        assert.equal(r.wrong, false, r.text);
        assert.doesNotMatch(r.went!, /About me|Texas/, JSON.stringify(args));
        assert.doesNotMatch(r.text, /own notes/);
      }
    }
  });

  it('takes the names in them out with --keep-names', async () => {
    const r = await agentAt({ paidBy: 'pays.example', notes, kept: agentKeeper() }).ask({ prompt: Q });
    assert.doesNotMatch(r.went!, /Tomasz|Nowak/);
    assert.match(r.went!, /- My landlord is Person A/);
    assert.doesNotMatch(r.text, /Tomasz|Nowak/, 'nor does the agent learn who that is');
    assert.match(r.text, /^Thirty days, Person A has to say why\./);
    const knew = await agentAt({ notes, kept: agentKeeper() }).ask({ prompt: 'Can my landlord Tomasz Nowak keep my deposit?' });
    assert.match(knew.text, /^Thirty days, Tomasz Nowak has to say why\./, 'who wrote the name gets it back');
    assert.doesNotMatch(knew.went!, /Tomasz|Nowak/);
  });

  it('reads the file for each question, so a line added a minute ago goes, and says so when it cannot be read', async () => {
    const file = join(dir, 'notes.txt'), a = agentAt({ paidBy: 'pays.example', notes: () => ownNotes(file) });
    assert.equal((await a.ask({ prompt: Q })).went, Q);
    writeFileSync(file, 'I rent an apartment in Texas\n');
    assert.match((await a.ask({ prompt: Q })).went!, /Texas/);
    const sent = a.sent.length, none = agentAt({ notes: () => ownNotes(dir) }), r = await none.ask({ prompt: Q });
    assert.deepEqual([r.wrong, none.sent.length, a.sent.length], [true, 0, sent]);
    assert.match(r.text, /could not be opened/);
  });

  it('is in what the agent reads about ask when it is on, and only then', () => {
    for (const way of [{ paidBy: 'pays.example' }, {}]) {
      const ask = (o: McpOptions) => toolsFor({ ...way, ...o }).find((t) => t.name === 'ask')! as { description: string; inputSchema: { properties: Record<string, unknown> } };
      assert.match(ask({ notes }).description, /You are not shown them, so do not ask for them\./);
      assert.ok('notes' in ask({ notes }).inputSchema.properties);
      assert.ok(!('notes' in ask({}).inputSchema.properties) && !ask({}).description.includes('few lines about themselves'));
    }
    assert.match(aboutThis({ notes })!, /goes into the questions of ask that it has to do with, without being shown to you\./);
    assert.equal(aboutThis({}), null);
  });
});

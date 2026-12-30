import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askSealed, requestFitting, type Lines } from '../../web/src/lib/asksealed.ts';
import { size } from '../../web/src/lib/closest.ts';
import { AROUND, blocksOf, blocksWithin, docsFor, notInDocs, PART, partsOf, SHORT, type Block } from '../../web/src/lib/docsask.ts';
import { FACTS, withFacts } from '../../web/src/lib/itself.ts';
import { QUESTION_BYTES } from '../../web/src/lib/sealbox.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
/** Just enough of an element for what reads the page. */
const el = (tagName: string, text: string | object[], { id = '', cls = '' } = {}) => {
  const kids = Array.isArray(text) ? (text as { textContent: string; tagName?: string }[]) : [], textContent: string = Array.isArray(text) ? kids.map((k) => k.textContent).join('') : text;
  const all = (tag: string): object[] => kids.flatMap((k) => [...(k.tagName === tag ? [k] : []), ...((k as { all?(t: string): object[] }).all?.(tag) ?? [])]);
  return { tagName, id, className: cls, classList: { contains: (c: string) => cls.split(' ').includes(c) }, children: kids.filter((k) => k.tagName), childNodes: kids.length ? kids : [{ textContent }], textContent, all, querySelector: (q: string) => all(q.toUpperCase())[0] ?? null, querySelectorAll: (q: string) => all(q.toUpperCase()) };
};
const page = (...children: object[]) => blocksOf({ children } as unknown as Element);

/** The docs as the page has them: every row of its troubleshooting table, and its headings, taken from its own source. */
const docs = src('app/docs/page.tsx'), plain = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const TROUBLE: Block[] = [...docs.slice(docs.indexOf('<H2 id="trouble"'), docs.indexOf('<H2 id="status"')).matchAll(/<tr><td>([^]*?)<\/td><td>([^]*?)<\/td><\/tr>/g)].map((m) => ({ under: 'Troubleshooting', go: '/docs#trouble', text: `${plain(m[1]!)} | ${plain(m[2]!)}`, goesOn: SHORT }));
const PARTS = [...FACTS, ...partsOf(TROUBLE)];

describe('the docs, asked', () => {
  it('reads the page: headings, paragraphs, lists, tables row by row, and commands', () => {
    const got = page(
      el('P', 'Before any heading, so it is under none.'),
      el('H2', [el('SPAN', '03', { cls: 'd-n num' }), { textContent: 'Run a provider' }], { id: 'provide' }),
      el('P', '  Put a node   in front of it. '),
      el('DIV', [el('PRE', 'orrery provider start\n  --config provider.json')], { cls: 'd-code' }),
      el('H3', 'On a server', { id: 'server' }),
      el('UL', [el('LI', 'one'), el('LI', 'two')]),
      el('H3', 'With no name of its own'),
      el('TABLE', [el('TBODY', [el('TR', [el('TD', 'port'), el('TD', '7272')])])]),
      el('FIGURE', 'a drawing'),
      el('H2', 'Status', { id: 'status' }),
      el('P', 'Live.'),
    );
    assert.deepEqual(got.map((b) => [b.under, b.go, b.text, b.goesOn ?? 0]), [
      ['Run a provider', '/docs#provide', 'Put a node in front of it.', 0],
      ['Run a provider', '/docs#provide', 'orrery provider start\n --config provider.json', PART],
      ['Run a provider: On a server', '/docs#server', 'one', SHORT],
      ['Run a provider: On a server', '/docs#server', 'two', SHORT],
      ['Run a provider: With no name of its own', '/docs#server', 'port | 7272', SHORT],
      ['Status', '/docs#status', 'Live.', 0],
    ]);
  });

  it('keeps a command with the words before it, joins short rows, and cuts a long paragraph after a sentence', () => {
    const at = { under: 'A', go: '/docs#a' }, long = 'This sentence is here to be long enough to matter. '.repeat(40);
    const got = partsOf([{ ...at, text: 'Run this:' }, { ...at, text: 'orrery router', goesOn: PART }, { ...at, text: long }, { ...at, text: 'x'.repeat(200), goesOn: SHORT }, { ...at, text: 'y'.repeat(200), goesOn: SHORT }, { ...at, text: 'z', goesOn: SHORT }, { under: 'B', go: '/docs#b', text: 'own', goesOn: PART }]);
    assert.equal(got[0]!.says, 'Run this:\norrery router');
    assert.ok(got.every((p) => size(p.says) <= PART), 'none longer than a part is');
    const cut = got.filter((p) => p.says.startsWith('This'));
    assert.ok(cut.length > 1 && cut.every((p) => p.says.endsWith('matter.')));
    assert.equal(cut.map((p) => p.says).join(' '), long.trim(), 'and nothing of it is lost');
    assert.deepEqual(got.slice(-3).map((p) => p.says[0]! + p.says.at(-1)!), ['xx', 'yz', 'on']);
  });

  it('takes the part that has the answer, for questions in the words of somebody with that trouble', () => {
    for (const [q, has] of [
      ['Why is my node idle?', 'orrery provider check says whether routers reach it'], ['Why does nobody ask my node?', 'orrery provider check says whether routers reach it'], ['my node gets no questions', 'orrery provider check says whether routers reach it'], ['my node shows as off but it is running', 'tries it and says what is in the way'],
      ['port 7171 is already in use', '--port 7172'], ['it says no wallet configured', '--wallet <keypair.json>'], ['daily spending cap reached?', '--daily-cap'], ['SyntaxError when I start it', 'nodejs.org'],
      ['how do I stop my node for good', 'orrery leave'], ['how do I withdraw what I earned', 'orrery withdraw --to <address>'], ['what hardware do I need for a node', 'Ollama, vLLM, SGLang or llama.cpp'], ['how do I change my prices', 'Edit the prices or add a model in provider.json'],
    ] as const) assert.ok(docsFor(PARTS, q).slice(0, 2).some((f) => f.says.includes(has)), `${q}: ${docsFor(PARTS, q).map((f) => f.name)}`);
    assert.deepEqual(docsFor(PARTS, 'zzyzx qwfp?'), [], 'and nothing for words that are not in it');
    assert.ok(docsFor(PARTS, 'and on Windows?', ['How do I install it?']).some((f) => f.name === 'Installing it'), 'a short follow-up is read with the question before it');
    // What was new in a release is told where the thing itself is explained, which comes first.
    const twice = partsOf([{ under: 'Status', go: '/docs#status', text: 'New in 1.0.0, --beat paces sealed answers.' }, { under: 'Run', go: '/docs#run', text: 'The --beat flag paces sealed answers for a node.' }]);
    assert.equal(docsFor(twice, 'what does --beat do to sealed answers')[0]!.go, '/docs#run');
  });

  it('seals the parts in with the question, as many as fit, in the box every short question goes in', () => {
    const q = 'Why does nobody ask my node?', picked = docsFor(PARTS, q), r = requestFitting(QUESTION_BYTES, 'n'.repeat(60), q, [], null, (x, most) => withFacts(x, picked, most, AROUND));
    const asked = (r as { messages: { content: string }[] }).messages.at(-1)!.content;
    assert.ok(size(JSON.stringify(r)) >= 1 && new TextEncoder().encode(JSON.stringify(r)).length <= QUESTION_BYTES);
    assert.ok(asked.startsWith(`${AROUND.head}\n- ${picked[0]!.name}: ${picked[0]!.says}`));
    assert.ok(asked.endsWith(`${AROUND.tail}\n\nMy question: ${q}`));
    assert.doesNotMatch(`${AROUND.head}${AROUND.tail}`, /[\u2014\uac00-\ud7a3]/);
  });

  it('asks with what the page picked, and says which parts those were', async () => {
    const heard: unknown[] = [], lines: Lines = { ...AROUND, pick: (q, before) => docsFor(PARTS, q, before) };
    await askSealed('my node gets no questions', null, (e) => heard.push(e), async () => new Response(JSON.stringify({ error: 'closed' }), { status: 503 }), undefined, null, [], lines).then(() => assert.fail('answered'), (e: Error) => assert.equal(e.message, 'closed'));
    assert.deepEqual((heard[0] as { t: string; pages: { go: string }[] }).pages[0], { name: 'Troubleshooting', go: '/docs#trouble' });
  });

  it('looks up what the answer says to type, and names what the docs have nowhere', () => {
    const text = `${FACTS.map((f) => f.says).join('\n')}\n${TROUBLE.map((b) => b.text).join('\n')}\norrery close <channel> --finish\norrery provider start --config provider.json\nSet ORRERY_HOME to move it. --daily-cap 5`;
    // What a model really wrote when it had been handed the wrong part.
    const made = 'Restart it with the **trust-first-image** (or **hold**) flag, e.g.:\n\n```bash\nnpx -y orrery-node startRouter --hold\n```\n\nor `orrery-node startRouter --keep-image`.';
    assert.deepEqual(notInDocs(made, text), ['orrery startRouter', '--hold', '--keep-image']);
    assert.deepEqual(notInDocs('Run `orrery close 5HURjz` and later `orrery close 5HURjz --finish`. With --daily\u2011cap 5 it stops. `orrery provider start --config provider.json`, ORRERY_HOME.', text), []);
    assert.deepEqual(notInDocs('Orrery takes no fee, and orrery nodes are paid per answer. `orrery leave` closes it.', text), [], 'a sentence is no command');
    assert.deepEqual(notInDocs('Set ORRERY_MAGIC=1 and `orrery provider dance`, then --finish-now.', text), ['orrery provider dance', 'ORRERY_MAGIC', '--finish-now']);
    assert.deepEqual(notInDocs('', text), []);
    // An address given to a tool is held against the docs whole: one path too many, and the tool gets a 404.
    const tools = 'ANTHROPIC_BASE_URL=http://127.0.0.1:7171 ANTHROPIC_API_KEY=orrery claude, or OPENAI_BASE_URL=http://127.0.0.1:7171/v1 for the other kind';
    assert.deepEqual(notInDocs('Set ANTHROPIC_BASE_URL=http://127.0.0.1:7171/v1 and ANTHROPIC_API_KEY=anything, then start claude.', tools), ['ANTHROPIC_BASE_URL=http://127.0.0.1:7171/v1']);
    assert.deepEqual(notInDocs('OPENAI_BASE_URL=http://127.0.0.1:7171.', tools), ['OPENAI_BASE_URL=http://127.0.0.1:7171']);
    assert.deepEqual(notInDocs('`ANTHROPIC_BASE_URL=http://127.0.0.1:7171 claude`, and OPENAI_BASE_URL=http://127.0.0.1:7171/v1.', tools), []);
  });

  it('reads a page made of sections: each part under the heading before it, a line of a list with its head, and not its own field', () => {
    type E = { tagName: string; id: string; textContent: string; up?: E; cls: string; kids: E[]; parentElement: E | null; closest(q: string): E | null; querySelector(q: string): E | null; querySelectorAll(q: string): E[] };
    const e = (tag: string, what: string | E[], cls = '', id = ''): E => {
      const kids = typeof what === 'string' ? [] : what, is = (x: E, q: string) => q.split(', ').some((s) => (s.startsWith('.') ? x.cls === s.slice(1) : x.tagName === s.toUpperCase()));
      const all = (x: E): E[] => x.kids.flatMap((k) => [k, ...all(k)]);
      const me: E = { tagName: tag, id, cls, kids, textContent: typeof what === 'string' ? what : kids.map((k) => k.textContent).join(''), get parentElement() { return me.up ?? null; }, closest: (q) => { for (let x: E | undefined = me; x; x = x.up) if (is(x, q)) return x; return null; }, querySelectorAll: (q) => all(me).filter((x) => is(x, q)), querySelector: (q) => all(me).find((x) => is(x, q)) ?? null };
      for (const k of kids) k.up = me;
      return me;
    };
    const main = e('MAIN', [
      e('P', 'Under nothing yet.'),
      e('SECTION', [e('DIV', [e('H2', 'Look first.', '', 'look'), e('P', ' A command\n  deserves a look. ')]), e('UL', [e('LI', [e('DIV', [e('B', 'One folder'), e('P', [e('SPAN', 'All of it is in '), e('CODE', '~/.orrery')])]), e('CODE', 'ls ~/.orrery')]), e('LI', [e('SPAN', 'Plain, with '), e('A', 'a link')])])]),
      e('DIV', [e('H2', 'Not sure yet? Ask first', '', 'ask'), e('SECTION', [e('P', 'An answer to an earlier question.')], 'd-ask')]),
      e('H3', 'No id'), e('P', 'Still on the page.'),
    ]);
    assert.deepEqual(blocksWithin(main as unknown as Element, '/run'), [
      { under: 'Look first.', go: '/run#look', text: 'A command deserves a look.' },
      { under: 'Look first.', go: '/run#look', text: 'One folder. All of it is in ~/.orrery ls ~/.orrery' },
      { under: 'Look first.', go: '/run#look', text: 'Plain, with a link' },
      { under: 'No id', go: '/run#ask', text: 'Still on the page.' },
    ]);
  });

  it('stands on the page about running a node too, where somebody decides, and answers there from that page', () => {
    const run = src('app/run/page.tsx'), box = src('components/AskDocs.tsx');
    assert.ok(run.indexOf('<StartHere') < run.indexOf('<AskDocs on="run" />') && run.indexOf('<AskDocs on="run" />') < run.indexOf('id="genesis" aria-labelledby'), 'after the command, before the list of nodes');
    assert.match(box, /on === 'run' \? blocksWithin\(document\.querySelector\('main'\)!, '\/run'\)/);
    assert.match(AROUND.run, /^What orrerynode\.com says about running a node of my own/);
    for (const q of ['Can my laptop run one?', 'Do I have to open a port?', 'What happens when my computer sleeps?']) assert.ok(box.includes(q), q);
    // What the page says there of a node, the node does.
    assert.match(run, /The node runs nothing that a question says and opens none of your files for one\./);
    assert.match(readFileSync(new URL('../src/provider/loaded.ts', import.meta.url), 'utf8'), /STAY_MS = 600_000/, 'within ten minutes');
  });

  it('is on the page, picks in the browser, and drops nothing into a question unseen', () => {
    assert.match(docs, /<AskDocs \/>/);
    const box = src('components/AskDocs.tsx'), own = src('lib/docsask.ts');
    assert.match(box, /useAsk\(null, null, lines\)/);
    assert.match(box, /It can be wrong, and the page is what counts\. Every command in it was looked up here\./);
    assert.match(box, /stray\.length > 0 && <p className="d-ask__stray">Not on this page/);
    for (const s of [own, box]) assert.doesNotMatch(s, /fetch\(|localStorage|sessionStorage|navigator\.|window\./);
    assert.doesNotMatch(own, /document\./);
    // This field shows no file, so one that is let go over the page is not taken along.
    assert.match(src('components/useAsk.ts'), /const ready = !onPage && !lines && !busy/);
  });
});

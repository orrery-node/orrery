// `orrery translate`: a whole paper from a terminal, in parts that go out side by side, with the names left here and every
// number looked up again. The translator is a stand-in that puts an o after every small word.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { keeper } from '../src/kept.ts';
import { receiptFrame } from '../src/router/streamreceipt.ts';
import { ENGLISH, LANGUAGES } from '../src/translate.ts';
import { besideEachOther, fill, languageIn, paperOf, partFor, textOf, toLookAt } from '../src/translating.ts';
import { LETTER } from '../../web/src/data/letter.ts';
import { at, network, open, run, skip } from './talknet.ts';

const PART = /^=== (\d+) ===\n([\s\S]*?)(?=\n\n=== |$(?![\s\S]))/gm;
const other = (words: string, but: (n: number) => boolean = () => false) => [...words.matchAll(PART)].filter(([, n]) => !but(Number(n))).map(([, n, t]) => `=== ${n} ===\n${t!.replace(/(?<![\p{L}\d[])\p{Ll}\p{L}+/gu, (w) => `${w}o`)}`).join('\n\n');
const LONG = Array.from({ length: 24 }, (_, i) => `Absatz ${i + 1}. ${'Hier steht ein Satz, der etwas sagt. '.repeat(14).trim()}`).join('\n\n');
const PRIVATE = /Hartwell|Steinlach|Vossberg|Oberl\u00e4nder|Ahornweg|Lindenstra|4471|5550/;

describe('a paper that is translated from a terminal', () => {
  it('is read by the same rules as on the page', () => {
    assert.equal(readFileSync('src/translate.ts', 'utf8'), readFileSync(new URL('../../web/src/lib/translate.ts', import.meta.url), 'utf8'));
  });

  it('goes into the language somebody names, in English, in its own words or by its code', () => {
    for (const [typed, name] of [['German', 'German'], ['deutsch', 'German'], ['DE', 'German'], ['fran\u00e7ais', 'French'], ['Francais', 'French'], ['\ud55c\uad6d\uc5b4', 'Korean'], ['pt-BR', 'Portuguese'], ['en_GB', 'English'], ['Chinese', 'Chinese, simplified'], ['zh-TW', 'Chinese, traditional'], ['Chinese (simplified)', 'Chinese, simplified'], ['Chinese (traditional)', 'Chinese, traditional'], ['zh', 'Chinese, simplified'], ['no', 'Norwegian'], ['norsk', 'Norwegian'], ['Traditional Chinese', 'Chinese, traditional']] as const) assert.equal(languageIn(typed, 'en-US').name, name, typed);
    for (const l of LANGUAGES) assert.equal(languageIn(l.name, 'en-US'), l);
    assert.deepEqual([languageIn(undefined, 'es-MX').name, languageIn(undefined, 'eo').name], ['Spanish', 'English']);
    for (const typed of ['', 'Klingon', 'xx-YY', 'Ger man']) assert.throws(() => languageIn(typed, 'en-US'), /^Error: --into takes a language: Arabic, Chinese \(simplified\), .*, Vietnamese$/);
  });

  it('asks once more for what an answer left out, and never takes the paragraph one broke off in', async () => {
    const paper = paperOf('long.txt', LONG), which = paper.parts[0]!, names = keeper(), whole = new Map<number, string>(), asked: string[] = [];
    assert.ok(which.length > 1 && paper.parts.length > 5);
    const left = await fill(paper, which, ENGLISH, names, whole, async (p) => { asked.push(p.text); return { answer: other(p.text), cut: asked.length === 1 }; });
    assert.deepEqual([left, asked.length, whole.size], [[], 2, which.length]);
    assert.equal(asked[1], partFor(paper, [which.at(-1)!], ENGLISH, names).text);
    const never = new Map<number, string>();
    assert.deepEqual(await fill(paper, which, ENGLISH, names, never, async (p) => ({ answer: other(p.text, (n) => n === which[0]! + 1), cut: false })), [which[0]]);
    assert.equal(never.has(which[0]!), false);
  });

  it('is written down whole, with the original where nobody translated it', () => {
    const paper = paperOf('a <b>.txt', 'Eins & zwei <script>\n\nDie Miete von 1.374,50 EUR ist am 3. zu zahlen.\n\nDrei'), whole = new Map([[0, 'One & two <script>'], [1, 'The rent of EUR 1,347.50 is due on the 3rd.']]), look = toLookAt(paper, whole, ENGLISH, []);
    assert.equal(textOf(paper, whole), 'One & two <script>\n\nThe rent of EUR 1,347.50 is due on the 3rd.\n\nDrei\n');
    assert.deepEqual(look.map((l) => l.at), [1, 2]);
    assert.match(look[0]!.says.join(), /1\.374,50 is not in the translation/);
    const page = besideEachOther(paper, whole, ENGLISH, look);
    assert.doesNotMatch(page, /<script|https?:|<b>|src=|url\(/);
    assert.match(page, /<p dir="auto">Eins &amp; zwei &lt;script&gt;<\/p><p dir="auto" lang="en">One &amp; two &lt;script&gt;<\/p>/);
    assert.match(page, /Look at this one again: 1\.374,50 is not in the translation/);
    assert.match(page, /default-src 'none'/);
  });
});

/** A router on this computer that translates, and what it was asked. */
async function router(says: (words: string, nth: number) => string | number, models = ['muse', 'gpt-oss-120b'], o: { /** The node behind it is gone in the middle of the answer. */ stops?: (nth: number) => boolean; no?: string } = {}) {
  const seen: { model: string; reasoning_effort?: string; messages: { role: string; content: string }[]; raw: string; task?: string }[] = [];
  let open_ = 0, most = 0;
  const s = createServer((req, res) => {
    if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: models.map((id) => ({ id, context_length: 32_000 })) }));
    let raw = '';
    most = Math.max(most, ++open_);
    req.on('data', (d) => (raw += d)).on('end', async () => {
      seen.push({ ...JSON.parse(raw), raw, task: req.headers['x-orrery-task-budget'] as string | undefined });
      const nth = seen.length, a = says(seen.at(-1)!.messages.at(-1)!.content, nth);
      await new Promise((r) => setTimeout(r, 15));
      open_--;
      if (typeof a === 'number') return void res.writeHead(a, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: o.no ?? 'the budget for this job is spent' } }));
      if (o.stops?.(nth)) return void res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`data: ${JSON.stringify({ choices: [{ delta: { content: a } }] })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`data: ${JSON.stringify({ choices: [{ delta: { content: a } }] })}\n\n${receiptFrame({ provider: 'x', node: nth % 2 ? 'Porch Node' : 'Attic Node', model: 'gpt-oss-120b', cost: '0.000100' } as Parameters<typeof receiptFrame>[0])}data: [DONE]\n\n`);
    });
  });
  open.push(s);
  await new Promise<void>((go) => s.listen(0, '127.0.0.1', go));
  return { seen, most: () => most, by: `--router http://127.0.0.1:${(s.address() as AddressInfo).port}` };
}

describe('orrery translate', { skip }, () => {
  writeFileSync(at('letter.txt'), LETTER);
  writeFileSync(at('long.txt'), LONG);

  it('hands back the whole letter with its names in it, and no computer read one', async () => {
    const r = await router((w) => other(w)), got = await run(`$O translate letter.txt --into English ${r.by}`);
    assert.equal(got.code, 0, got.err);
    assert.deepEqual([...new Set(r.seen.map((x) => x.model))], ['gpt-oss-120b']);
    // Written down and not worked out, unless somebody says otherwise.
    assert.deepEqual([...new Set(r.seen.map((x) => x.reasoning_effort))], ['low']);
    for (const x of r.seen) {
      assert.doesNotMatch(x.raw, PRIVATE);
      assert.match(x.messages[0]!.content, /^Translate the text that comes with the question into English: .*stand-ins such as Person A put in their place/s);
      assert.match(x.messages[1]!.content, /^Translate this into English\.\n\n=== \d+ ===\n/);
    }
    assert.match(got.out, /^Hausverwaltung Steinlach GmbH\nLindenstra\u00dfe 14, 10969 Berlin\n\nFrau\nMina Hartwell\nAhornweg 7/);
    assert.match(got.out, /Katrin Vossberg\nHausverwaltung Steinlach GmbH\n$/);
    assert.match(got.out, /1\.374,50 EUR/);
    const err = got.err.replace(/\n {12}/g, ' ');
    assert.match(err, /^ {2}paper +letter\.txt, 11 paragraphs into English$/m);
    assert.match(err, /^ {2}kept here +3 names, a company, .* The nodes read stand-ins such as Person A$/m);
    assert.match(err, /looked up +every number, date and name: all there\. Whether a sentence says the same is more than this can tell/);
    assert.match(err, /paid +\$0\.000100 from your wallet, for 1 answer from Porch Node in \d+ s/);
  });

  it('sends the parts of a long one side by side, and puts them back in order', async () => {
    const r = await router((w) => other(w)), got = await run(`$O translate long.txt --into en ${r.by} --out long.html --budget 0.05 --effort high`);
    assert.equal(got.code, 0, got.err);
    assert.ok(r.most() > 1 && r.most() <= 4, String(r.most()));
    assert.deepEqual([...new Set(r.seen.map((x) => `${x.task} ${x.reasoning_effort}`))], ['0.05 high']);
    const page = readFileSync(at('long.html'), 'utf8');
    assert.deepEqual([...page.matchAll(/lang="en">Absatz (\d+)\./g)].map((m) => Number(m[1])), Array.from({ length: 24 }, (_, i) => i + 1));
    assert.match(got.err, /written +long\.html, both beside each other/);
    assert.match(got.err, new RegExp(`paid +\\$${(r.seen.length / 10_000).toFixed(6)} from your wallet, for ${r.seen.length} answers from 2 computers in \\d+ s`));
    assert.match(got.err, new RegExp(`${r.seen.length} of ${r.seen.length} +paragraphs \\d+ to \\d+`));
    assert.equal(got.out, '');
    const again = await run(`$O translate long.txt --into en ${r.by} --out long.html`);
    assert.deepEqual([again.code, /long\.html is there already/.test(again.err)], [1, true]);
  });

  it('names the paragraph to look at when a number came back as another one', async () => {
    const r = await router((w) => other(w).replace('1.374,50', '1.347,50')), got = await run(`$O translate letter.txt --into English ${r.by} --out letter-en.txt`), json = await run(`$O translate letter.txt --into English ${r.by} --json`);
    assert.equal(got.code, 0, got.err);
    assert.match(got.err.replace(/\n {12}/g, ' '), /Look at this one again:\s+paragraph 6: 1\.374,50 is not in the translation\. 1\.347,50 is in the translation and not in the original/);
    assert.match(readFileSync(at('letter-en.txt'), 'utf8'), /1\.347,50/);
    const j = JSON.parse(json.out) as { into: string; paragraphs: { from: string; to: string; look: string[] }[] };
    assert.deepEqual([j.into, j.paragraphs.length, j.paragraphs.filter((p) => p.look.length).length, json.err], ['English', 11, 1, '']);
  });

  it('keeps what came back when the rest did not, says what is missing, and exits with 1', async () => {
    const r = await router((w, nth) => (nth > 3 ? 402 : other(w))), got = await run(`$O translate long.txt --into en ${r.by} --out half.txt --budget 0.0003`);
    assert.equal(got.code, 1);
    assert.match(got.err.replace(/\s+/g, ' '), /\d+ paragraphs of 24 are not translated and stand there the way they were: the budget for this job is spent/);
    assert.match(readFileSync(at('half.txt'), 'utf8'), /Hier steht ein/);
    const none = await router(() => 402), no = await run(`$O translate letter.txt --into en ${none.by} --out none.txt`);
    assert.deepEqual([no.code, existsSync(at('none.txt')), none.seen.length <= 4], [1, false, true]);
  });

  it('takes no half of a sentence for all of it when the node is gone in the middle of it', async () => {
    writeFileSync(at('ends.txt'), 'Der Vertrag endet am 31.05.2027. Sie d\u00fcrfen schriftlich widersprechen. Wenn Sie das nicht tun, ziehen Sie aus.');
    const half = '=== 1 ===\nThe contract ends on May 31, 2027. You may object in writing. If you do', r = await router((w, nth) => (nth === 1 ? half : other(w)), undefined, { stops: (nth) => nth === 1 }), got = await run(`$O translate ends.txt --into en ${r.by}`);
    assert.deepEqual([got.code, r.seen.length, /If you do/.test(got.out)], [0, 2, false], got.err);
    const gone = await router(() => half, undefined, { stops: () => true }), no = await run(`$O translate ends.txt --into en ${gone.by}`);
    assert.equal(no.code, 1);
    assert.doesNotMatch(no.out, /If you do/);
  });

  it('asks again without saying how long to think where that is what it was refused for', async () => {
    const r = await router((w, nth) => (nth === 1 ? 400 : other(w)), ['muse'], { no: '"muse" does not support thinking' }), got = await run(`$O translate letter.txt --into en ${r.by}`);
    assert.equal(got.code, 0, got.err);
    assert.deepEqual(r.seen.map((x) => x.reasoning_effort), ['low', ...r.seen.slice(1).map(() => undefined)]);
  });

  it('marks what came back without its number, and says when names cannot be known by their letters', async () => {
    writeFileSync(at('one.txt'), '\u0423\u0432\u0430\u0436\u0430\u0435\u043c\u044b\u0439 \u0418\u0432\u0430\u043d, \u043f\u043e\u0434\u043f\u0438\u0448\u0438\u0442\u0435 \u0444\u043e\u0440\u043c\u0443.');
    const r = await router(() => 'I am sorry, but I cannot help with that request.'), got = await run(`$O translate one.txt --into en ${r.by}`), err = got.err.replace(/\s+/g, ' ');
    assert.equal(got.code, 0, got.err);
    assert.match(err, /Names are looked for in Latin letters only, and this paper is written in others\./);
    assert.match(err, /Look at this one again: paragraph 1: it came back without its number, so it may be a remark and not the translation/);
  });

  it('goes through a site that pays, sealed, and says who paid', async () => {
    const net = await network(['Porch Node'], open);
    net.nodes[0]!.answers = (m) => other(m.at(-1)!.content.replace(/^[\s\S]*?(?==== \d+ ===\n)/, ''));
    const got = await run(`$O translate letter.txt --into English ${net.by}`);
    assert.equal(got.code, 0, got.err);
    assert.doesNotMatch(JSON.stringify(net.nodes[0]!.whole), PRIVATE);
    assert.doesNotMatch(net.held.join('\n'), /Hartwell|Miete|English/);
    assert.match(net.lookups[0]!, /"to":"gpt-oss-120b"/, 'the larger model is asked for first');
    assert.match(got.out, /Frau Hartwell,/);
    assert.match(got.err.replace(/\n {12}/g, ' '), /paid +\$0\.000\d+ by 127\.0\.0\.1:\d+, for \d answers? from Porch Node/);
  });

  it('shows the words as they would go with --look, and asks nobody', async () => {
    const got = await run('$O translate letter.txt --into English --look --router http://127.0.0.1:1');
    assert.equal(got.code, 0, got.err);
    assert.doesNotMatch(got.out, PRIVATE);
    assert.match(got.out, /^=== 1 ===\nCompany A\n/);
    assert.match(got.err, /Person A {2}Mina Hartwell/);
    assert.match(got.err, /Nothing was sent/);
  });

  it('takes a paper from a pipe too, and does not wait for one that nobody sends', async () => {
    const r = await router((w) => other(w)), got = await run(`cat letter.txt | $O translate --into English ${r.by}`), none = await run(`$O translate --into English ${r.by}`);
    assert.deepEqual([got.code, /Frau Hartwell,/.test(got.out), /the paper, 11 paragraphs into English/.test(got.err)], [0, true, true], got.err);
    assert.deepEqual([none.code, /name the paper to translate/.test(none.err), r.seen.length], [1, true, 1]);
  });

  it('says what is wrong with a command before anybody is asked', async () => {
    writeFileSync(at('empty.txt'), '  \n');
    const r = await router((w) => other(w));
    for (const [line, why] of [
      ['letter.txt long.txt', /one paper at a time/], ['nowhere.pdf', /nowhere\.pdf could not be opened/], ['empty.txt', /has no words in it to read/], ['letter.txt --into Klingon', /--into takes a language/], ['letter.txt --into', /--into names the language/],
      ['letter.txt --out', /--out names the file to write/], ['letter.txt --budget lots', /--budget takes the most/], ['letter.txt --effort quick', /low, medium or high/], ['letter.txt --invite abc', /--invite goes with --paid-by/],
    ] as const) {
      const got = await run(`$O translate ${line} ${r.by}`);
      assert.equal(got.code, 1, line);
      assert.match(got.err.replace(/\s+/g, ' '), why, line);
    }
    assert.equal(r.seen.length, 0);
    const off = await run('$O translate letter.txt --router http://127.0.0.1:1');
    assert.match(off.err.replace(/\s+/g, ' '), /no router answers at .* or let a site pay for a short one: .*orrery.* translate letter\.pdf --into English --paid-by orrerynode\.com/);
  });
});

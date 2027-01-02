import { test, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CA, NPM_PACKAGE, REPO_URL, ROUTER_URL, X_URL } from '../../web/src/brand.ts';
import { ASK_LINE, FREE_ROUTER, PY_IMPORT } from '../../web/src/lib/askline.ts';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { OTHERS, PROOF_READ, READ, ROWS } from '../../web/src/lib/compare.ts';
import { PAIRS } from '../../web/src/lib/pairs.ts';
import { ORRERY_FACTS } from '../../web/src/lib/facts.ts';
import { ASKS } from '../../web/src/lib/free.ts';
import { GENESIS_WEEK } from '../../web/src/lib/genesis-rows.ts';
import { aboutUs, FACTS, factsFor, MOST, pagesOf, withFacts } from '../../web/src/lib/itself.ts';
import { NEWCOMER_DAYS } from '../../web/src/lib/newcomers.ts';
import { PAGES } from '../../web/src/lib/pages.ts';
import { LONGEST } from '../../web/src/lib/passon.ts';
import { ABOUT_US, QUESTIONS } from '../../web/src/lib/questions.ts';
import { QUESTION_BYTES } from '../../web/src/lib/sealbox.ts';

const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const says = (name: string) => FACTS.find((f) => f.name === name)!.says;
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
const sent = (r: ReturnType<typeof requestFitting>) => r.messages.map((m) => m.content);
const first = (q: string, before: string[] = []) => factsFor(q, before)[0]?.name;

describe('what the site says about itself', () => {
  it('leads to pages and parts of the docs that are there', () => {
    const docs = src('app/docs/page.tsx'), paths = PAGES.map((p) => p.path);
    for (const f of FACTS) {
      const [path, part] = f.go.split('#');
      assert.ok(paths.includes(path!), `${f.go} is a page`);
      if (part) assert.ok(docs.includes(`id="${part}"`), `${f.go} is in the docs`);
    }
    for (const [, at] of FACTS.map((f) => f.says).join(' ').matchAll(/orrerynode\.com(\/[\w-]+)/g)) assert.ok(paths.includes(at!), `${at} is a page`);
    assert.equal(new Set(FACTS.map((f) => f.name)).size, FACTS.length);
  });

  it('has the numbers the site goes by', () => {
    assert.ok(says('Asking for free').includes(`${ASKS.questions} questions every ${ASKS.minutes} minutes`));
    assert.ok(says('Asking for free').includes(`${LONGEST.question / 1024} KB`));
    assert.ok(says('Running a node').includes(`first ${NEWCOMER_DAYS} days`));
    assert.ok(says('The $OREY token').includes(CA!));
    const at = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
    assert.ok(says('The Genesis week').includes(`${at(GENESIS_WEEK.from)} to ${at(GENESIS_WEEK.to)}, 2026, 13:00 UTC`));
    const seed = JSON.parse(readFileSync(new URL('../deploy/seed-provider.json', import.meta.url), 'utf8')) as { holder: { tiers: { share: number; off: number }[] } };
    assert.ok(says('The $OREY token').includes(seed.holder.tiers.map((t, i) => `${t.off / 100}% less from ${t.share / 100}%${i ? '' : ' of the supply'}`).join(', ')), 'the seed node\u2019s own holder prices');
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    for (const [flag, is] of [['deposit', '2'], ['daily-cap', '5']]) { assert.ok(cli.includes(`flag('${flag}', '${is}')`)); assert.match(says('Paying from your own wallet'), new RegExp(`\\$${is} `)); }
  });

  it('has the commands, addresses and names there are', () => {
    const install = says('Installing it');
    assert.ok(install.includes(FREE_ROUTER) && install.includes(ROUTER_URL) && install.includes(NPM_PACKAGE));
    assert.ok(install.includes(ASK_LINE.slice(0, ASK_LINE.indexOf('"'))));
    assert.ok(says('From a program').includes(PY_IMPORT));
    assert.ok(says('With the tools you have').includes(ROUTER_URL));
    for (const name of ['Who builds it', 'When something fails']) assert.ok(says(name).includes(REPO_URL!.replace('https://', '')));
    assert.ok(says('When something fails').includes(`@${X_URL!.split('/').at(-1)}`));
    const node = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { engines: { node: string } };
    assert.ok(install.includes(`Node.js ${node.engines.node.match(/\d+/)![0]} or later`));
    for (const c of ['withdraw', 'leave']) assert.ok(existsSync(new URL('../src/suggest.ts', import.meta.url)) && readFileSync(new URL('../src/suggest.ts', import.meta.url), 'utf8').includes(`'${c}'`));
  });

  it('says what it cannot do as plainly as what it can, and promises nothing', () => {
    const all = FACTS.map((f) => f.says).join('\n');
    assert.match(says('Who can read a question'), /^The node that answers reads it\./);
    assert.match(says('What a node earns'), /nobody can promise an amount/);
    assert.match(says('What the token will do'), /^Nobody at Orrery promises a price, a return or a date/);
    assert.match(says('Whether to trust it'), /has not had an outside audit yet/);
    assert.match(says('What it lacks'), /none of the closed ones.*does read the question.*has not had an outside audit yet/);
    assert.match(says('What is kept'), /what its operator keeps is up to them/);
    assert.match(says('Next to the others'), /none of the four is Orrery\u2019s alone\. All four together are\./, 'nothing in it is called ours alone');
    assert.match(says('The Genesis week'), /13:00 UTC, and is over\..*A node that starts after it is paid in USDC/);
    assert.doesNotMatch(all, /\b(?:guarantee[ds]?|risk-free|untraceable|anonymous|unhackable|quantum-safe|nobody can read|the first (?:network|one|to)|the only network|APY|will rise)\b/i);
    assert.doesNotMatch(all, /[\u2014\uac00-\ud7a3]/);
  });
});

describe('a question about it', () => {
  it('takes the line it asks for along, first', () => {
    for (const [q, name] of [
      [ABOUT_US, 'What Orrery is'], ['what is this', 'What Orrery is'], ['How does it work?', 'How an answer comes about'], ['Who can read my question?', 'Who can read a question'], ['do you store my questions?', 'What is kept'],
      ['Is this free?', 'Asking for free'], ['how do i start a node on my mac', 'Running a node'], ['Can I make money with my GPU?', 'What a node earns'], ['what hardware do I need to run a node', 'What a node needs'],
      ['What is $OREY?', 'The $OREY token'], ['should I buy OREY', 'What the token will do'], ['Who made this?', 'Who builds it'], ['Is Orrery a scam?', 'Whether to trust it'], ['orrery vs antseed', 'Next to AntSeed'], ['how does orrery compare to the others', 'Next to the others'], ['whats the catch', 'What it lacks'], ['Is there a catch?', 'What it lacks'], ['why is it called Orrery', 'The name'],
    ] as const) assert.equal(first(q), name, q);
    for (const q of ['What is Orrery?', 'orrery', 'tell me about $OREY and nodes and prices and privacy and safety']) { const n = factsFor(q).length; assert.ok(n >= 2 && n <= MOST, `${q}: ${n}`); }
  });

  it('is told from one about something else', () => {
    for (const q of [...QUESTIONS, 'Is it safe to eat eggs past the date?', 'who built the pyramids', 'Can my employer read my email?', 'who sees my medical records at work?', 'can you keep it under 50 words: what is inflation', 'how does photosynthesis work', 'What is a node in a graph?', 'Should I buy a house or rent?', 'How do I make money online?', 'What is Solana?']) {
      assert.equal(aboutUs(q), false, q);
      assert.deepEqual(factsFor(q), []);
    }
  });

  it('goes on in a follow-up, which has its own line and what the question before it was about', () => {
    assert.equal(first('and what does it earn?', ['How do I run a node?']), 'What a node earns');
    assert.equal(first('why?', ['Is Orrery free?']), 'Asking for free');
    assert.deepEqual(factsFor('and what if he says no?', [QUESTIONS[0]]), []);
    assert.equal(first('By the way, who can read this question?', [QUESTIONS[0]]), 'Who can read a question', 'a talk about something else can turn to it');
  });

  it('has the table of /compare with it when it names another project, and nothing said of that project that the table does not say', () => {
    for (const [q, i] of [['orrery vs venice', 0], ['why orrery and not VVV?', 0], ['is $OREY better than AntSeed', 1], ['Orrery or Surplus?', 2], ['How does Orrery compare with Chutes?', 3]] as const) {
      const [f] = factsFor(q), p = PAIRS.find((x) => x.n === i)!;
      assert.deepEqual([f!.name, f!.go], [`Next to ${OTHERS[i].name}`, `/compare/${p.slug}`], q);
      const cells = [...ROWS.flatMap((r) => [r.asks, r.theirs[i].says, r.ours]), ...p.theirs.map((t) => t.says), ...p.ours, READ, PROOF_READ];
      for (const c of cells) assert.ok(f!.says.includes(c), `${q}: ${c}`);
      const left = cells.sort((a, b) => b.length - a.length).reduce((t, c) => t.split(c).join(''), f!.says).replaceAll(OTHERS[i].name, '').replaceAll('Orrery', '');
      assert.match(left, /^[\s\p{P}]*Read in \u2019s own documentation on [\s\p{P}]* on [\s\p{P}/]*is the better pick for: [\s\p{P}]*is the better pick for: [\s\p{P}]*$/u, 'the cells and what holds them together');
      assert.ok(sent(requestFitting(QUESTION_BYTES, 'n'.repeat(60), q, [], null, (x, most) => withFacts(x, factsFor(q), most)))[1]!.includes(f!.says), 'all of it fits in the box of a short question');
    }
    const all = factsFor('how does orrery compare to the others')[0]!.says;
    OTHERS.forEach((o, i) => { for (const r of [0, 2, 3]) assert.ok(all.includes(ROWS[r]!.theirs[i]!.says), `${o.name}, ${ROWS[r]!.asks}`); });
    assert.deepEqual(factsFor('orrery vs venice vs antseed vs surplus vs chutes').map((f) => f.name), OTHERS.map((o) => `Next to ${o.name}`));
    // "Which is cheaper?" is still about the two, and a question of its own is not.
    assert.equal(first('which is cheaper?', ['orrery vs venice']), 'Next to Venice');
    assert.equal(first('and chutes?', ['orrery vs venice']), 'Next to Chutes');
    assert.equal(first('how do I run a node?', ['orrery vs venice']), 'Running a node');
    for (const q of ['what to do in Venice in March?', 'was there a budget surplus?', 'do parachutes and chutes differ?']) assert.deepEqual(factsFor(q), [], q);
    assert.match(src('components/Pair.tsx'), /href=\{`\/try#q=\$\{encodeURIComponent\(`How does \$\{NAME\} compare with \$\{name\}\?`\)\}`\}/, 'and the page of each has it to press');
  });

  it('is sealed with those lines behind the message every question begins with, in the same size of box', () => {
    const about = (q: string) => (x: string, most: number) => withFacts(x, factsFor(q), most);
    for (const q of [ABOUT_US, 'What is Orrery? ' + '\ud55c'.repeat(380), 'orrery ' + '"'.repeat(390), 'orrery ' + '\u{1F511}'.repeat(196)]) {
      const r = requestFitting(QUESTION_BYTES, 'n'.repeat(60), q, [], null, about(q)), [system, asked] = sent(r) as [string, string];
      assert.ok(bytes(r) <= QUESTION_BYTES, `${bytes(r)} bytes`);
      assert.equal(system, ORRERY_FACTS);
      assert.equal((r as { alike?: number }).alike, 1);
      assert.ok(asked.endsWith(`My question: ${q}`), 'the question comes last, whole');
      assert.ok(asked.includes(`- ${factsFor(q)[0]!.name}: ${factsFor(q)[0]!.says}`), 'and the closest line is there whatever the question takes');
    }
    const talk = sent(requestFitting(16_384, 'muse', 'and how much?', [{ q: ABOUT_US, a: 'A network.' }], null, about('and how much is Orrery?')));
    assert.deepEqual(talk.slice(1, 3), [ABOUT_US, 'A network.'], 'the lines go once, with the newest question');
    assert.match(talk[3]!, /My question: and how much\?$/);
    // With a file the question is about the file.
    assert.doesNotMatch(sent(requestFitting(16_384, 'muse', ABOUT_US, [], { name: 'a.txt', text: 'Some words.' }, about(ABOUT_US)))[1]!, /says about Orrery/);
    assert.equal(sent(requestFitting(QUESTION_BYTES, 'muse', QUESTIONS[0], []))[1], QUESTIONS[0], 'any other question goes as it always did');
  });

  it('shows where the answer is from, each page once', () => {
    assert.deepEqual(pagesOf(factsFor(ABOUT_US)).map((p) => p.go), ['/docs', '/private', '/docs#free'], 'what it is, who reads it, what it takes to ask');
    const two = FACTS.filter((f) => f.go === '/private');
    assert.ok(two.length > 1);
    assert.equal(pagesOf(two).length, 1);
    assert.equal(pagesOf(FACTS).length, 3);
    for (const c of ['AskBar', 'TryBox']) assert.match(src(`components/${c}.tsx`), /<ReadOn pages=\{run\.pages\} \/>/);
    assert.match(src('components/AskBar.tsx'), /\{!file && <div className="bar__qs">\{\[ABOUT_US, \.\.\.MORE\]\.map\(/, 'and the first screen offers to ask it');
  });

  it('is picked in the browser, which loads the lines for every question alike', () => {
    const ask = src('lib/asksealed.ts');
    assert.match(ask, /await Promise\.all\(\[import\('\.\/sealbox\.ts'\), import\('\.\/itself\.ts'\)\]\)/);
    assert.doesNotMatch(ask, /^import \{[^}]*\} from '\.\/itself\.ts'/m, 'only its type is there before');
    const own = src('lib/itself.ts');
    assert.doesNotMatch(own, /fetch\(|localStorage|sessionStorage|navigator\.|document\.|window\.|import\(/);
    assert.deepEqual([...own.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]), ['./closest.ts', './compare.ts', './pairs.ts']);
    for (const f of ['compare', 'pairs']) assert.doesNotMatch(src(`lib/${f}.ts`), /fetch\(|localStorage|sessionStorage|navigator\.|document\.|window\.|import\(/);
  });
});

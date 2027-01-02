import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { attachWords, clausesOf, FILE_BYTES, isLong, leaving, partFor, questionsFor, wentWith, withFile } from '../../web/src/lib/attach.ts';
import { VERSION_QUESTIONS } from '../../web/src/lib/questions.ts';
import { NOW } from '../../web/src/lib/clauses.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { pdfText } from '../../web/src/lib/papers.ts';
import { versionsOf } from '../../web/src/lib/twice.ts';
import { compared, shownWords, told, without, wordsBetween, type Compared } from '../../web/src/lib/versions.ts';
import { changesText, contractLines, near, versionsIn } from '../src/letter.ts';

// Two versions of one contract. Everybody and every firm in these is made up.
const web = (p: string) => new URL(`../../web/${p}`, import.meta.url), src = (p: string) => readFileSync(web(p), 'utf8');
const LEASE = `RESIDENTIAL LEASE AGREEMENT

This Lease is made between Harbor Row Properties LLC ("Landlord") and Nina Petrova ("Tenant") for the apartment at 18 Harbor Street, Apt 5.

1. Term. The lease begins on February 1, 2027 and ends on January 31, 2028. This Lease shall automatically renew for successive one-year terms unless either party gives sixty (60) days' written notice.

2. Rent. The rent is $1,850.00 a month, due on the first. Landlord may increase the rent on renewal by giving thirty days' written notice.

3. Late payment. A late fee of $75.00 is due if rent is not received by the fifth day of the month.

4. Security deposit. Tenant pays a deposit of $1,850.00. The deposit is returned within 30 days after Tenant moves out, less the cost of repairs beyond normal wear.

5. Repairs. Landlord keeps the heating, plumbing and roof in working order.

6. Pets. No pets are allowed without Landlord's consent in writing.

7. Leaving early. If Tenant moves out before the end of the term, Tenant pays an early termination fee equal to two months' rent.

8. Entry. Landlord may enter with 24 hours' notice, and without notice in an emergency.`;
const FREELANCE = `INDEPENDENT CONTRACTOR AGREEMENT
between Brightwell Media GmbH (the "Client") and Lea Sommer (the "Contractor").
Section 1. Services. The Contractor will design a website as described in Exhibit A.
Section 2. Fees. The Client pays 9,000 EUR in three parts.
Section 3. Ownership. The Contractor hereby assigns to the Client all right, title and interest in the work product.
Section 4. Restriction. For 12 months after the end of this Agreement the Contractor shall not solicit any customer of the Client.
Section 5. Termination. Either party may terminate this Agreement with 14 days' prior written notice.
Section 6. Law. The courts of Hamburg have exclusive jurisdiction.`;
const pdf = (n: string) => pdfText(new Uint8Array(readFileSync(web(`public/samples/${n}`))));
const said = (c: Compared | null) => c!.changes.map((x) => `${x.how} ${x.at}: ${shownWords(x.words).map((w) => (w.s === '=' ? w.say : `[${w.s}${w.say}]`)).join(' ')}`);
const none = (was: string, now: string, why: string) => assert.deepEqual([compared(was, now)?.changes, said(compared(was, now))], [[], []], why);
/** The same words in other lines, as another program would write them. */
const wrapped = (t: string, n: number) => t.split('\n').map((l) => l.replace(new RegExp(`(.{${n - 20},${n}}) `, 'g'), '$1\n')).join('\n');

/** What this process has worked so far, in ms. A clock on the wall also counts what else the computer was doing. */
const worked = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1_000; };

describe('what was changed between two versions of a contract', () => {
  it('is found in two real PDFs, all of it and nothing else', async () => {
    const [a, b] = await Promise.all([pdf('job-offer.pdf'), pdf('job-offer-back.pdf')]), c = compared(a, b)!;
    assert.deepEqual(said(c).map((s) => s.slice(0, s.indexOf(':'))), ['changed 4.3', 'changed 6.2', 'new 11.3', 'gone 12.4', 'changed 14.1', 'changed 15.1']);
    assert.match(said(c)[0]!, /resigns for any reason before \[-eighteen\] \[\+thirty-six\] months have passed/);
    assert.match(said(c)[4]!, /\[-either side\] \[\+the Employee\] may end the employment by giving \[-four\] \[\+twelve\] weeks' notice/);
    assert.deepEqual([c.same, c.renumbered], [65, 0]);
    // The other way round it is the same six, taken out where they were new.
    assert.deepEqual(said(compared(b, a)).map((s) => s.slice(0, s.indexOf(':'))), ['changed 4.3', 'changed 6.2', 'gone 11.3', 'new 12.4', 'changed 14.1', 'changed 15.1']);
    none(a, a, 'a contract against itself');
  });

  it('is not what another program does to the lines, the pages or the marks', async () => {
    const a = await pdf('job-offer.pdf');
    for (const n of [50, 64, 81]) none(a, wrapped(a, n), `lines of ${n}`);
    const pages = wrapped(a, 70).split('\n').flatMap((l, i) => (i && i % 30 === 0 ? [l, 'Fenwick Lane Studios', `Page ${i / 30} of 7`] : [l])).join('\n');
    none(a, pages, 'a firm\u2019s name and a number on every page');
    none(pages, a, 'the same the other way');
    none(LEASE, LEASE.replaceAll("'", '\u2019').replace(/"(\w+)"/g, '\u201c$1\u201d').replace('one-year', 'one\u2011year'), 'marks of another shape');
    none(LEASE, LEASE.replace('working order', 'work-\ning order'), 'a word broken at the end of a line');
    // Numbers that Word counts by itself are not in the words of a file.
    const bare = compared(LEASE, LEASE.replace(/^\d\. /gm, ''))!;
    assert.deepEqual([bare.changes, bare.renumbered], [[], 0]);
  });

  it('says which clauses only have another number', () => {
    const now = LEASE.replace('6. Pets.', '6. Smoking. Nobody may smoke in the apartment.\n\n7. Pets.').replace('7. Leaving', '8. Leaving').replace('8. Entry', '9. Entry'), c = compared(LEASE, now)!;
    assert.deepEqual([said(c), c.renumbered], [['new 6: [+Smoking. Nobody may smoke in the apartment.]'], 3]);
  });

  it('shows a sum, a date or one small word', () => {
    const now = LEASE.replace('$1,850.00 a month', '$1,950.00 a month').replace('January 31, 2028', 'January 31, 2029').replace('may enter with', 'may enter without').replace('No pets are', 'Pets are');
    assert.deepEqual(said(compared(LEASE, now)), [
      'changed 1: Term. The lease begins on February 1, 2027 and ends on January 31, [-2028.] [+2029.] This Lease shall automatically renew for successive one-year terms \u2026',
      'changed 2: Rent. The rent is [-$1,850.00] [+$1,950.00] a month, due on the first. Landlord may increase \u2026',
      'changed 6: Pets. [-No pets] [+Pets] are allowed without Landlord\'s consent in writing.',
      'changed 8: Entry. Landlord may enter [-with] [+without] 24 hours\' notice, and without notice in an emergency.',
    ]);
  });

  it('is asked only of two versions of one contract', async () => {
    const a = await pdf('job-offer.pdf'), story = 'It was a long year.\n\nShe paid the rent and went home.\n\nNobody asked.\n\nThe end.';
    for (const [x, y] of [[LEASE, FREELANCE], [a, LEASE], [a, FREELANCE], [story, story], [LEASE, ''], ['', LEASE], [story, LEASE]]) assert.equal(compared(x!, y!), null, `${x!.slice(0, 20)} | ${y!.slice(0, 20)}`);
    assert.equal(versionsIn('Nina: we have an agreement\nTom: do we\nNina: yes', LEASE), null, 'a chat is no version');
  });

  it('puts the words of both versions back together, whatever was done to them', () => {
    let seed = 7;
    const roll = (n: number) => { seed = (seed * 48_271) % 2_147_483_647; return seed % n; };
    const words = LEASE.split(/\s+/).filter(Boolean), flat = (s: string) => s.replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 300; i += 1) {
      const from = roll(words.length - 30), was = words.slice(from, from + 5 + roll(25)), now = was.flatMap((w) => (roll(6) ? [w] : roll(2) ? [] : [w, words[roll(words.length)]!]));
      const parts = wordsBetween(was, now);
      assert.equal(flat(without(parts, '-')), now.join(' '));
      assert.equal(flat(without(parts, '+')).replace(/[- ]/g, ''), was.join('').replace(/-/g, ''));
      assert.ok(parts.every((p, k) => p.say && p.s !== parts[k - 1]?.s), JSON.stringify(parts));
    }
  });

  it('takes no time over a very long one', () => {
    const long = (n: number, w: string) => `MASTER SERVICE AGREEMENT\n\n${Array.from({ length: n }, (_, i) => `${1 + (i % 90)}.${1 + Math.floor(i / 90)} The ${w} number ${i} of this part shall ${['pay', 'send', 'keep', 'return'][i % 4]} what was agreed under it within ${i % 28} days, and not later than the date named beside it in the list.`).join('\n\n')}`;
    const t = worked(), c = compared(long(1_500, 'supplier'), long(1_500, 'supplier').replaceAll('within 7 days', 'within 70 days'))!;
    assert.ok(c.changes.length >= 50 && c.changes.every((x) => x.how === 'changed'), `${c.changes.length}`);
    compared(long(1_200, 'supplier'), long(1_200, 'customer of the other one'));
    assert.ok(worked() - t < 4_000, `${worked() - t} ms`);
  });
});

describe('a question about a contract that came back changed', () => {
  const now = LEASE.replace('two months\' rent', 'four months\' rent').replace('Nina Petrova', 'Nina Petrova and Tolu Adeyemi').replace('5. Repairs. Landlord keeps the heating, plumbing and roof in working order.\n\n', '');
  const both = () => versionsOf(attachWords('lease.pdf', LEASE), attachWords('lease back.pdf', now))!;

  it('carries what was changed on top of the newer version, and says what it is', () => {
    const f = both();
    assert.deepEqual([f.name, f.twice, f.pair!.was.name, f.pair!.now.name], ['lease back.pdf', true, 'lease.pdf', 'lease back.pdf']);
    assert.match(f.text, /^This contract was sent a second time with changes\. 3 clauses are different from the version before:\n- A clause was changed\.\n {2}Before: This Lease is made/);
    assert.match(f.text, /\n- Clause 5 was taken out\. It said: Repairs\. Landlord keeps the heating, plumbing and roof in working order\.\n- Clause 7 was changed\.\n {2}Before: .*two months' rent\.\n {2}Now: .*four months' rent\.\n\nThe contract as it is now:\nRESIDENTIAL LEASE/);
    assert.ok(f.text.endsWith(now));
    assert.match(withFile('Hm?', f), /^Hm\?\n\nThe contract I am reading, and what was changed in it:\nThis contract was sent/);
    assert.match(told(compared(LEASE, LEASE)!, LEASE), /^This contract was sent a second time, and every clause says the same words as before\.\n\nThe contract as it is now:\nRESIDENTIAL/);
  });

  it('leaves without the names, those of the older version too', () => {
    const f = keepBack(versionsOf(attachWords('a', LEASE.replace('Nina Petrova', 'Zuzana Kova\u010d')), attachWords('b', now))!), out = leaving(f), went = wentWith(f, 'What did Nina Petrova sign?');
    assert.deepEqual(Object.keys(out).sort(), ['name', 'text', 'twice'], 'neither version nor the list goes along');
    for (const s of ['Petrova', 'Adeyemi', 'Kova\u010d', 'Harbor Street']) assert.ok(!out.text.includes(s) && !went.includes(s), `${s} in ${went.slice(0, 300)}`);
    assert.equal(out.text.split(NOW).length, 2);
  });

  it('keeps what somebody chose to keep back in the version before', () => {
    const was = keepBack(attachWords('a', LEASE)), own = { kind: 'word' as const, as: '[word 1]', show: 'Smoking', words: ['roof'] }, sent = was.hidden.map((h) => (h.show.includes('Nina') ? { ...h, go: true as const } : h));
    const f = keepBack(both(), [...sent, own, { ...own, as: '[word 2]', words: ['nowhere in it'] }]);
    assert.ok(f.hidden.some((h) => h.as === '[word 1]') && !f.hidden.some((h) => h.as === '[word 2]'));
    assert.equal(f.hidden.find((h) => h.show.includes('Nina'))?.go, true);
    assert.equal(new Set(f.hidden.map((h) => h.as)).size, f.hidden.length);
  });

  it('holds the newest of three against the one before it, and nothing that is no paper', () => {
    const third = attachWords('third.pdf', now.replace('$75.00', '$95.00')), f = versionsOf(both(), third)!;
    assert.deepEqual([f.pair!.was.name, f.pair!.found.changes.map((c) => c.at)], ['lease back.pdf', ['3']]);
    const plain = attachWords('a', LEASE);
    for (const odd of [{ chat: true as const }, { page: true as const }, { mail: [] }]) assert.equal(versionsOf(plain, { ...attachWords('b', now), ...odd }), null);
    assert.equal(versionsOf(plain, attachWords('c', FREELANCE)), null);
  });

  it('brings all that was changed when the contract is too long for one question, and the lines read too late', async () => {
    const pad = Array.from({ length: 120 }, (_, i) => `${20 + i}. Annex ${i}. The parties keep a list of the things in room ${i} and sign it again whenever one of them asks for that.`).join('\n\n');
    const f = versionsOf(attachWords('a', `${LEASE}\n\n${pad}`), attachWords('b', `${now}\n\n${pad}`))!;
    assert.ok(isLong(f));
    const part = partFor('What is in room 97?', f);
    assert.match(part, /^This contract was sent a second time with changes\. 3 clauses/);
    assert.match(part, /four months' rent[\s\S]*\n\nThe contract as it is now:\nLines picked out of all of it:\n1 This Lease shall automatically renew[\s\S]*The parts closest to the question:\n[\s\S]*room 97 /);
    assert.ok(new TextEncoder().encode(JSON.stringify(part)).length <= FILE_BYTES + 2, `${part.length}`);
    assert.ok(clausesOf(f).every((c) => now.replace(/\s+/g, ' ').includes(c.say.replace(/^\u2026 | \u2026$/g, ''))), 'the lines are those of the newer version, and none is of the list on top');
    // Everything changed: as much of it as fits, and how many more there are.
    const every = versionsOf(attachWords('a', `${LEASE}\n\n${pad}`), attachWords('b', `${LEASE}\n\n${pad.replaceAll('sign it again whenever', 'sign it once a year or whenever')}`))!;
    assert.match(every.text, /\nAnd \d+ more\.\n\nThe contract as it is now:\n/);
    assert.ok(new TextEncoder().encode(every.text.slice(0, every.text.indexOf(NOW))).length < 5_400);
  });

  it('reads the same in a terminal, marked the way git marks words', async () => {
    const v = versionsIn(await pdf('job-offer.pdf'), await pdf('job-offer-back.pdf'))!, text = changesText(v.found, 80);
    assert.match(text, /^ {2}changed {4}4\.3 {3}\u2026 If the Employee resigns for any reason before \[-eighteen-\]\n {19}\{\+thirty-six\+\} months/);
    assert.match(text, /\n\n {2}taken out {2}12\.4 {2}\[-Nothing is owed under 12\.3/);
    assert.ok(text.split('\n').every((l) => l.length < 80), text);
    const ink = { grey: (s: string) => `<x>${s}</x>`, green: (s: string) => `<g>${s}</g>` }, painted = changesText(v.found, 80, ink);
    assert.equal(painted.replace(/<\/?[xg]>/g, ''), text);
    assert.match(painted, /<x>\[-eighteen-\]<\/x>\s+<g>\{\+thirty-six\+\}<\/g> months/);
    for (const l of painted.split('\n')) assert.ok(!/^\s*(?:in its advertising|further payment)/.test(l), `a line in the middle of what is new keeps its colour: ${l}`);
    const offer = ['EMPLOYMENT AGREEMENT', '1. Pay. The Company pays $98,000 a year.', '2. Bonus. A bonus of $8,000 is repaid if the Employee leaves within a year.', '3. Notice. Either side gives two weeks\u2019 notice in writing.', '4. Clients. The Employee keeps the names of clients to himself.', '5. Picture. The Company asks before it shows a picture of the Employee.'].join('\n\n'), bonus = versionsIn(offer, offer.replace('within a year', 'within five years'))!;
    for (const wide of [30, 40, 50, 60, 78, 100]) for (const few of ['[-a year.-]', '{+five years.+}']) assert.ok(changesText(bonus.found, wide).includes(few), `a few words stay together, however narrow the window: ${wide}`);
    const part = near(v.text, 'What about my picture?', 9_000);
    assert.match(part, /^This contract was sent a second time with changes\. 6 clauses/);
    assert.match(part, /\n\nThe contract as it is now:\nLines picked out of all of it:\n4\.3 /);
    assert.ok(Buffer.byteLength(JSON.stringify(part)) - 2 <= 9_000);
    assert.deepEqual(contractLines(v.text), contractLines(await pdf('job-offer-back.pdf')));
  });

  it('is compared by the same code in the browser and in the terminal, which reaches nothing', () => {
    const code = src('src/lib/versions.ts');
    assert.equal(readFileSync(new URL('../src/versions.ts', import.meta.url), 'utf8'), code);
    for (const s of [code, src('src/lib/twice.ts'), src('src/components/Changes.tsx')]) assert.doesNotMatch(s, /fetch\(|https?:|localStorage|sessionStorage|indexedDB|console\./);
  });
});

describe('the page with two versions', () => {
  const use = src(`src/components/useAsk.${['tsx', 'ts'].find((x) => { try { return src(`src/components/useAsk.${x}`); } catch { return false; } })}`), box = src('src/components/TryBox.tsx'), kept = src('src/components/KeptBack.tsx'), shown = src('src/components/Changes.tsx');
  it('takes a second version beside the first, two files at once, and anything else in its place', () => {
    assert.match(use, /isStatement\(now\) \? monthsOf\(\[now\], was\) : \(await import\('@\/lib\/twice'\)\)\.versionsOf\(was, now\)\) \|\| now;/);
    assert.match(use, /sort\(\(x, y\) => x\.lastModified - y\.lastModified\)/, 'the one saved first is the older');
    assert.match(use, /if \(ready\) addFiles\(fs\);/);
    assert.match(box, /onOther=\{addFile\} onMonths=\{addMonths\} onTurn=\{turnAround\}/);
  });
  it('says so when two files dropped together are not two versions of one contract, instead of leaving one out', () => {
    assert.match(use, /if \(!both\) throw new Error\(more\.length \? '[^']+' : `\$\{a!\.name\} and \$\{b\.name\} do not read as two versions of one contract\./);
    assert.match(use, /setError\(\(e as Error\)\.message\);/);
  });
  it('does the same on the first screen, which shows what was changed one press away', () => {
    const bar = src('src/components/AskBar.tsx');
    assert.match(bar, /= questionsFor\(file\)/);
    assert.equal(questionsFor({ ...attachWords('a', 'Lease agreement'), twice: true }), VERSION_QUESTIONS);
    assert.match(bar, /file\.pair \? 'See what changed' : labs \? 'See what is outside the range' : bill \? 'See what to ask about' : statementOf\(file\) \? 'See what goes out by itself' : resumeOf\(file\) \? 'See its gaps' : rhythmOf\(file\) \? 'See who writes first' : keysOf\(file\) \? 'See what its keys open' : 'See what it reads'/);
    assert.match(bar, /<KeptBack file=\{file\} onChange=\{keepBack\} onMonths=\{addMonths\} onTurn=\{turnAround\} open \/>/);
  });
  it('asks about the changes, shows them for the lines read too late, and says it was no AI that found them', () => {
    assert.match(box, /questionsFor\(file, mail\)/);
    assert.match(kept, /file\.pair && <Changes pair=\{file\.pair\} onTurn=\{onTurn\} \/>/);
    assert.match(kept, /clauses\.length > 0 && !file\.pair/);
    assert.match(shown, /<del [^>]*\}>\{w\.say\}<\/del>/);
    assert.match(shown, /<ins [^>]*\}>\{w\.say\}<\/ins>/);
    assert.match(shown, /Your browser compared them here, with no AI\./);
    assert.match(src('src/app/contract/page.tsx'), /Drop both versions\./);
  });
});

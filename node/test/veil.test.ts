import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { attach, FILE_BYTES, isLong, leaving, wentWith } from '../../web/src/lib/attach.ts';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { alsoFound, alsoIn, findPrivate, keepBack, knownFrom, whoIn } from '../../web/src/lib/findprivate.ts';
import { FIRST, LAST } from '../../web/src/lib/names.ts';
import { LONG_BYTES } from '../../web/src/lib/sealbox.ts';
import { inOtherLetters, listOf, pieces, standIns, staying, unveil, unveiling, veil, type Hidden } from '../../web/src/lib/veil.ts';
import { worked } from './work.ts';

// Names and numbers in a file stay in the browser of whoever asks about it. The computer that answers reads stand-ins.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
/** What somebody might add to a question: the text, what has to stay here, and what has to go along. */
const TEXTS: Record<string, [text: string, stays: string[], goes: string[]]> = {
  'a lab result': [`Patient: Okonkwo, Chidi    DOB: 14 Feb 1987   MRN: 00482913
Ordering physician: Dr. Helena Lindqvist   Riverside Clinic
Collected 12/18/2026 08:42
Test            Result   Range        Flag
Hemoglobin      11.2     13.5 - 17.5  L
Ferritin        9        30 - 400     L
Vitamin D       18.4     30.0 - 100.0 L
TSH             2.31     0.45 - 4.50
Glucose 98 mg/dL 70 - 99, Cholesterol 201 100 - 199
Comment: Dr Lindqvist will call Mr Okonkwo.`, ['Okonkwo', 'Chidi', '14 Feb 1987', '00482913', 'Helena', 'Lindqvist', 'Riverside Clinic'], ['11.2', '13.5 - 17.5', '12/18/2026', 'Vitamin D', 'Glucose', '30 - 400', 'Hemoglobin']],
  'a page of results': [`Blood test, December 21\nZoltan Marlow, seen by Dr. Osei\nTest  Yours  Usual range\nFerritin  9 ng/mL  15 to 150  Low\nBest regards,\nThandeka`, ['Marlow', 'Osei', 'Thandeka'], ['Yours  Usual range', 'Ferritin', '15 to 150', 'December 21']],
'a chat': [`[21/12/2026, 22:14:03] Aoife: did you tell him??
[21/12/2026, 22:15:40] Me: no. Tomasz said wait until January
[21/12/2026, 22:16:02] Aoife: Mateusz Kowalczyk is going to find out from Siobhan anyway
[21/12/2026, 22:17:31] Me: call me 07911 123456`, ['Aoife', 'Tomasz', 'Mateusz', 'Kowalczyk', 'Siobhan', '07911 123456'], ['January', '21/12/2026', '22:14:03']],
  'a CV': [`Yuki Tanaka
yuki.tanaka@mail.example | +81 90-1234-5678 | Osaka, Japan | linkedin.com/in/yukitanaka

EXPERIENCE
Senior Data Analyst, Northwind Traders LLC (2021 - 2026)
- Built dashboards in Python and Tableau, cut reporting time by 40%
- Managed a team of 6 with Fatima El Amrani
EDUCATION
BSc Statistics, Kyoto University, 2016 - 2020`, ['Yuki', 'Tanaka', 'yuki.tanaka@mail.example', '90-1234-5678', 'Northwind', 'Fatima', 'Amrani'], ['Senior Data Analyst', 'Python', 'Tableau', '2021 - 2026', '2016 - 2020', '40%', 'EXPERIENCE']],
  'an invoice': [`INVOICE #2026-00417
Bill to: Marguerite Duval, 27 rue des Lilas, 75011 Paris
From: Atelier Moreau SARL
Item            Qty   Unit     Total
Oak table       1     1,240.00 1,240.00
Chairs          6     185.00   1,110.00
Total due 2,350.00 EUR by 15 January 2027
IBAN FR14 2004 1010 0505 0001 3M02 606`, ['Marguerite', 'Duval', '2026-00417', 'FR14 2004 1010 0505 0001 3M02 606'], ['1,240.00', '2,350.00', 'Oak table', '15 January 2027', 'Total due']],
  'a log': [`2026-12-26T23:59:58.114Z ERROR worker-3 PaymentIntent pi_3Q failed for customer maria.lopez@shop.example ip=203.0.113.77
TypeError: Cannot read properties of null (reading 'total')
    at checkout (/srv/shop/src/cart.ts:118:22)
DATABASE_URL=postgres://shop:Tr0ub4dor@db.internal:5432/shop
API_KEY=ak_live_9f8e7d6c5b4a
retry 3 of 5 in 3000 ms, 1024 MB used, code 500`, ['maria.lopez@shop.example', '203.0.113.77', 'Tr0ub4dor', 'ak_live_9f8e7d6c5b4a'], ['TypeError', 'cart.ts:118:22', '3000 ms', 'code 500', '2026-12-26T23:59:58.114Z']],
  'a court paper': [`IN THE SUPERIOR COURT OF WASHINGTON FOR KING COUNTY
In re the Marriage of: DEVON J. ABERNATHY, Petitioner, and LETICIA ABERNATHY, Respondent.
Case No. 26-3-01482-7 SEA
The Court finds that Mr. Abernathy earns $6,200 per month. The minor child, Noah, resides with Ms. Abernathy. The parties shall exchange the child at 5:00 p.m. on Fridays. Signed by Judge Whitcombe.`, ['ABERNATHY', 'Abernathy', 'LETICIA', 'DEVON', '26-3-01482-7', 'Noah', 'Whitcombe'], ['SUPERIOR COURT', '$6,200', 'Petitioner', 'Fridays', '5:00 p.m.']],
  'plain prose': [`Hope is the last thing you lose. In May the roses rose, and by August the price had doubled. Grant writing is hard. The Bank of England raised rates. New York and Los Angeles disagree. Apple released the iPhone; Google followed. Christmas Eve, Good Friday, Monday. The Great Gatsby is a novel. United States law applies. Section 230 of the Act. Will this work? Mark it down. Rich people, art, and a dawn chorus.`, [], ['Hope', 'May', 'roses rose', 'August', 'Grant', 'New York', 'Los Angeles', 'Apple', 'Google', 'Christmas Eve', 'Great Gatsby', 'United States', 'Will', 'Mark', 'Rich']],
};
const OFFER = `EMPLOYMENT AGREEMENT between Kestrel Labs Inc. (the "Company") and PRIYA RAMAN, of 418 West Alder Street, Apt 4B, Portland, OR 97205.
1. The Employee reports to Grace Holloway.
2. A bonus of $8,000 is repaid in full if Raman leaves within 12 months. Pay goes to account number 0044 1187 2290.
3. Notice goes to Grace Holloway at grace.holloway@kestrel.example or (503) 555-0142. Kestrel may waive it.`;
const file = (text: string, name = 'Priya Raman offer.pdf') => keepBack({ name, text });
const sentOf = (r: ReturnType<typeof requestFitting>) => r.messages.map((m) => m.content);

describe('what is found in a text', () => {
  for (const [what, [text, stays, goes]] of Object.entries(TEXTS)) {
    it(`${what}: ${stays.length ? 'names and numbers that lead to somebody, and not the rest' : 'nothing'}`, () => {
      const f = file(text), sent = veil(f.text, staying(f.hidden));
      assert.deepEqual(stays.filter((s) => sent.includes(s)), [], 'still in it');
      assert.deepEqual(goes.filter((s) => !sent.includes(s)), [], 'gone from it');
      assert.deepEqual(stays.filter((s) => leaving(f).text.includes(s)), [], 'nor does any of them leave');
    });
  }

  it('is one person under each way of writing them, and two people when two share a name', () => {
    const of = (text: string) => findPrivate(text).map((f) => f.words);
    assert.deepEqual(of('Dear Dr. Osei, I am Jordan T. Marlow. JORDAN MARLOW signs. Marlow\u2019s wife, Casey Marlow, does not. Casey knows.'), [['Osei'], ['Jordan T. Marlow', 'JORDAN MARLOW', 'Jordan'], ['Marlow'], ['Casey Marlow', 'Casey']]);
    assert.deepEqual(of('Chen, Priya\nPriya Chen'), [['Chen, Priya', 'Priya Chen', 'Priya', 'Chen']]);
  });

  it('is somebody no list knows, where a sentence or a form says that a name comes', () => {
    const of = (text: string) => findPrivate(text).map((f) => [f.kind, f.show]);
    for (const s of ['Membership of Odalys Brennecke, number 3391', 'This card is issued to Odalys Brennecke.', 'signed on behalf of Odalys Brennecke', 'Payee: Odalys Brennecke', 'the estate of\nOdalys Brennecke']) assert.deepEqual(of(s), [['name', 'Odalys Brennecke']], s);
    assert.deepEqual(of('payable to Copper Heron Printing Ltd'), [['company', 'Copper Heron Printing Ltd']]);
    for (const s of ['Membership of the Gym', 'issued to Class Members', 'leased to Tenant Parties', 'signed by Both Parties', 'care of Magazine Subscriptions', 'a wife of Bath', 'Odalys Brennecke, number 3391']) assert.deepEqual(of(s), [], s);
  });

  it('is somebody whom only another paper in the folder gives away', () => {
    const lease = 'Rent is $1,850. The Lease ends in August.\n\nTenant: Odalys Brennecke\nPremises: the second floor.', gym = 'Marrow Street Gym\n\nOdalys Brennecke, number 3391. The Bicycle Room is open. Brennecke pays on March 3.';
    assert.deepEqual(knownFrom(gym, [gym]), [], 'the gym alone does not say that it is a person');
    assert.deepEqual(knownFrom(gym, [gym, lease]).map((f) => [f.show, f.words]), [['Odalys Brennecke', ['Odalys Brennecke', 'Brennecke', 'Odalys']]]);
    const h = alsoFound(gym, gym, [], [gym, lease]);
    assert.equal(veil(gym, h), 'Marrow Street Gym\n\nPerson A, number 3391. The Bicycle Room is open. Person A pays on March 3.');
    assert.equal(alsoFound(gym, gym, h, [gym, lease]), h, 'once');
    assert.deepEqual(knownFrom('ODALYS BRENNECKE 218 TARROW', [lease]).map((f) => f.words[0]), ['ODALYS BRENNECKE'], 'however it is written');
    const many = Array.from({ length: 2_000 }, (_, i) => `${`Clause ${i} of the Copper Heron rules says what stands in it. `.repeat(60)}`), t0 = worked();
    assert.equal(knownFrom(gym, [...many, lease]).length, 1);
    assert.ok(worked() - t0 < 2_000, `${Math.round(worked() - t0)} ms`);
  });

  it('and is looked up once for a whole folder, however many of its papers mention them', () => {
    const lease = 'LEASE\nTenant: Odalys Brennecke\nRent is $1,850.', gym = 'Marrow Street Gym\nOdalys Brennecke, number 3391', note = 'Odalys Brennecke\u2019s Bicycle Room is open.';
    const who = whoIn([lease, gym, note]);
    assert.equal(who('Odalys Brennecke'), who('ODALYS BRENNECKE'), 'the same finding, not a second one');
    assert.equal(who('Bicycle Room'), undefined);
    for (const text of [gym, note]) assert.deepEqual(alsoFound(text, text, [], who), alsoFound(text, text, [], [lease, gym, note]));
    assert.doesNotMatch(veil(note, alsoFound(note, note, [], who)), /Odalys|Brennecke/);
    assert.deepEqual(keepBack({ name: 'gym.txt', text: gym }, [], who).hidden.map((h) => h.show), ['Odalys Brennecke']);
    assert.deepEqual(keepBack({ name: 'gym.txt', text: gym }).hidden, [], 'by itself it does not say that this is a person');
    const terms = 'Any Late Payment Carries Interest At The Rate Set Out In Our General Terms And Conditions Of Sale. '.repeat(20), many = Array.from({ length: 500 }, (_, i) => `Larkspur Tents\nInvoice Number ${4000 + i}\nOdalys Brennecke, member ${i}\n${terms}`), all = whoIn([...many, lease]), t0 = worked();
    assert.ok(many.every((p) => alsoFound(p, p, [], all).some((h) => h.show === 'Odalys Brennecke')));
    assert.ok(worked() - t0 < 6_000, `${Math.round(worked() - t0)} ms`);
  });

  it('is nothing in the papers and pages that name nobody', () => {
    for (const p of ['../../LICENSE', '../../CONTRIBUTING.md']) assert.deepEqual(findPrivate(readFileSync(new URL(p, import.meta.url), 'utf8')), [], p);
    assert.deepEqual(findPrivate(readFileSync(new URL('fixtures/papers/lease.txt', import.meta.url), 'utf8')).map((f) => f.show), ['Harbor Row Holdings', '19 Harbor Row']);
  });

  it('is a card or an IBAN only when its own check number fits', () => {
    assert.deepEqual(findPrivate('4111 1111 1111 1111 and 4111 1111 1111 1112').map((f) => f.show), ['4111 1111 1111 1111']);
    assert.deepEqual(findPrivate('DE89 3704 0044 0532 0130 00 or DE88 3704 0044 0532 0130 00').map((f) => f.show), ['DE89 3704 0044 0532 0130 00']);
  });

  it('takes a moment in a million letters of anything, and in a list of five thousand people', () => {
    const cap = (s: string) => s[0].toUpperCase() + s.slice(1), f = [...FIRST].map(cap), l = [...LAST].map(cap);
    const list = Array.from({ length: 5_000 }, (_, i) => `${f[(i * 7) % f.length]},${l[(i * 13) % l.length]},p${i}@mail.example,(212) 555-${String(i % 10_000).padStart(4, '0')}`).join('\n');
    for (const text of [list, ...['1', '12 ', 'Ab ', 'a@', 'a.', 'A.', '\n', 'A1b', 'Mary Chen, ', 'password: ', '(1) '].map((s) => s.repeat(Math.ceil(1_000_000 / s.length)))]) {
      const t0 = worked(), sent = leaving(file(text)).text;
      assert.ok(worked() - t0 < 6_000, `${JSON.stringify(text.slice(0, 12))} took ${Math.round(worked() - t0)} ms`);
      if (text === list) assert.doesNotMatch(sent, /@mail|555-/);
    }
  });
});

describe('a stand-in', () => {
  const hidden = file(OFFER).hidden!, by = (show: string) => hidden.find((h) => h.show === show)!;

  it('goes in place of each thing found, and the text says the same without it', () => {
    assert.equal(veil(OFFER, hidden), `EMPLOYMENT AGREEMENT between Company A (the "Company") and Person A, of [address 1], [address 2].
1. The Employee reports to Person B.
2. A bonus of $8,000 is repaid in full if Person A leaves within 12 months. Pay goes to account number [number 1].
3. Notice goes to Person B at [email 1] or [phone 1]. Company A may waive it.`);
    assert.equal(listOf(hidden), '2 names, a company, an email address, a phone number, an account number and 2 addresses');
  });

  it('is never one the text uses for something of its own', () => {
    const as = (text: string) => standIns(findPrivate(text), text).map((h) => h.as);
    assert.deepEqual(as('Person A met Sarah. See [email 1] and write to a@b.example.'), ['Person B', '[email 2]']);
    assert.deepEqual(standIns([{ kind: 'name', show: 'Ida', words: ['Ida'] }], '', hidden).at(-1)!.as, 'Person C', 'nor one that is taken');
  });

  it('stands for a word of a name only where that word is written as a name', () => {
    const rose: Hidden[] = [{ kind: 'name', as: 'Person A', show: 'Rose Hill', words: ['Rose Hill', 'Rose'] }];
    assert.equal(veil('Rose rose. ROSE HILL\u2019s rose, rose  hill, Roses, Primrose.', rose), 'Person A rose. Person A\u2019s rose, Person A, Roses, Primrose.');
  });

  it('is turned back in an answer, however the answer writes it, and nothing else is', () => {
    assert.equal(unveil('**Person A**, PERSON B\u2019s and company A. Pay [number 1] by [Phone 1].', hidden), '**Priya Raman**, Grace Holloway\u2019s and Kestrel Labs Inc. Pay 0044 1187 2290 by (503) 555-0142.');
    for (const s of ['A person A lot of people know', 'Person AB', 'number 1', '[1]', '[email 7]', 'Person C', 'Personal']) assert.equal(unveil(s, hidden), s.replace('person A', 'Priya Raman'), s);
  });

  it('is turned back the same in an answer that comes in pieces, wherever they are cut', () => {
    const said = 'Person A\u2019s bonus: Company A. PERSON B writes to [email 1]. One person, [1], [ema, Person', whole = unveil(said, hidden);
    for (let a = 0; a < said.length; a++) {
      for (const step of [1, 2, 3, 7, 200]) {
        const u = unveiling(hidden);
        let out = u.more(said.slice(0, a));
        for (let i = a; i < said.length; i += step) out += u.more(said.slice(i, i + step));
        assert.equal(out + u.end(), whole, `cut at ${a}, then every ${step}`);
      }
    }
    const u = unveiling([]);
    assert.deepEqual([u.more('Person'), u.end()], ['Person', ''], 'with nothing hidden nothing waits');
  });

  it('is left out where whoever asks sends the real one, and put in where they name something it missed', () => {
    const go = hidden.map((h) => (h === by('Grace Holloway') ? { ...h, go: true as const } : h)), sent = leaving({ name: 'x', text: OFFER, hidden: go }).text;
    assert.ok(sent.includes('reports to Grace Holloway') && sent.includes('Person A') && !sent.includes('Person B'));
    assert.equal(staying(go).length, hidden.length - 1);
    const own = standIns([{ kind: 'word', show: '12 months', words: ['12 months'] }], OFFER, hidden);
    assert.ok(veil(OFFER, own).includes('leaves within [word 1].'));
    assert.deepEqual(pieces('nothing of the kind', own), ['nothing of the kind']);
  });
});

describe('what is sealed about a file', () => {
  const offer = file(OFFER), secrets = /Priya|Raman|Kestrel|Grace|Holloway|Alder|97205|1187|555-0142/i;

  it('holds no name of it in the question, in the file, in what was said before, nor in what the file is called', () => {
    const one = requestFitting(LONG_BYTES, 'muse', 'What does Priya owe Kestrel?', [], offer), two = requestFitting(LONG_BYTES, 'muse', 'And who does Raman write to?', [{ q: 'What does Priya owe Kestrel?', a: 'Priya Raman owes Kestrel Labs Inc. $8,000.', file: offer }]);
    for (const r of [one, two]) assert.doesNotMatch(JSON.stringify(r), secrets);
    assert.equal(sentOf(one)[1], `What does Person A owe Company A?\n\nThe file I am reading:\n${veil(OFFER, offer.hidden!)}`);
    assert.deepEqual(sentOf(two).slice(1), [sentOf(one)[1], 'Person A owes Company A $8,000.', 'And who does Person A write to?']);
    assert.match(sentOf(one)[0], / Names and numbers were taken out before it reached you and stand-ins such as Company A put in their place\. Write the stand-ins exactly as they are\.$/);
  });

  it('says nothing of stand-ins where nothing was hidden', () => {
    for (const f of [file('No smoking.'), { name: 'a.txt', text: 'No smoking.' }]) assert.doesNotMatch(sentOf(requestFitting(LONG_BYTES, 'muse', 'May I?', [], f))[0], /stand-in/);
  });

  it('keeps back somebody only the question names, and leaves what is already decided', () => {
    const more = alsoIn('Would Tomasz Nowak have to sign it with Priya?', offer);
    assert.deepEqual(more.hidden!.map((h) => h.as), [...offer.hidden!.map((h) => h.as), 'Person C']);
    assert.equal(alsoIn('What does Priya owe?', offer), offer);
    const go = { ...offer, hidden: offer.hidden!.map((h) => (h.show === 'Priya Raman' ? { ...h, go: true as const } : h)) };
    assert.equal(alsoIn('What does Priya owe?', go), go, 'a name somebody chose to send stays sent');
  });

  it('is chosen from the words as they go, when the file is long, and fits its box', () => {
    const long = file(Array.from({ length: 500 }, (_, i) => `${i + 1}. ${i === 311 ? 'Priya Raman may keep one goat in the yard.' : `Part ${i + 1} of the fence is painted by Tomasz Nowak and by nobody else.`}`).join('\n\n'));
    assert.ok(isLong(leaving(long)));
    const r = requestFitting(LONG_BYTES, 'muse', 'May Priya keep a goat?', [], long), sent = sentOf(r)[1];
    assert.ok(sent.includes('312. Person A may keep one goat') || sent.includes('312. Person B may keep one goat'));
    assert.doesNotMatch(JSON.stringify(r), /Priya|Tomasz|Nowak/);
    assert.ok(new TextEncoder().encode(JSON.stringify(r)).length <= LONG_BYTES && sent.length > FILE_BYTES * 0.8);
    assert.ok(sent.endsWith(wentWith(long, 'May Priya keep a goat?')), 'and the page shows just that');
  });

  it('comes to the same for a PDF', async () => {
    const pdf = keepBack(await attach('lease.pdf', readFileSync(new URL('fixtures/papers/chrome.pdf', import.meta.url))));
    assert.doesNotMatch(JSON.stringify(requestFitting(LONG_BYTES, 'muse', 'What does Harbor Row want?', [], pdf)), /Harbor Row/);
  });
});

describe('the page', () => {
  const use = src('components/useAsk.ts'), kept = src('components/KeptBack.tsx');

  it('takes no file without looking through it, and says so when it cannot', () => {
    assert.equal(use.match(/setFile\(/g)?.length, 6, 'taken, changed by whoever asks, put beside a job, and let go three times: taken off, after an answer, when a saved talk is opened');
    assert.equal(use.match(/setFile\(null\)/g)?.length, 3);
    assert.match(use, /alsoIn\(t\.q, x\), at\.file!\.hidden \? at\.file! : keysToo\(employersToo\(keepBack\(at\.file!\)\)\)\);/, 'the file in a saved talk is looked through as well');
    assert.match(use, /setFile\(isAll\(f\) && f\.hidden \? f : keysToo\(employersToo\(\(await finder\(\)\)\.keepBack\(f, f\.pair \? held\.current\?\.hidden : \[\]\)\)\)\);/, 'the talks somebody kept have been looked through already, with the names each of them kept back');
    assert.match(use, /setFile\(keysToo\(employersToo\(\(await finder\(\)\)\.keepBack\(now, was\.hidden\)\)\)\);/, 'so is a job put beside a résumé, and what was kept back before stays so');
    assert.match(use, /const addTalks = [\s\S]{0,140}\(await finder\(\)\)\.alsoIn\(words, \{ text: '', hidden: before \}\)\.hidden/, 'in here');
    assert.match(use, /could not load the part that finds names/);
  });

  it('says that it can miss some, shows the text as it goes, and lets each of them be changed', () => {
    assert.ok(kept.indexOf('Your browser can miss a name, so look before you ask.') < kept.indexOf('<details'), 'and says it before anybody opens anything');
    assert.match(kept, /pieces\(some\(statement \? \[.*\$\{file\.text\}`\]\.join\('\\n\\n'\) : resume \? resumeText\(resume\) \+ ITSELF \+ resume\.body : rhythm \? rhythmText\(rhythm\) \+ COUNTED \+ file\.text : keysOut\(file\)\.text\), staying\(keysOut\(file\)\.hidden\)\)/);
    assert.match(kept, /'Keep back' : 'Send it'/);
  });

  it('says so when a text is written in letters it knows no names in', () => {
    const lease = '\uc784\ub300\uc778 \ud64d\uae38\ub3d9\uacfc \uc784\ucc28\uc778\uc740 2026\ub144 3\uc6d4 1\uc77c\ubd80\ud130 \uacc4\uc57d\ud55c\ub2e4. \uc5f0\ub77d\ucc98 010-1234-5678, gil@mail.example.';
    assert.deepEqual([inOtherLetters(lease), inOtherLetters(OFFER), inOtherLetters('Jos\u00e9 Nu\u00f1ez l\u00e4uft'), inOtherLetters('12 + 7')], [true, false, false, false]);
    assert.deepEqual(findPrivate(lease).map((f) => f.show), ['010-1234-5678', 'gil@mail.example'], 'what leads to somebody in digits is found all the same');
    assert.match(kept, /others \? \(file\.chat \? ' In these letters your browser only knows who is speaking[^']+' : ' Your browser knows names in Latin letters only/);
  });

  it('sends the list nowhere and keeps it nowhere', () => {
    for (const p of ['components/KeptBack.tsx', 'lib/veil.ts', 'lib/findprivate.ts', 'lib/chat.ts', 'lib/names.ts']) assert.doesNotMatch(src(p), /fetch\(|localStorage|sessionStorage|XMLHttp|sendBeacon|console\./, p);
  });
});

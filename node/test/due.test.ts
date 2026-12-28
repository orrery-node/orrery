import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { asksAhead, asksWhen, calendarOf, CALLED, dayWritten, dueIn, dueOf, dueText, titleOf, todayNo, until, type Due } from '../src/due.ts';
import { Folder } from '../src/folder.ts';
import { aheadText } from '../src/letter.ts';
import { papersIn, wordsIn } from '../src/shelf.ts';
import { worked } from './work.ts';

const NOW = todayNo(new Date(2026, 11, 29)), SAMPLES = fileURLToPath(new URL('../../web/public/samples/', import.meta.url)), SAMPLE = join(SAMPLES, 'folder');
const said = (all: readonly Due[]): string[] => all.map((d) => `${dayWritten(d.no)} ${d.kind}`);
const at = (text: string, now = NOW): string[] => said(dueIn(text, now));

describe('the dates coming up in a paper', () => {
  it('has the last day to say no, counted from when it began, how long it runs and how long before the end', () => {
    const [d, more] = dueIn('Apartment lease\n\n1. Term\n1.1 The lease begins on September 1, 2026 and runs for twelve months.\n\n1.2 It renews for another twelve months unless one side tells the other in writing, at least sixty days before the end, that it will not go on.', NOW);
    assert.deepEqual([dayWritten(d.no), d.kind, d.at, d.way, more], ['July 2, 2027', 'stop', '1.2', '60 days before August 31, 2027: 12 months from September 1, 2026', undefined]);
    assert.match(d.say, /^It renews for another twelve months unless/);
  });

  it('reads the ways people write that', () => {
    const ways: [string, string][] = [
      ['SERVICE AGREEMENT\n\n1.1 This Agreement shall commence on March 1, 2026 (the "Effective Date") and shall continue for an initial term of one (1) year. Thereafter, it shall automatically renew for successive one (1) year terms unless either party gives written notice of non-renewal at least thirty (30) days prior to the end of the then-current term.', 'January 29, 2027 stop'],
      ['Contract for office cleaning\n\nCommencement Date: 15 July 2025\n\nThe initial term is 24 months from the Commencement Date. The contract then renews automatically for periods of 12 months unless cancelled with 90 days\u2019 notice prior to expiration.', 'April 15, 2027 stop'],
      ['Apartment Lease\nStart date: April 1, 2026\nTerm: 12 months\nRent: $1,900 a month\n\nThe lease renews for another year unless you give us sixty days written notice before it ends.', 'January 30, 2027 stop'],
      ['RENTAL AGREEMENT\nLease term: from August 1, 2026 to July 31, 2027.\n\nThe tenant must give notice at least 60 days before the end of the term, or the lease extends month to month.', 'June 1, 2027 stop'],
      ['Subscription terms\n\nYour plan auto-renews annually on March 14 unless you cancel at least 7 days before the renewal date. The price is $120.', 'March 7, 2027 stop'],
      ['Car insurance policy\n\nPeriod of cover: 1 February 2026 to 31 January 2027. We will renew the policy automatically unless you tell us otherwise at least 14 days before the renewal date.', 'January 18, 2027 stop'],
      ['Tidewater Gym\n\nThe membership renews on its own on March 3, 2027 unless you cancel thirty days before.', 'February 1, 2027 stop'],
      ['Membership agreement\n\nYour membership began on March 1, 2023 for twelve months and renews for twelve months at a time unless you cancel at least one month before the end.', 'January 28, 2027 stop'],
    ];
    for (const [text, want] of ways) assert.deepEqual(at(text), [want], text);
  });

  it('takes the second day of "from the first to the last" for an end, and never for a beginning', () => {
    const lease = (more: string) => `Residential lease\n\n1. TERM. This lease runs for twelve months from February 1, 2027 to January 31, 2028.\n\n${more}`;
    for (const says of [
      'The term is 12 months, from February 1, 2027 through and including January 31, 2028.',
      'The term of this Lease is one (1) year, commencing February 1, 2027 (the "Commencement Date") and expiring January 31, 2028 (the "Expiration Date").',
      'The initial term is one year, starting February 1, 2027 and terminating on January 31, 2028.',
      'This Agreement shall commence as of February 1, 2027 and remain in full force and effect until January 31, 2028.',
      'Term: 02/01/2027 to 01/31/2028',
    ]) assert.deepEqual(at(`Agreement\n\n1. ${says}\n\n2. It renews for another twelve months unless either party gives written notice at least ninety days before the end of the term.`), ['February 1, 2027 starts', 'November 2, 2027 stop'], says);
    assert.deepEqual(at(lease('2. RENT. The rent is $1,860 a month.')), ['February 1, 2027 starts', 'January 31, 2028 ends']);
    assert.deepEqual(at(lease('33. RENEWAL. The lease renews by itself for another twelve months, unless one side tells the other in writing at least ninety days before the last day that it is to end.\n\n34. RENT AFTER A RENEWAL. For a renewed term the Landlord may raise the rent by up to nine percent.')), ['February 1, 2027 starts', 'November 2, 2027 stop']);
    assert.deepEqual(at(lease('34. For a renewed term the Landlord may raise the rent by up to nine percent.')), ['February 1, 2027 starts', 'January 31, 2028 ends']);
    // Two clauses about one renewal, in either order: the day to say no is told once, and that it goes on is not told beside it.
    for (const both of [['It renews every year at the price of that year.', 'It renews for twelve months unless you tell us thirty days before its last day.'], ['It renews for twelve months unless you tell us thirty days before its last day.', 'It renews every year at the price of that year.']]) assert.deepEqual(at(lease(both.map((x, i) => `${i + 2}. ${x}`).join('\n\n'))), ['February 1, 2027 starts', 'January 1, 2028 stop'], both[0]);
  });

  it('says that it goes on when the last day to say no has passed, and which day that was', () => {
    const [d] = dueIn('Gym contract\n\nThe contract began on January 10, 2026 for twelve months. It renews for another twelve months unless we have your notice thirty days before it ends.', NOW);
    assert.deepEqual([dayWritten(d.no), d.kind, d.way], ['January 10, 2027', 'renews', 'the last day to say no was December 10, 2026']);
  });

  it('counts from the last day of a term and never from the day after, so no notice comes a day too late', () => {
    for (const [begins, months, days, want] of [['February 1, 2027', 'twelve', 30, 'January 1, 2028'], ['March 31, 2027', 'six', 30, 'August 30, 2027'], ['January 31, 2027', 'one', 14, 'February 13, 2027']] as const) assert.deepEqual(at(`Contract\n\nIt begins on ${begins} and runs for ${months} month${months === 'one' ? '' : 's'}. It renews for a further year unless you write to us at least ${days} days before the end.`).at(-1), `${want} stop`, begins);
  });

  it('has the bills, the prices that change, what ends and what asks for an answer', () => {
    assert.deepEqual(at('Acme Water\nInvoice 2201\nAmount due $48.10\nPayment due: January 15, 2027\nThank you'), ['January 15, 2027 pay']);
    assert.deepEqual(at('Larkline\n\nFor the first twelve months, from October 5, 2026, the price is $45 a month. After that it is $79.'), ['October 5, 2027 changes']);
    assert.deepEqual(at('Your free trial of Finchly ends on January 12, 2027. On January 13, 2027 we charge $99 to your card.'), ['January 12, 2027 ends', 'January 13, 2027 pay']);
    assert.deepEqual(at('December 20, 2026\n\nDear Ms Ash,\n\nPlease send the signed form no later than January 20. If we do not hear from you by February 1, 2027, the place goes to somebody else.'), ['January 20, 2027 by', 'February 1, 2027 by']);
    assert.deepEqual(at('Warranty\n\nThe warranty began on October 2, 2025 for three years. It does not renew.'), ['October 1, 2028 ends']);
    assert.deepEqual(at('Harrowgate Cycles\nReceipt 11872, December 16, 2026\n\nUnused things can come back within thirty days for the full price. The frame has a guarantee of two years.'), ['January 15, 2027 back', 'December 16, 2028 ends']);
    assert.deepEqual(at('Alder Dental\nEstimate, December 9, 2026\n\nThe estimate holds for ninety days.'), ['March 9, 2027 ends']);
    assert.deepEqual(at('Employment contract\n\nYou start work on March 15, 2027.'), ['March 15, 2027 starts']);
  });

  it('reads the papers that come in the mail', () => {
    const mail: [string, string[]][] = [
      ['Invoice #4411\nInvoice date: December 20, 2026\nTerms: Net 30\nTotal: $1,200.00', ['January 19, 2027 pay']],
      ['Invoice\nInvoice date: December 20, 2026\nTerms: Net 30\nDue date: January 25, 2027\nTotal: $1,200.00', ['January 25, 2027 pay']],
      ['Domain registration\nharborlight.example expires on January 31, 2027. Auto-renew is off. Renew before this date to keep it.', ['January 31, 2027 ends']],
      ['Hosting\nThe plan runs from February 1, 2026 to January 31, 2027. Auto-renewal has been turned off.', ['January 31, 2027 ends']],
      ['Your passport expires on 14 August 2027. Renew it at least six months before you travel.', ['August 14, 2027 ends']],
      ['Parking permit valid 01/01/2027 - 12/31/2027', ['January 1, 2027 starts', 'December 31, 2027 ends']],
      ['We will debit $48.10 from your account on or after January 11, 2027.', ['January 11, 2027 pay']],
      ['We charge $45 a month. The plan starts on January 5, 2027.', ['January 5, 2027 starts']],
      ['Your appeal must be received within 60 days of the date of this letter, December 18, 2026.', ['February 16, 2027 by']],
      ['Mortgage: the fixed rate of 3.1% ends on June 30, 2027 and the loan moves to a variable rate.', ['June 30, 2027 changes']],
    ];
    for (const [text, want] of mail) assert.deepEqual(at(text), want, text);
    // Turned off by whoever has it, one day, is not turned off; and thirty days from an invoice nobody has yet are no day.
    assert.deepEqual(at('Plan\n\nThe plan began on March 1, 2026 for twelve months. If auto-renewal is turned off thirty days before the end, it stops; otherwise it renews for a year.').map((x) => x.split(' ').at(-1)), ['stop']);
    assert.deepEqual(at('Services agreement of December 1, 2026\n\nInvoices are paid net 30 from the day they are received.'), []);
  });

  it('says nothing about what it cannot know', () => {
    // No first day, no length, any day will do, a day that is over, a number of business days, and a month that is not a day.
    assert.deepEqual(at('Lease\n\nThe lease renews for a year unless you give sixty days notice before the end.'), []);
    assert.deepEqual(at('Storage\n\nThe rental runs from month to month and continues until one of us ends it with ten days\u2019 notice in writing before the first of a month.'), []);
    assert.deepEqual(at('Job\n\nYou started on February 2, 2026. Either of you can end the contract with four weeks\u2019 notice to the end of a month.'), []);
    assert.deepEqual(at('Bill\nPaid on December 3, 2026. Due December 1, 2026.'), []);
    assert.deepEqual(at('Between Fenwick and Marlow, signed on March 3, 2027.'), []);
    // 02/11 is one day here and another one there, until something in the paper settles it.
    assert.deepEqual(at('Hearing on 02/11/2027 at 9 am.'), []);
    assert.deepEqual(at('Response required by 01/22/2027. Hearing on 02/11/2027 at 9 am.'), ['January 22, 2027 by', 'February 11, 2027 on']);
    // Forty days and more are a list, and nobody waits for all of them.
    assert.deepEqual(at(Array.from({ length: 60 }, (_, i) => `Payment due ${dayWritten(NOW + i * 30)}`).join('\n')), []);
    assert.deepEqual(at(''), []);
  });

  it('finds the dates of a whole folder, the nearest first, and one only once', async () => {
    const { docs } = await papersIn(SAMPLE), all = dueOf(docs, NOW).map((d) => `${dayWritten(d.no)} ${d.kind} ${docs[d.doc].name.split('/').at(-1)}`);
    assert.deepEqual(all, [
      'January 4, 2027 by landlord.eml', 'January 7, 2027 on landlord.eml', 'January 8, 2027 pay electricity-november.pdf', 'January 18, 2027 stop lingoloop-receipt.txt', 'January 31, 2027 stop gym.pdf',
      'March 9, 2027 ends dentist-estimate.pdf', 'May 16, 2027 ends bicycle.pdf', 'June 15, 2027 changes phone-plan.pdf', 'June 15, 2027 pay phone-plan.pdf', 'July 2, 2027 stop lease.pdf', 'August 1, 2027 stop renters-insurance.pdf',
      'September 3, 2027 pay gym.pdf', 'October 5, 2027 changes internet.pdf', 'October 1, 2028 ends extended-warranty.pdf', 'May 16, 2031 ends bicycle.pdf',
    ]);
    assert.equal(dueOf([...docs, { name: 'copy of gym.pdf', text: docs.find((d) => d.name.endsWith('gym.pdf'))!.text }], NOW).length, all.length);
    // A year later the same papers have gone on, and the days with them. 2028 has a February 29.
    const later = dueOf(docs, NOW + 365).map((d) => `${dayWritten(d.no)} ${d.kind} ${docs[d.doc].name.split('/').at(-1)}`);
    assert.ok(later.includes('February 1, 2028 stop gym.pdf') && later.includes('July 2, 2028 stop lease.pdf') && !later.some((l) => l.includes('landlord')), later.join('\n'));
  });

  it('leaves statements, blood tests and hospital bills alone', async () => {
    for (const f of ['bank-statement.csv', 'blood-results.pdf', 'hospital-bill.pdf']) assert.deepEqual(at(await wordsIn(new Uint8Array(readFileSync(join(SAMPLES, f))))), [], f);
  });

  it('takes a moment for two thousand papers', async () => {
    const { docs } = await papersIn(SAMPLE), many = Array.from({ length: 2_000 }, (_, i) => docs[i % docs.length]);
    let from = worked();
    assert.ok(dueOf(many, NOW).length > 0 && worked() - from < 3_000, `${worked() - from} ms`);
    from = worked();
    assert.deepEqual(dueIn(`${'It renews on its own unless one side, '.repeat(6_000)}ends.`, NOW), []);
    assert.ok(worked() - from < 3_000, `${worked() - from} ms`);
  });

  it('goes to a calendar as a day of its own, with the line it is from and a reminder before it', () => {
    const [d] = dueIn('Tidewater Gym\n\nThe membership renews on March 3, 2027 unless you cancel, in writing; at least thirty days before.', NOW), out = calendarOf([{ ...d, title: 'Tidewater Gym, Oak St' }], new Date('2026-12-29T00:00:00Z')), lines = out.split('\r\n');
    assert.ok(lines.every((l) => Buffer.byteLength(l) <= 75) && out.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(out));
    const whole = out.replace(/\r\n /g, '');
    assert.match(whole, /DTSTART;VALUE=DATE:20270201\r\nDTEND;VALUE=DATE:20270202\r\nSUMMARY:Last day to say no: Tidewater Gym\\, Oak St\r\nDESCRIPTION:The membership renews on March 3\\, 2027 unless you cancel\\, in writing\\; at least thirty days before\. \(30 days before March 3\\, 2027/);
    assert.match(whole, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:[^\r]+\r\nTRIGGER:-P7D/);
    assert.equal(titleOf('An email somebody received.\nFrom: a@b.example\nSubject: Your heater, and the year ahead\n\nDear'), 'Your heater, and the year ahead');
    assert.equal(titleOf('\n  Marrow Street Gym\nMembership'), 'Marrow Street Gym');
    assert.deepEqual([0, 1, 9, 59, 185, 800].map((n) => until(NOW + n, NOW)), ['today', 'tomorrow', 'in 9 days', 'in 59 days', 'in 6 months', 'in 2 years']);
  });
});

describe('a question about time', () => {
  it('takes the days along that were counted here, under the numbers of the files that go', async () => {
    const { docs } = await papersIn(SAMPLE), f = new Folder(docs), q = 'Which of these renew on their own, and by when do I have to say no?', found = f.find(q, 11_000, { now: NOW });
    const lease = found.went.find((w) => w.name.endsWith('lease.pdf'))!, days = found.text.slice(found.text.indexOf('Days this computer counted'));
    assert.ok(days.includes(`[${lease.n}] Last day to say no: July 2, 2027 (60 days before August 31, 2027: 12 months from September 1, 2026)`), days);
    assert.ok(!/\.pdf|\.txt|\.eml/.test(found.text) && Buffer.byteLength(found.text) <= 11_000);
    for (const n of days.matchAll(/^\[(\d+)\]/gm)) assert.ok(found.went.some((w) => w.n === Number(n[1])), n[0]);
    // The dentist has a day too, and nothing of it went.
    assert.ok(!found.went.some((w) => w.name.includes('dentist')) && !days.includes('March 9, 2027'));
    assert.ok(!f.find('What do I pay every month?', 11_000, { now: NOW }).text.includes('Days this computer'));
    for (const bytes of [1_200, 2_000, 4_000]) assert.ok(Buffer.byteLength(f.find(q, bytes, { now: NOW }).text) <= bytes, String(bytes));
  });

  it('about what is coming brings every paper with a day in it, whatever words it has', async () => {
    const { docs } = await papersIn(SAMPLE), found = new Folder(docs).find('What is coming up?', 11_000, { now: NOW }), names = found.went.map((w) => w.name.split('/').at(-1));
    for (const n of ['landlord.eml', 'electricity-november.pdf', 'gym.pdf', 'lease.pdf', 'renters-insurance.pdf', 'dentist-estimate.pdf']) assert.ok(names.includes(n), `${n} of ${names.join()}`);
    assert.match(found.text, /tell us by January 4/);
    assert.ok(found.went.every((w) => w.at.length));
    assert.deepEqual(['When does the lease end?', 'What do I pay?', 'Is my deposit safe?', 'How long is the notice?'].map(asksWhen), [true, false, false, true]);
    assert.deepEqual(['What is coming up?', 'Which dates should I not miss?', 'When does the lease end?'].map(asksAhead), [true, true, false]);
    assert.equal(dueText([], () => 1, 500), '');
  });
});

it('orrery dates prints them, writes the calendar, sends nothing and keeps nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-dates-')), home = join(dir, 'home'), bill = join(dir, 'bill.txt'), ics = join(dir, 'dates.ics'), day = dayWritten(todayNo() + 10);
  writeFileSync(bill, `Acme Water\nInvoice 2201\n\nPlease pay $48.10 by ${day}.`);
  const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url)), tsx = fileURLToPath(import.meta.resolve('tsx'));
  const run = (args: string[]) => new Promise<{ code: number | null; out: string; err: string }>((done) => {
    // No address answers: a command that asked the chain or a router would not end like this.
    const p = spawn(process.execPath, ['--import', tsx, cli, 'dates', ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ORRERY_HOME: home, ORRERY_RPC_URL: 'http://127.0.0.1:9', NO_COLOR: '1' } });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => done({ code, out, err }));
  });
  const [one, json, all, none, gone] = await Promise.all([run([bill, '--calendar', ics]), run([bill, '--json']), run([SAMPLE]), run([]), run([join(dir, 'no.pdf')])]);
  assert.deepEqual([one, json, all, none, gone].map((r) => r.code), [0, 0, 0, 2, 2]);
  assert.match(one.out, new RegExp(`^One date coming up in 1 file\\n\\n  ${day}  in 10 days  To pay\\n`));
  assert.match(one.err, /with no AI in it\. Nothing was sent\./);
  assert.match(readFileSync(ics, 'utf8'), /SUMMARY:To pay: Acme Water\r\n/);
  const again = await run([bill, '--calendar', ics]);
  assert.deepEqual([again.code, /is there already/.test(again.err)], [2, true]);
  const read = JSON.parse(json.out) as { files: number; dates: { days: number; what: string; file: string; says: string }[] };
  assert.deepEqual([read.files, read.dates.map((d) => [d.days, d.what, d.file])], [1, [[10, 'To pay', 'bill.txt']]]);
  assert.match(all.out, /^\d+ dates coming up in 13 files\n/);
  assert.match(none.err, /name a folder/);
  assert.match(gone.err, /no\.pdf could not be opened/);
  assert.ok(!existsSync(home), 'and it keeps nothing');
  const { docs } = await papersIn(SAMPLE), due = dueOf(docs, NOW);
  for (const wide of [40, 80, 200]) assert.ok(aheadText(due, docs.map((d) => d.name), wide, undefined, NOW).split('\n').every((l) => l.length <= Math.max(wide, 60)), String(wide));
});

describe('a contract the way lawyers write one', () => {
  const PRE = 'Services Agreement\n\nThis Services Agreement is made and entered into as of September 1, 2026 (the "Effective Date") by and between Alder & Finch LLC and Osprey Lane Motors.\n\n1.1 This Agreement begins on the Effective Date and continues for an initial term of twelve (12) months (the "Initial Term").\n\n1.2 ';
  const first = (text: string) => { const d = dueIn(text, NOW)[0]; return d ? `${d.kind} ${dayWritten(d.no)}` : 'nothing'; };

  it('counts from the day it calls the Effective Date', () => {
    for (const [line, says] of [
      ['Unless either party provides written notice of non-renewal at least sixty (60) days prior to the expiration of the then-current term, this Agreement shall automatically renew for successive one-year periods (each a "Renewal Term").', 'stop July 2, 2027'],
      ['Thereafter this Agreement shall renew automatically for successive terms of like duration unless either Party gives written notice of non-renewal not less than thirty (30) days before the end of the then-current term.', 'stop August 1, 2027'],
      ['Following the Initial Term, this Agreement shall automatically renew for successive 12-month periods unless either party gives the other at least 30 days\u2019 written notice of its intention not to renew, prior to the end of the then-current term.', 'stop August 1, 2027'],
      ['This Agreement renews automatically for successive one-year terms unless either party gives written notice of non-renewal at least 90 days before the renewal date.', 'stop June 3, 2027'],
      ['It renews automatically for successive one (1) year terms unless either party gives notice at least one hundred eighty (180) days before the end of the then-current term.', 'stop March 4, 2027'],
      ['This Agreement automatically renews for successive periods of twelve (12) months unless either party gives 45 days\u2019 prior written notice.', 'stop July 17, 2027'],
    ]) assert.equal(first(PRE + line), says, line);
    assert.equal(first('This Agreement shall commence on the Effective Date and continue for one (1) year, automatically renewing for successive one-year terms unless either Party provides thirty (30) days\u2019 prior written notice of non-renewal.\n\nEffective Date: September 1, 2026'), 'stop August 1, 2027');
    assert.equal(first('This Agreement is made as of September 1, 2026.\n\nIt continues for one year from the date hereof and renews for another year unless cancelled at least 30 days before the end.'), 'stop August 1, 2027');
  });

  it('takes a name that stands for two days for neither, and lists no day only because it has a name', () => {
    assert.equal(first('Schedule A. Effective Date: September 1, 2026. Schedule B. Effective Date: October 1, 2026.\n\nEach term begins on the Effective Date and continues for one year. It renews for another year unless cancelled 30 days before the end.'), 'nothing');
    assert.deepEqual(dueIn('Delivery Date: March 3, 2027.\n\nPayment is due within ten days of the Delivery Date. Risk passes on the Delivery Date.', NOW).map((d) => dayWritten(d.no)), ['March 3, 2027']);
  });

  it('goes by the notice of the renewal, and by no other', () => {
    for (const [line, says] of [
      ['Either party may terminate this Agreement at any time upon thirty (30) days\u2019 written notice.\n\n1.3 This Agreement renews automatically for successive one (1) year terms unless either party gives written notice of non-renewal at least ninety (90) days before the end of the then-current term.', 'stop June 2, 2027'],
      ['The Company will notify you at least forty-five (45) days before renewal. It renews automatically for one year unless you cancel at least thirty (30) days before the renewal date.', 'stop August 2, 2027'],
      ['It renews for successive one-year terms. We will remind you thirty days before it renews.', 'renews September 1, 2027'],
      ['Provider may increase the fees at each renewal upon sixty (60) days\u2019 notice.', 'ends August 31, 2027'],
      ['It renews automatically for another year unless Licensor is notified by Licensee in writing at least sixty (60) days prior to the expiration of the term.', 'stop July 2, 2027'],
    ]) assert.equal(first(PRE + line), says, line);
  });

  it('knows a contract that goes on only when somebody asks', () => {
    assert.equal(first(`${PRE}Tenant has the option to extend the term for one additional year by giving Landlord written notice at least ninety (90) days before the end of the term.`), 'keep June 2, 2027');
    assert.equal(first(`${PRE}Customer may renew by giving notice at least sixty (60) days before the end of the term.`), 'keep July 2, 2027');
    for (const line of ['This Agreement may be renewed by mutual written agreement of the parties.', 'The term may be extended only by a written amendment signed by both parties.', 'This Agreement will not automatically renew.']) assert.equal(first(PRE + line), 'ends August 31, 2027', line);
    assert.equal(CALLED.keep, 'Last day to extend it');
  });
});

describe('the lines everyday papers have', () => {
  it('calls each day what it is', () => {
    for (const [text, says] of [
      ['The term of this Lease is twelve (12) months, commencing on October 1, 2026 and ending on September 30, 2027.\n\nTenant shall give Landlord at least sixty (60) days\u2019 written notice of intent to vacate prior to the end of the Lease term.', 'August 1, 2027 stop, September 30, 2027 ends'],
      ['Your subscription will automatically renew on 01/15/2027 for $119.88. Cancel at least 24 hours before to avoid the charge.', 'January 14, 2027 stop'],
      ['Your free trial ends on January 12, 2027. You will be charged $14.99 per month unless you cancel before then.', 'January 12, 2027 ends'],
      ['Statement date 12/18/2026\nPayment Due Date: 01/22/2027\nMinimum payment due: $35.00', 'January 22, 2027 pay'],
      ['Policy Period: 09/15/2026 to 09/15/2027 at 12:01 a.m.\nPremium: $1,240.00', 'September 15, 2027 ends'],
      ['You have until February 14, 2027 to appeal this decision.', 'February 14, 2027 by'],
      ['The promotional rate ends on May 4, 2027, after which $89.99 per month applies.', 'May 4, 2027 changes'],
      ['Your registration expires on 31 March 2027. Renew online before it expires.', 'March 31, 2027 ends'],
      ['The lease ends June 30th, 2027.', 'June 30, 2027 ends'],
      ['Rent is due on the 1st of each month.', ''],
      ['Published December 1, 2026. Last updated January 3, 2027.', ''],
    ]) assert.equal(at(text).join(', '), says, text);
  });
});

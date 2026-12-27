import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { attach, attachWords, FILE_BYTES, leaving, linesGone, partFor, questionsFor, statementOf, wentWith, withFile } from '../../web/src/lib/attach.ts';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { isStatement, monthsOf, MOST_FILES } from '../../web/src/lib/months.ts';
import { STATEMENT_ABOUT, STATEMENT_QUESTIONS } from '../../web/src/lib/questions.ts';
import { SAMPLE_STATEMENT } from '../../web/src/lib/samplestatement.ts';
import { goesOutText, near, statementOn } from '../src/letter.ts';
import { textIn } from '../src/plain.ts';
import { Shelf, statementsIn, wordsIn } from '../src/shelf.ts';
import { dayOf, inAYear, inWords, LINES, money, rowsIn, statementIn, statementText, together, type Row } from '../src/statement.ts';

// orrerynode.com/statement and `orrery ask < statement.csv`: what goes out by itself, found on the computer of whoever has
// the statement. Everybody and every firm in the sample is made up.
const web = (p: string) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8');
const CSV = web('public/samples/bank-statement.csv'), rows = rowsIn(CSV), base = statementIn(CSV)!;
const iso = (r: Row) => new Date(r.on * 86_400_000).toISOString().slice(0, 10).split('-'), us = (r: Row) => { const [y, m, d] = iso(r); return `${m}/${d}/${y}`; }, uk = (r: Row, by = '/') => iso(r).reverse().join(by);
const plain = (r: Row) => (-r.out / 100).toFixed(2), grouped = (r: Row, lang = 'en-US') => (Math.abs(r.out) / 100).toLocaleString(lang, { minimumFractionDigits: 2 });
const on = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
/** A statement of one merchant among things bought once. */
const with_ = (list: [string, string, number][]) => ['Date,Description,Amount', ...[...list, ...Array.from({ length: 12 }, (_, i) => [`2026-${String((i % 6) + 1).padStart(2, '0')}-${String(3 + i).padStart(2, '0')}`, `ONCE ${'ABCDEFGHIJKL'[i]}${'ABCDEFGHIJKL'[i]}${'ABCDEFGHIJKL'[i]}`, -(700 + i * 131) / 100] as [string, string, number])].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, w, a]) => `${d},"${w}",${a.toFixed(2)}`)].join('\n');

/** What this process has worked so far, in ms. A clock on the wall also counts what else the computer was doing. */
const worked = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1_000; };

describe('a bank statement, read on the computer it is on', () => {
  it('finds the charges that come back, what went up, and what the bank took', () => {
    const by = Object.fromEntries(base.comes.map((c) => [c.who, inWords(c, '$')]));
    assert.deepEqual(by, {
      'MEALCRATE WEEKLY BOX': '$64.50 every week',
      'BRIGHTLINE ELECTRIC': 'about $93.44 every month',
      'NORTHSTAR MOBILE': '$45.00 every month',
      'IRON TEMPLE GYM': '$39.00 every four weeks',
      'STREAMLY.COM': '$18.99 every month, up from $15.49 on 12 Sep 2026',
      'DAILY LEDGER DIGITAL': '$17.00 every month, up from $4.00 on 18 Aug 2026',
      'LINGOLOOP LANGUAGE APP': '$12.99 every month, up from $1.00 on 14 Jul 2026',
      'TUNEBOX PREMIUM': '$10.99 every month',
      'CLOUDSHELF STORAGE': '$2.99 every month',
    });
    assert.equal(base.comes.find((c) => c.who === 'IRON TEMPLE GYM')!.year, 13 * 3_900, 'every four weeks is thirteen times a year, and not twelve');
    assert.deepEqual(base.fixed.map((c) => [c.who, c.cents]), [['HOLLIS PROPERTY MGMT RENT', 145_000], ['ZELLE TO MARTA KOWALSKI', 8_000]]);
    assert.deepEqual(base.ended.map((c) => [c.who, dayOf(c.last)]), [['PIXELFORGE STUDIO', '17 Aug 2026']], 'one that stopped is not counted');
    assert.deepEqual(base.fees, [{ who: 'MONTHLY SERVICE FEE', cents: 8_400, times: 7 }, { who: 'OVERDRAFT FEE', cents: 6_800, times: 2 }, { who: 'FOREIGN TRANSACTION FEE', cents: 194, times: 1 }]);
    assert.equal(inAYear(base), base.comes.reduce((n, c) => n + c.year, 0));
    const all = JSON.stringify([base.comes, base.fixed, base.ended, base.fees]);
    for (const often of ['KETTLE', 'GREENLEAF', 'QUICKFUEL', 'TACO', 'WINDROSE']) assert.ok(!all.includes(often), `${often} is bought often, or pays, and is no charge that comes back`);
  });

  it('reads the same statement the way different banks write it', () => {
    const q = (s: string) => `"${s}"`;
    const forms: Record<string, [string, string]> = {
      'days as 2026-05-01': ['$', ['Date,Name,Amount', ...rows.map((r) => `${iso(r).join('-')},${q(r.who)},${plain(r)}`)].join('\n')],
      'two dates, and lines that end as on Windows': ['$', ['Transaction Date,Post Date,Description,Category,Type,Amount,Memo', ...rows.map((r) => `${us(r)},${us(r)},${q(r.who)},Shopping,Sale,${plain(r)},`)].join('\r\n')],
      'a card that writes what was spent without a sign, newest first': ['$', ['Date,Description,Amount', ...[...rows].reverse().map((r) => `${us(r)},${q(r.who)},${(r.out / 100).toFixed(2)}`)].join('\n')],
      'no line that says what the columns are': ['$', rows.map((r) => `"${us(r)}","${plain(r)}","*","","${r.who}"`).join('\n')],
      'paid out and paid in, the day first': ['\u00a3', ['Date,Transaction type,Description,Paid out,Paid in,Balance', ...rows.map((r) => `${uk(r)},Card,${q(r.who)},${r.out > 0 ? q(`\u00a3${grouped(r)}`) : ''},${r.out < 0 ? q(`\u00a3${grouped(r)}`) : ''},"\u00a31,234.00"`)].join('\n')],
      'semicolons, and a comma before the cents': ['\u20ac', ['Buchungstag;Valuta;Empf\u00e4nger;Verwendungszweck;Betrag;W\u00e4hrung', ...[...rows].reverse().map((r) => `${uk(r, '.')};${uk(r, '.')};${r.who};;${r.out > 0 ? '-' : ''}${grouped(r, 'de-DE')};EUR`)].join('\n')],
      'tabs, months as words, and a few lines above the table': ['$', ['Bank of Nowhere', 'Checking', '', 'Date\tDetails\tDebit\tCredit', ...rows.map((r) => `${dayOf(r.on)}\t${r.who}\t${r.out > 0 ? grouped(r) : ''}\t${r.out < 0 ? grouped(r) : ''}`)].join('\n')],
      'no line that says what the columns are: one of amounts out, one in, and one of what was left': ['$', rows.map((r) => `${us(r)},${q(r.who)},${r.out > 0 ? plain(r).slice(1) : ''},${r.out < 0 ? plain(r) : ''},1234.56`).join('\n')],
      'a debit amount and a credit amount': ['$', ['Transaction Date,Transaction Type,Sort Code,Transaction Description,Debit Amount,Credit Amount,Balance', ...rows.map((r) => `${uk(r)},DEB,'11-22-33,${q(r.who)},${r.out > 0 ? plain(r).slice(1) : ''},${r.out < 0 ? plain(r) : ''},1234.56`)].join('\n')],
      'a column that says debit or credit': ['$', ['Date,Description,Type,Amount', ...rows.map((r) => `${us(r)},${q(r.who)},${r.out > 0 ? 'Debit' : 'Credit'},${plain(r).replace('-', '')}`)].join('\n')],
      'whose name it is beside the reference': ['\u20ac', ['"Booking Date","Partner Name",Type,"Payment Reference","Amount (EUR)"', ...rows.map((r) => `${iso(r).join('-')},${q(r.who)},Presentment,"ref ${r.on}",${plain(r)}`)].join('\n')],
      'semicolons, commas before the cents, and lines about the account above the table': ['\u20ac', ['Umsatzanzeige;27.12.2026', '', 'IBAN;DE00', 'Saldo;1.234,56;EUR', '', 'Buchung;Wertstellungsdatum;Auftraggeber/Empf\u00e4nger;Buchungstext;Verwendungszweck;Saldo;Betrag', ...rows.map((r) => `${uk(r, '.')};${uk(r, '.')};${r.who};Lastschrift;Ref ${r.on};1.234,56;${r.out > 0 ? '-' : ''}${grouped(r, 'de-DE')}`)].join('\n')],
      'days as 20260501, and a word for each way': ['\u20ac', ['"Datum","Naam / Omschrijving","Code","Af Bij","Bedrag (EUR)"', ...rows.map((r) => `"${iso(r).join('')}",${q(r.who)},"BA","${r.out > 0 ? 'Af' : 'Bij'}","${grouped(r, 'de-DE').replace(/\./g, '')}"`)].join('\n')],
      'saved again by a spreadsheet, which leaves 15.50 as 15.5': ['$', ['Date,Description,Amount', ...rows.map((r) => { const [y, m, d] = iso(r); return `${+m!}/${+d!}/${y!.slice(2)},${q(r.who)},${-r.out / 100}`; })].join('\n')],
      'four decimals': ['$', ['Date,Description,Amount', ...rows.map((r) => `${iso(r).join('-')},${q(r.who)},${plain(r)}00`)].join('\n')],
      'a long minus, and the day of the week': ['$', ['Date\tDescription\tAmount', ...rows.map((r) => { const [d, m, y] = dayOf(r.on).split(' '); return `Mon, ${m} ${d}, ${y}\t${r.who}\t${r.out > 0 ? '\u2212' : ''}$${grouped(r)}`; })].join('\n')],
      'kroner, which have no sign of their own': ['NOK ', ['Date,Text,Description,Amount,Currency', ...rows.map((r) => `${uk(r)},Card,${q(r.who)},${plain(r)},NOK`)].join('\n')],
      'printed, with the year only at the top': ['$', ['Opening/Closing Date 05/01/26 - 12/20/26', 'Payment Due Date 01/15/27', 'Date of Transaction Merchant Name $ Amount', ...rows.map((r) => `${us(r).slice(0, 5)}     ${r.who}     ${r.out < 0 ? '-' : ''}${grouped(r)}`)].join('\n')],
      'printed, what came in marked with letters': ['\u00a3', ['1 May 2026 to 31 December 2026', ...rows.map((r) => `${dayOf(r.on).split(' ').slice(0, 2).join(' ')} ${r.who} \u00a3${grouped(r)}${r.out < 0 ? ' CR' : ''} \u00a31,234.56`)].join('\n')],
      'printed, with what was left behind each amount': ['$', ['STATEMENT OF ACCOUNT', 'Date Description Amount Balance', ...rows.map((r) => `${us(r)} ${r.who} ${r.out > 0 ? '-' : ''}$${grouped(r)} $1,234.56`), 'Page 1 of 9'].join('\n')],
    };
    for (const [how, [sign, text]] of Object.entries(forms)) {
      const s = statementIn(text);
      assert.ok(s, how);
      assert.equal(s.sign, sign, how);
      assert.deepEqual({ ...s, sign: '$' }, base, how);
    }
  });

  it('knows the year of a day written without one, over the turn of a year, whichever way the lines run', () => {
    const lines = ['11/03', '12/03', '01/03', '02/03', '03/03', '04/03'].flatMap((d, i) => [`${d} NETFLIX.COM ${i > 2 ? '18.99' : '15.49'}`, `${d.slice(0, 2)}/${10 + i} SHOP ${'ABCDEF'[i]!.repeat(4)} ${20 + i}.10`]);
    for (const l of [lines, [...lines].reverse()]) {
      const s = statementIn(['Statement closing date 04/30/2025', ...l].join('\n'))!;
      assert.deepEqual([dayOf(s.from), dayOf(s.to), s.comes.length], ['3 Nov 2024', '15 Apr 2025', 1]);
      assert.equal(inWords(s.comes[0]!, '$'), '$18.99 every month, up from $15.49 on 3 Feb 2025');
    }
    // With no whole date anywhere, the last line is not after today.
    const s = statementIn(lines.join('\n'))!, today = Date.now() / 86_400_000;
    assert.ok(s.to <= today && s.to > today - 367 && s.comes.length === 1);
  });

  it('opens a file written a byte a letter, as many banks still do, and no picture', async () => {
    const said = 'Date,Description,Paid out\n03/05/2026,CAF\u00c9 Z\u00dcRICH,\u00a34.50\n'.repeat(3), old = Buffer.from(said, 'latin1');
    assert.equal(textIn(old), said);
    assert.equal((await attach('old.csv', new Uint8Array(old))).text, said.trim());
    assert.equal(await wordsIn(new Uint8Array(old)), said);
    assert.equal(textIn(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(said, 'utf16le')])), said);
    for (const no of [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], [0xff, 0xd8, 0xff, 0xe0, 0, 16], [...Buffer.from('a byte no text has \u0001 \u00e9', 'latin1')], Array.from({ length: 60 }, (_, i) => 0xb0 + (i % 40))]) assert.equal(textIn(Uint8Array.from(no)), null);
  });

  it('tells a charge that comes back from things bought often, and from the same price by chance', () => {
    const month = (n: number) => `2026-0${n}`, only = (l: [string, string, number][]) => statementIn(with_(l));
    const coffee = Array.from({ length: 60 }, (_, i): [string, string, number] => [new Date(Date.UTC(2026, 0, 2 + i * 3)).toISOString().slice(0, 10), 'BEAN BAR', -4.5]);
    assert.equal(only(coffee), null);
    assert.equal(only([1, 2].map((m) => [`${month(m)}-10`, 'TWICE TV', -9])), null, 'twice says nothing yet');
    const many = only([...coffee, ...[1, 2, 3, 4, 5, 6].map((m): [string, string, number] => [`${month(m)}-11`, 'BEAN BAR', -25])])!;
    assert.deepEqual(many.comes.map((c) => [c.who, c.cents, c.every]), [['BEAN BAR', 2_500, 'month']], 'a plan at a shop somebody also buys from');
    const two = only([1, 2, 3, 4, 5, 6].flatMap((m): [string, string, number][] => [[`${month(m)}-04`, 'FRUITCO.COM/BILL', -2.99], [`${month(m)}-04`, 'FRUITCO.COM/BILL', -10.99]]))!;
    assert.deepEqual(two.comes.map((c) => c.cents), [1_099, 299], 'two plans with one firm are two');
    const yearly = statementIn(['Date,Description,Amount', ...['2024-03-08', '2025-03-08', '2026-03-09'].map((d, i) => `${d},NAMEHOLD DOMAIN,-${i < 2 ? '12.00' : '19.00'}`), ...Array.from({ length: 9 }, (_, i) => `2025-0${i + 1}-1${i},SHOP ${'QWERTZUIO'[i]}XY,-${20 + i}.10`)].join('\n'))!;
    assert.deepEqual(yearly.comes.map((c) => inWords(c, '$')), ['$19.00 every year, up from $12.00 on 9 Mar 2026']);
    const visits = (days: number[]) => only(days.map((d, i): [string, string, number] => [`2026-0${i + 1}-${String(d).padStart(2, '0')}`, 'HARBOR GRILL', -(40 + i * 7.3)]));
    assert.equal(visits([11, 14, 10, 19, 15, 22]), null, 'a restaurant somebody goes to about once a month');
    assert.deepEqual(visits([9, 10, 9, 8, 11, 9])!.comes.map((c) => [c.varies, c.every]), [[true, 'month']], 'a bill on about the same day');
    const shifted = only([['2026-01-31', 'LATE GYM', -30], ['2026-02-28', 'LATE GYM', -30], ['2026-03-31', 'LATE GYM', -30], ['2026-04-30', 'LATE GYM', -30], ['2026-06-01', 'LATE GYM', -30]])!;
    assert.deepEqual(shifted.comes.map((c) => c.every), ['month'], 'the end of the month moves, and a weekend moves it too');
  });

  it('is nothing for a text that is no statement', () => {
    for (const t of ['', 'Hello.\nHow are you?', '1. Pay. The Company pays $98,000 a year.\n'.repeat(30), 'name,age,city\nAda,36,London\n'.repeat(12), web('src/data/changelog.ts').slice(0, 60_000), '2026-01-02 10:00:01 INFO started in 12.50\n'.repeat(3)]) assert.equal(statementIn(t), null, t.slice(0, 40));
  });

  it('says for the computer that answers what comes to how much, so that it adds nothing up', () => {
    const t = statementText(base);
    assert.match(t, /^A bank or card statement from 1 May 2026 to 20 Dec 2026, 317 lines\. \$21,435\.23 went out and \$22,385\.25 came in, which leaves \$950\.02\. A program added this up, and every sum below is whole already:\nCharges that come back, \$6,277\.80 a year together:\n- MEALCRATE WEEKLY BOX: \$64\.50 every week, \$3,354\.00 a year, last on 16 Dec 2026\n/);
    assert.match(t, /\nRent, loans and transfers that come back:\n- HOLLIS PROPERTY MGMT RENT: \$1,450\.00 every month/);
    assert.match(t, /\nCame back for a while and then stopped:\n- PIXELFORGE STUDIO: \$59\.99 every month, last on 17 Aug 2026\nFees and interest: MONTHLY SERVICE FEE \$84\.00 in 7 charges, OVERDRAFT FEE \$68\.00 in 2 charges, FOREIGN TRANSACTION FEE \$1\.94\nWhere the money went, fees left out:\n- HOLLIS PROPERTY MGMT RENT: \$11,600\.00 in 8 payments\n- GREENLEAF MARKET: /);
    assert.equal(on('2026-05-01'), base.from);
    const gone = rows.filter((r) => r.out > 0).reduce((n, r) => n + r.out, 0), said = [...t.split('fees left out:\n')[1].matchAll(/: \$([\d,]+\.\d\d)/g)].reduce((n, m) => n + Math.round(Number(m[1].replace(/,/g, '')) * 100), 0);
    assert.equal(said + base.fees.reduce((n, f) => n + f.cents, 0), gone, 'every cent that went out is in it once');
    assert.equal(base.out, gone);
    const many = statementText(statementIn(`Date,Description,Amount\n${Array.from({ length: 6 }, (_, i) => `2026-0${i + 1}-04,TUNEBOX,-9.00`).join('\n')}\n${Array.from({ length: 70 }, (_, i) => `2026-03-11,SHOP ${'ABCDEFGHIJ'[i % 10]}${'KLMNOPQ'[Math.floor(i / 10)]}X,-1.00`).join('\n')}`)!);
    assert.match(many, /\n- 31 others: \$31\.00$/, 'the small ones are one line at the end');
  });

  it('says only what a question is about, for the three the page offers', () => {
    const cents = (t: string, by: RegExp) => [...t.matchAll(by)].reduce((n, m) => n + Math.round(Number(m[1]!.replace(/,/g, '')) * 100), 0);
    const cancel = statementText(base, 'cancel'), raised = statementText(base, 'raised'), spent = statementText(base, 'spent');
    // What a home needs is not offered for cancelling, and the sum is that of the rest.
    assert.match(cancel, / 2 bills a home needs, such as power or a phone, are left out\.\nCould be cancelled, \$4,616\.52 a year together:\n- MEALCRATE WEEKLY BOX: \$3,354\.00 a year, \$64\.50 every week\n- IRON TEMPLE GYM: /);
    assert.equal(cents(cancel, /^- .*?: \$([\d,]+\.\d\d) a year/gm), 461_652);
    assert.doesNotMatch(cancel, /HOLLIS|KOWALSKI|PIXELFORGE|GREENLEAF|FEE|BRIGHTLINE|NORTHSTAR/, 'neither a bill, nor rent, nor people, nor what stopped, nor where else the money went');
    assert.equal(raised.split('\n').length, 4);
    assert.match(raised, /3 of them cost more than before:\n- STREAMLY\.COM: was \$15\.49 every month, and is \$18\.99 since 12 Sep 2026\n/);
    assert.doesNotMatch(raised, /MEALCRATE|HOLLIS|KOWALSKI|TUNEBOX/);
    assert.match(spent, /\$21,435\.23 went out and \$22,385\.25 came in, which leaves \$950\.02\. .* all of what went out, the largest first:\n- HOLLIS PROPERTY MGMT RENT: \$11,600\.00, 54%, in 8 payments\n[\s\S]*\n- HOTEL MIRAMAR LISBOA PT: \$64\.80, under 1%\n[\s\S]*\n- Fees and interest of the bank: \$153\.94, under 1%$/);
    assert.equal(cents(spent, /^- .*?: \$([\d,]+\.\d\d)/gm), base.out, 'every cent that went out is in it once');
    for (const t of [cancel, raised, spent]) assert.ok(t.startsWith('A bank or card statement from 1 May 2026 to 20 Dec 2026, 317 lines. ') && t.length < statementText(base).length * 0.65, `${t.length}`);
  });
  it('has something to say on each of them for a statement with nothing of that kind', () => {
    const of = (who: string, cost: (i: number) => string) => statementIn(`Date,Description,Amount\n${Array.from({ length: 6 }, (_, i) => `2026-0${i + 1}-04,${who},-${cost(i)}`).join('\n')}\n2026-03-09,CORNER HARDWARE,-20.00`)!;
    const rent = of('HOLLIS PROPERTY MGMT RENT', () => '900.00'), power = of('CITY POWER & LIGHT', () => '71.20'), gym = of('IRON TEMPLE GYM', (i) => (i > 3 ? '44.00' : '39.00'));
    assert.match(statementText(rent, 'cancel'), /\nIt found nothing that could simply be cancelled\.\nRent, loans and transfers:\n- HOLLIS PROPERTY MGMT RENT: \$10,800\.00 a year, \$900\.00 every month$/);
    assert.match(statementText(power, 'cancel'), / One bill a home needs, such as power or a phone, is left out\.\nIt found nothing that could simply be cancelled\.$/);
    assert.match(statementText(power, 'raised'), /themselves\. None of them costs more than before\.$/);
    assert.match(statementText(gym, 'raised'), /One of them costs more than before:\n- IRON TEMPLE GYM: was \$39\.00 every month, and is \$44\.00 since 4 May 2026$/);
    assert.match(statementText(gym, 'spent'), /\$264\.00 went out\. [\s\S]*\n- IRON TEMPLE GYM: \$244\.00, 92%, in 6 payments\n- CORNER HARDWARE: \$20\.00, 8%$/);
    // A gym called after something else than a bill, and a word that only looks like one.
    for (const who of ['LAS VEGAS GOLF CLUB', 'POWERHOUSE FITNESS', 'WATERSTONES BOOKS']) assert.match(statementText(of(who, () => '15.00'), 'cancel'), new RegExp(`together:\\n- ${who}: `), who);
    for (const who of ['NORTHSTAR WIRELESS', 'BLUE RIVER WATER CO', 'HARBOR GAS COMPANY', 'EVERLAST INSURANCE', 'QUICKNET BROADBAND', 'METRO UTILITIES']) assert.match(statementText(of(who, () => '15.00'), 'cancel'), / One bill a home needs, [^\n]*\nIt found nothing that could simply be cancelled\.$/, who);
  });

  it('is the same code in the browser and in the terminal, which reaches nothing, and the sample is what the script writes', () => {
    const code = web('src/lib/statement.ts'), at = fileURLToPath(new URL('../../web', import.meta.url));
    assert.equal(spawnSync(process.execPath, ['scripts/sample-statement.mjs'], { cwd: at, encoding: 'utf8' }).stdout, CSV);
    assert.equal(readFileSync(new URL('../src/statement.ts', import.meta.url), 'utf8'), code);
    assert.equal(readFileSync(new URL('../src/plain.ts', import.meta.url), 'utf8'), web('src/lib/plain.ts'));
    assert.doesNotMatch(code, /fetch\(|https?:\/\/|localStorage|sessionStorage|indexedDB|console\./);
    const big = `Date,Description,Amount\n${Array.from({ length: 20_000 }, (_, i) => `2026-0${(i % 9) + 1}-${String((i % 27) + 1).padStart(2, '0')},"SHOP ${i % 400} ${'ABCDEFGHIJ'[i % 10]}${'KLMNOPQRST'[(i >> 3) % 10]}X",-${(i % 90) + 1}.${String(i % 100).padStart(2, '0')}`).join('\n')}`, t0 = worked();
    statementIn(big);
    assert.ok(worked() - t0 < 4_000, 'a long one does not hold the page up');
  });
});

describe('a question about a bank statement', () => {
  const file = keepBack(attachWords('checking.csv', CSV)), gone = leaving(file);

  it('takes what was found on it along and none of the lines, for the questions the page offers', () => {
    for (const [i, q] of STATEMENT_QUESTIONS.entries()) {
      const sent = withFile(q, gone);
      assert.equal(partFor(q, gone), gone.lists![i]);
      assert.equal(partFor(q, file), statementText(statementOf(file)!, STATEMENT_ABOUT[i]), 'before the names are taken out, the same');
      assert.ok(sent.startsWith(`${q}\n\nMy bank or card statement:\nA bank or card statement from 1 May 2026`), sent.slice(0, 200));
      assert.doesNotMatch(sent, /\d\d\/\d\d\/2026/);
      assert.equal(sent.endsWith(wentWith(file, q)), true, 'and the page shows just that');
      assert.ok(sent.length < 1_700 && !/kowalski|marta/i.test(sent), `${sent.length}`);
      assert.equal(linesGone(file, q), 'none');
    }
  });

  it('has all that was found, and the lines closest to it, under what is asked next, for a short one too', () => {
    const short = keepBack(attachWords('short.csv', CSV.split('\n').slice(0, 120).join('\n'))), q = STATEMENT_QUESTIONS[0], next = 'And what did I spend at the market?';
    assert.ok(statementOf(short));
    const said = (requestFitting(16_384, 'muse', next, [{ q, a: 'The gym.', file: short }]).messages as { role: string; content: string }[]).slice(1);
    assert.deepEqual(said.slice(0, 2), [{ role: 'user', content: q }, { role: 'assistant', content: 'The gym.' }]);
    assert.ok(said[2]!.content.startsWith(`${next}\n\nMy bank or card statement:\n${leaving(short).list}${LINES}`), said[2]!.content.slice(0, 300));
    assert.match(said[2]!.content, /GREENLEAF MARKET.*,-/);
    assert.ok(!/kowalski|marta/i.test(JSON.stringify(said)));
  });

  it('takes the lines closest to a question somebody writes, under the same list, and never more than fits', () => {
    const q = 'What did I pay at the hotel in Lisboa?', part = wentWith(file, q), [list, lines] = part.split(LINES);
    assert.equal(list, gone.list, 'all that was found');
    assert.match(lines, /08\/21\/2026,"HOTEL MIRAMAR LISBOA PT",-64\.80/);
    assert.ok(new TextEncoder().encode(JSON.stringify(part)).length <= FILE_BYTES + 2, `${part.length}`);
    assert.ok(Number(linesGone(file, q)) > 50 && Number(linesGone(file, q)) < 317, linesGone(file, q));
    const short = attachWords('short.csv', CSV.split('\n').slice(0, 120).join('\n'));
    assert.ok(partFor(q, short).endsWith(short.text), 'a short one goes whole');
  });

  it('leaves without the people money was sent to, in the list and in the lines', () => {
    assert.ok(file.hidden.some((h) => /kowalski/i.test(h.show)), 'the browser found her');
    assert.match(gone.list!, /- ZELLE TO Person [A-Z]: \$80\.00 every month/);
    for (const t of [gone.text, gone.list!, wentWith(file, 'What did I send Marta Kowalski?')]) assert.ok(!/kowalski|marta/i.test(t));
    assert.ok(!/555-01/.test(gone.text + gone.list), 'nor a phone number out of a line');
    // Somebody the browser has no such name for is known by where the bank writes who was paid.
    for (const [line, who] of [['ZELLE PAYMENT TO QUILLA VANTONGEREN 8K2', 'quilla'], ['VENMO *OKSO BRANDT', 'okso'], ['Zelle from Quilla Vantongeren', 'vantongeren'], ['WIRE TRANSFER TO OKSO BRANDT', 'brandt']]) {
      const l = leaving(keepBack(attachWords('x', `05/11/2026,"${line}",-35.00`))).text;
      assert.ok(!l.toLowerCase().includes(who) && /Person A/.test(l), l);
    }
    assert.match(leaving(keepBack(attachWords('x', '05/11/2026,"ZELLE TO SAVINGS",-35.00'))).text, /TO SAVINGS/);
    // A month is nobody, in the list or anywhere a day is written.
    const january = keepBack(attachWords('x', statementOn(CSV.replaceAll('05/', '01/').replaceAll('/2026', '/2027'))!.text));
    assert.ok(!january.hidden.some((h) => /^(?:jan|jun|may)$/i.test(h.show)), january.hidden.map((h) => h.show).join());
    assert.deepEqual(keepBack(attachWords('x', 'Paid on 3 Jan 2026 and Jun 14, by Jan Novak. Jan was late.')).hidden.map((h) => h.show), ['Jan Novak']);
    // Two people paid the same way are two, whatever stands in for them.
    const two = keepBack(attachWords('two.csv', `${CSV}${[5, 6, 7, 8, 9].map((m) => `0${m}/11/2026,"ZELLE TO TOLU ADEYEMI CONF# X${m}",-35.00,1.00`).join('\n')}\n`)), l = leaving(two).list!;
    assert.equal(new Set(l.match(/ZELLE TO Person [A-Z]/g)).size, 2, l.slice(0, 1500));
  });

  it('is told apart from other tables, chats, emails and contracts', () => {
    for (const f of [attachWords('a.csv', 'name,age,city\nAda,36,London\n'.repeat(12)), { ...attachWords('b', CSV), chat: true as const }, { ...attachWords('c', CSV), mail: [] }, { ...attachWords('d', CSV), page: true as const }]) assert.equal(statementOf(f), null);
    assert.match(withFile('Hi?', attachWords('a.csv', 'name,age\nAda,36')), /^Hi\?\n\nThe file I am reading:/);
  });
});

describe('a bank statement in a terminal and for an agent', () => {
  it('is laid out in columns that fit the window, with the year at the right edge', () => {
    for (const wide of [60, 78, 100]) {
      const lines = goesOutText(base, wide).split('\n');
      assert.ok(lines.every((l) => l.length < Math.max(wide, 78)), `${wide}: ${lines.find((l) => l.length >= Math.max(wide, 78))}`);
      for (const c of base.comes) assert.ok(lines.some((l) => l.startsWith(`  ${c.who.slice(0, 12)}`) && l.endsWith(`${money(c.year, '$')} a year`)), c.who);
    }
    const t = goesOutText(base, 80);
    assert.match(t, /\n\nRent, loans and transfers\n {2}HOLLIS[\s\S]*\n\nStopped\n {2}PIXELFORGE STUDIO +\$59\.99 every month +17 Aug 2026\n\nFees and interest\n {2}MONTHLY SERVICE FEE \$84\.00/);
  });

  it('goes with the list first however small the box is, and is read once', () => {
    const on_ = statementOn(CSV)!, all = statementText(on_.found);
    assert.equal(on_.text, `${all}${LINES}${CSV}`);
    assert.equal(on_.list, statementText(on_.found, 'cancel'), 'and with no question, what could be cancelled is all there is');
    assert.equal(statementOn(on_.text), null);
    assert.equal(statementOn('Dear all, the rent is 940.'), null);
    const size = (s: string) => Buffer.byteLength(JSON.stringify(s)) - 2;
    for (const bytes of [3_200, 5_000, 13_000]) {
      const part = near(on_.text, 'What did the hotel in Lisboa cost?', bytes);
      assert.ok(part.startsWith(all) && size(part) <= bytes, `${bytes}: ${size(part)}`);
      if (bytes > 4_000) assert.match(part, /HOTEL MIRAMAR LISBOA/);
    }
  });

  it('is put on top of the file for the node an agent asks, and the agent is told so and nothing of what is in it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-books-'));
    try {
      writeFileSync(join(dir, 'checking.csv'), CSV);
      const shelf = new Shelf(dir), [page] = await shelf.read('checking.csv'), [some] = await shelf.read('checking.csv', '1-3');
      assert.ok(page.text.startsWith('A bank or card statement from 1 May 2026') && page.text.endsWith(CSV));
      assert.equal(page.found, 'this computer went through the 317 lines of checking.csv by dates and amounts and put the charges that come back on top of the file');
      assert.deepEqual([some.text, some.found], [CSV.split('\n').slice(0, 3).join('\n'), undefined], 'lines are those of the file itself');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the months of a statement, put together', () => {
  const MONTHS = [...new Set(rows.map((r) => iso(r).slice(0, 2).join('-')))], of = (m: string) => rows.filter((r) => iso(r).slice(0, 2).join('-') === m);
  const q = (s: string) => `"${s}"`, csv = (l: Row[]) => ['Date,Description,Amount', ...l.map((r) => `${us(r)},${q(r.who)},${plain(r)}`)].join('\n');
  /** What a PDF of a card says: days without a year, and what was spent without a sign. */
  const card = (m: string) => { const [y, n] = m.split('-').map(Number); return [`Opening/Closing Date ${n}/01/${y! - 2000} - ${n}/${new Date(Date.UTC(y!, n!, 0)).getUTCDate()}/${y! - 2000}`, 'Date of Transaction Merchant Name $ Amount', ...of(m).map((r) => `${us(r).slice(0, 5)} ${r.who} ${r.out < 0 ? '-' : ''}${grouped(r)}`), 'Page 1 of 3'].join('\n'); };
  /** One with what went out and what came in in columns of their own, which are one behind the name once they are printed. */
  const account = (m: string, daily = false) => { let left = 400_000; const l = of(m); return [`Balance brought forward $4,000.00`, `Statement for ${dayOf(l.at(-1)!.on)}`, ...l.map((r, i) => { left -= r.out; return `${dayOf(r.on).split(' ').slice(0, 2).join(' ')} ${r.who} $${grouped(r)}${daily && l[i + 1]?.on === r.on ? '' : ` ${left < 0 ? '-' : ''}$${(Math.abs(left) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}`; })].join('\n'); };
  const joined = (texts: string[]) => { const t = together(texts); assert.ok('text' in t, JSON.stringify(t).slice(0, 200)); return statementIn(t.text); };

  it('says the same as the whole of it, in whichever order they come and when one comes twice', () => {
    for (const [how, month] of Object.entries({ csv: (m: string) => csv(of(m)), card, account })) {
      const texts = MONTHS.map((m) => month(m));
      assert.equal(statementIn(texts[1]!)?.comes.length ?? 0, 0, 'one month says nothing about what comes back');
      for (const t of [texts, [...texts].reverse(), [...texts, texts[2]!, texts[5]!]]) assert.deepEqual(joined(t), base, how);
    }
  });

  it('knows from what was left which way the money went, also where that is printed once a day', () => {
    const month = rowsIn(account(MONTHS[1]!, true)), went = (l: Row[], way: number) => l.filter((r) => Math.sign(r.out) === way).reduce((n, r) => n + r.out, 0);
    assert.deepEqual([month.length, went(month, 1), went(month, -1)], [of(MONTHS[1]!).length, went(of(MONTHS[1]!), 1), went(of(MONTHS[1]!), -1)]);
  });

  it('leaves out what a card was paid from the account, and nothing that was bought', () => {
    const at = (m: number, d: number) => `2026-0${m}-${String(d).padStart(2, '0')}`, six = [1, 2, 3, 4, 5, 6];
    const checking = ['Date,Description,Amount', ...six.flatMap((m) => [`${at(m, 1)},ACME PAYROLL,2000.00`, `${at(m, 5)},CITY RENT,-900.00`, `${at(m, 20)},CARDCO CREDIT CRD AUTOPAY,-${60 + m}.99`])].join('\n');
    const cards = ['Date,Description,Amount', ...six.flatMap((m) => [`${at(m, 3)},STREAMLY.COM,15.49`, `${at(m, 9)},${['OAK', 'ELM', 'ASH', 'FIR', 'YEW', 'BAY'][m - 1]} SHOP,${45 + m}.50`, `${at(m, 22)},PAYMENT THANK YOU,-${60 + m}.99`])].join('\n');
    const t = together([checking, cards]);
    assert.ok('text' in t);
    assert.equal(t.between, 6);
    const s = statementIn(t.text)!;
    assert.deepEqual([s.rows, s.comes.map((c) => c.who), s.fixed.map((c) => c.who), s.into], [24, ['STREAMLY.COM'], ['CITY RENT'], 1_200_000]);
    assert.equal(s.out, 6 * (90_000 + 1_549 + 4_550) + 2_100);
  });

  it('does not add up two currencies, nor take a file for a month that is none', () => {
    const eur = csv(of(MONTHS[0]!)).replace(/,(-?[\d.]+)$/gm, ',\u20ac$1'), usd = csv(of(MONTHS[1]!)).replace(/,(-?[\d.]+)$/gm, ',$$$1');
    assert.deepEqual(together([usd, eur]), { money: ['$', '\u20ac'] });
    assert.deepEqual(together([usd, 'Notes from the meeting\nNothing with a day and an amount in it']), { none: 1 });
  });

  it('goes together in the browser: the made-up one makes room, a contract takes its place, and a stranger is named', () => {
    const file = (name: string, text: string) => attachWords(name, text), [may, june, july] = MONTHS.map((m) => file(`${m}.pdf`, card(m)));
    const two = monthsOf([june!], may!)!, three = monthsOf([july!], two)!, all = monthsOf(MONTHS.map((m) => file(`${m}.pdf`, card(m))))!;
    assert.deepEqual([two.name, two.of, three.name, all.name, statementOf(all)!.comes.length], ['2 files', 2, '3 files', '8 files', 9]);
    assert.equal(monthsOf([june!], file(SAMPLE_STATEMENT, CSV)), june);
    assert.equal(monthsOf([may!], may!), may, 'the same file twice is one');
    const lease = file('lease.txt', ['LEASE AGREEMENT', ...Array.from({ length: 24 }, (_, i) => `${i + 1}. This Lease shall automatically renew for successive one-year terms unless either party gives sixty (60) days' written notice. The Tenant shall pay the Landlord on the days below, and a deposit of $1,800 which is not refundable.`), ...Array.from({ length: 8 }, (_, i) => `1 ${dayOf(of(MONTHS[i]!)[0]!.on).split(' ')[1]} 2026 Rent for the month 1,450.00`)].join('\n'));
    assert.ok(rowsIn(lease.text).length > 5, 'its payments would pass for lines of a statement');
    assert.deepEqual([isStatement(may!), isStatement(lease)], [true, false]);
    assert.equal(monthsOf([lease, file('notes.txt', 'nothing in here')]), null);
    assert.equal(monthsOf([june!], lease), june);
    assert.equal(monthsOf([lease, file('lease-2.txt', `${lease.text}\n`.replace('$1,800', '$2,400'))]), null, 'two contracts with payments in them are no months');
    assert.throws(() => monthsOf([may!, file('notes.txt', 'nothing in here')]), /notes\.txt has no line of a bank statement in it/);
  });

  it('is read from a folder in the terminal, and named where a file in it is no statement', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-months-'));
    try {
      MONTHS.forEach((m, i) => writeFileSync(join(dir, i % 2 ? `${m}.csv` : `${m}.txt`), i % 2 ? csv(of(m)) : card(m)));
      writeFileSync(join(dir, 'notes.txt'), 'call the bank\n');
      writeFileSync(join(dir, 'photo.jpg'), 'x');
      const all = await statementsIn(dir), s = statementIn(all.text);
      assert.deepEqual([all.files, all.without, s?.comes.length, s?.rows], [8, ['notes.txt'], 9, 317]);
      assert.equal((await statementsIn(join(dir, `${MONTHS[1]}.csv`))).files, 1);
      await assert.rejects(statementsIn(join(dir, 'nowhere')), /takes a folder/);
      // The same for an agent that names several of them.
      const [page, ...rest] = await new Shelf(dir).read(MONTHS.slice(0, 4).map((m, i) => (i % 2 ? `${m}.csv` : `${m}.txt`)));
      assert.ok(!rest.length && page!.text.startsWith('A bank or card statement from 1 May 2026') && /lines of 4 statements together/.test(page!.found!));
      assert.equal((await new Shelf(dir).read([`${MONTHS[0]}.txt`, 'notes.txt'])).length, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the page about a bank statement', () => {
  const box = web('src/components/TryBox.tsx'), kept = web('src/components/KeptBack.tsx'), shown = web('src/components/GoesOut.tsx'), add = web('src/components/Attach.tsx'), page = web('src/app/statement/page.tsx'), bar = web('src/components/AskBar.tsx');
  it('asks for one, shows what was found before anything is sent, and says who found it', () => {
    assert.match(page, /<TryBox statement \/>/);
    assert.match(box, /statement && !file \? \(\s*<AddStatement onFiles=\{addFiles\}/);
    assert.match(box, /\{questionsFor\(file, mail\)\.map\(/);
    assert.equal(questionsFor(attachWords('a.csv', CSV)), STATEMENT_QUESTIONS);
    assert.match(kept, /statement && <GoesOut s=\{statement\} between=\{file\.between\} more=\{onMonths && <MoreMonths onFiles=\{onMonths\}>/);
    assert.match(shown, /by dates and amounts, with no AI\. It can miss a charge/);
    assert.match(add, /import\('@\/lib\/samplestatement'\)/);
    for (const c of [shown, web('src/lib/statement.ts')]) assert.doesNotMatch(c, /fetch\(|https?:|localStorage|sessionStorage/);
  });
  it('takes all the months at once, picked, dropped or added to those that are there, and none is left out in silence', () => {
    const use = web('src/components/useAsk.ts');
    assert.match(add, /accept=\{STATEMENTS\} multiple hidden aria-label="The statement"/);
    assert.match(use, /const fs = \[\.\.\.\(e\.dataTransfer\?\.files \?\? \[\]\)\];/);
    assert.match(use, /if \(fs\.length > MOST_FILES\) throw new Error\(`That is more than can be opened at once\. Add up to \$\{MOST_FILES\} files\.`\);/);
    assert.equal(MOST_FILES, 36);
    assert.match(kept, /nothing in them comes back yet/);
    for (const b of [box, bar]) assert.match(b, /onMonths=\{addMonths\}/);
    assert.doesNotMatch(web('src/lib/months.ts'), /fetch\(|https?:|localStorage|sessionStorage/);
  });
  it('does the same on the first screen', () => {
    assert.match(bar, /= questionsFor\(file\)/);
    assert.match(bar, /'See what goes out by itself'/);
  });
});

// What on an itemized medical bill is worth asking about, found by the reader's own computer (charges.ts), and what of the
// bill goes with a question: its charges, and never another line of it.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { attach, attachWords, billOf, FILE_BYTES, labsOf, leaving, noCharges, questionsFor, statementOf, wentWith, withFile } from '../../web/src/lib/attach.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { BILL_ABOUT, BILL_QUESTIONS, FILE_QUESTIONS } from '../../web/src/lib/questions.ts';
import { chargesIn, chargesText, inMoney, onlySums } from '../src/charges.ts';
import { chargesOn, worthIn, worthText } from '../src/letter.ts';
import { Shelf, withPages } from '../src/shelf.ts';

const at = (p: string) => fileURLToPath(new URL(`../../web/${p}`, import.meta.url)), src = (p: string) => readFileSync(at(`src/${p}`), 'utf8');
const PDF = new Uint8Array(readFileSync(at('public/samples/hospital-bill.pdf')));
const paper = await attach('bill.pdf', PDF), sample = chargesIn(paper.text)!, others = await Promise.all(['blood-results.pdf', 'job-offer.pdf'].map((f) => attach(f, new Uint8Array(readFileSync(at(`public/samples/${f}`))))));

/** How many lines, what they come to in cents, and what is worth asking. Every one of them is made up. */
const LAID_OUT: [how: string, lines: number, sum: number, asks: string, text: string][] = [
['spaces, no codes', 5, 158900, '', `Brindle Family Clinic
Patient: Oren Vasquez-Hill
Date of Service    Description                         Amount
11/03/2026         Office visit, established patient   $245.00
11/03/2026         Strep test, rapid                    $64.00
11/03/2026         Throat culture                       $88.00
11/10/2026         X-ray, chest 2 views                $312.00
11/10/2026         CT sinus without contrast           $880.00
Total charges                                        $1,589.00
Balance due                                          $1,589.00`],
['charge, paid, adjusted, owed', 4, 121000, '', `Statement of services
Patient: Oren Hill   Account: 118273
Date        Code    Description                Charges    Insurance paid    Adjustments    Patient balance
10/02/2026  99214   OFFICE VISIT MODERATE      $310.00    $120.00           $140.00        $50.00
10/02/2026  80061   LIPID PANEL                 $98.00     $22.00            $76.00         $0.00
10/02/2026  83036   HEMOGLOBIN A1C              $72.00     $13.00            $59.00         $0.00
10/09/2026  73721   MRI KNEE W/O CONTRAST      $730.00    $310.00           $220.00       $200.00
Amount you owe  $250.00`],
['unit price', 5, 262500, 'times', `ITEMIZED BILL - St. Alder Hospital
Item   Qty   Unit price   Amount
IBUPROFEN 600 MG TAB   3   $15.00   $45.00
SALINE FLUSH 10 ML   4   $20.00   $80.00
OBSERVATION PER HOUR   12   $150.00   $1,800.00
IV START   1   $300.00   $300.00
DRESSING, STERILE   4   $25.00   $400.00
Subtotal $2,625.00`],
['room by the day', 6, 1180000, 'days', `Hospital detail of charges
Admission date: Dec 1, 2026
Discharge date: Dec 3, 2026
Service date  Rev code  Description  Units  Total charges
12/01/2026  0120  MED SURG 2 BED  1  $2,900.00
12/02/2026  0120  MED SURG 2 BED  1  $2,900.00
12/03/2026  0120  MED SURG 2 BED  1  $2,900.00
12/01/2026  0360  OPERATING ROOM SERVICES  1  $2,500.00
12/02/2026  0420  PHYSICAL THERAPY  1  $400.00
12/03/2026  0250  OXYCODONE 5 MG  2  $200.00`],
['csv', 6, 98700, 'twice inside', `Date of service,CPT,Description,Units,Charge
2026-09-14,80053,"Comprehensive metabolic panel",1,310.00
2026-09-14,84450,"AST, transferase",1,61.00
2026-09-14,85025,"CBC, automated",1,120.00
2026-09-14,85025,"CBC, automated",1,120.00
2026-09-14,36415,"Venipuncture",1,26.00
2026-09-14,99283,"Emergency visit",1,350.00`],
['csv with who', 5, 80500, '', `Patient name,Service date,Provider,CPT code,Service,Charge amount
"Hill, Oren",09/14/2026,"Dr. Mara Quist",99203,"New patient visit",290.00
"Hill, Oren",09/14/2026,"Dr. Mara Quist",12001,"Simple wound repair",340.00
"Hill, Oren",09/14/2026,"Dr. Ilya Tamm",90715,"Tdap vaccine",85.00
"Hill, Oren",09/14/2026,"Dr. Ilya Tamm",90471,"Immunization administration",45.00
"Hill, Oren",09/21/2026,"Dr. Mara Quist",15851,"Suture removal",45.00`],
['department beside', 5, 503000, 'twice', `PATIENT: O HILL  GUARANTOR: O HILL
DATE       DEPARTMENT        DESCRIPTION                     QTY   CHARGES
12/11/26   EMERGENCY ROOM    HC ED VISIT LEVEL 4             1     2,150.00
12/11/26   RADIOLOGY         HC CT HEAD W/O CONTRAST         1     1,310.00
12/11/26   RADIOLOGY         HC CT HEAD W/O CONTRAST         1     1,310.00
12/11/26   PHARMACY          HC KETOROLAC 15 MG INJ          2     140.00
12/11/26   LABORATORY        HC PREGNANCY TEST URINE         1     120.00
TOTAL CHARGES                                                      5,030.00`],
['days as headings', 5, 141000, 'twice', `Itemized statement
Patient name: O. Hill
Hospital: Tarn Point Hospital
12/11/2026
  Venipuncture                40.00
  Troponin                   260.00
  Troponin                   260.00
12/12/2026
  Troponin                   260.00
  Echocardiogram             590.00
Total charges for this visit  1,410.00`],
['single spaces', 5, 209500, 'outside', `Alder Point Medical Center itemized bill
Patient: O Hill Admitted: 03/02/2026 Discharged: 03/03/2026
03/02/2026 99284 ER VISIT LEVEL 4 1 $1,200.00
03/02/2026 71046 XR CHEST 2 VIEWS 1 $410.00
03/02/2026 93005 EKG 12 LEAD 1 $180.00
03/03/2026 94640 NEBULIZER TREATMENT 1 $215.00
03/05/2026 85025 CBC 1 $90.00
Total hospital charges $2,095.00`],
['the lines do not add up', 4, 100000, 'sum', `Itemized bill, Vane Street Dental
Patient: O Hill
Date of service  Procedure  Fee amount
05/05/2026  D0120 Periodic oral evaluation  $80.00
05/05/2026  D1110 Cleaning, adult  $140.00
05/05/2026  D0274 Bitewings, four films  $95.00
05/05/2026  D2740 Crown, porcelain  $685.00
Total  $1,090.00`],
['tests with total in their name', 5, 41000, '', `Laboratory bill
Patient: O Hill   CPT codes shown
Date of service   CPT     Test                     Price
02/02/2026        82247   BILIRUBIN TOTAL          $70.00
02/02/2026        82465   CHOLESTEROL, TOTAL       $60.00
02/02/2026        84436   T4 TOTAL                 $110.00
02/02/2026        84155   PROTEIN TOTAL            $60.00
02/02/2026        82728   FERRITIN                 $110.00
Total charges  $410.00`],
['admit and discharge over the days', 5, 700000, 'days', `Patient Name        Admit Date    Discharge Date   Account
Oren Hill           06/01/2026    06/03/2026       882716
Summary of charges
Description                      Quantity    Total Charges
ROOM & BOARD PRIVATE             3           $4,500.00
PHARMACY GENERAL                 11          $900.00
LABORATORY                       6           $700.00
SUPPLIES STERILE                 4           $500.00
RECOVERY ROOM                    1           $400.00`],
['european days', 4, 63000, 'twice', `Itemised invoice, Fenmoor Clinic
Patient: O Hill
Date of service   Description        Amount
14/09/2026        Consultation       $210.00
15/09/2026        Blood draw          $30.00
16/09/2026        Ultrasound         $195.00
16/09/2026        Ultrasound         $195.00
Total amount      $630.00`],
];
const ROWS = [['80053', 'COMP METABOLIC PANEL', '1', '412.00'], ['85025', 'CBC WITH DIFFERENTIAL', '1', '187.00'], ['99284', 'EMERGENCY VISIT LEVEL 4', '1', '2,150.00'], ['J2405', 'ONDANSETRON 4 MG', '2', '96.00'], ['70450', 'CT HEAD WITHOUT CONTRAST', '1', '3,120.00']] as const;
const TOP = 'Itemized statement\nTarn Point Hospital\nDate of service 12/14/2026\n', bill = (...lines: string[]) => chargesIn(`${TOP}Patient: O Hill   CPT\n${lines.join('\n')}`)!;
const FOUR = ['12/14/2026 99283 ER VISIT LEVEL 3 $900.00', '12/14/2026 71046 XR CHEST 2 VIEWS $410.00', '12/14/2026 93005 EKG 12 LEAD $180.00', '12/14/2026 94640 NEBULIZER TREATMENT $215.00'];

describe('what is worth asking about on a hospital bill', () => {
  it('is what was put into the made-up bill, with why and how much, and nothing else', () => {
    assert.deepEqual([sample.items.length, sample.sum, sample.said, sample.owed, sample.nights], [28, 3_042_400, 3_042_400, 495_000, 2]);
    assert.deepEqual(sample.ask.map((a) => `${a.why}: ${a.name}, ${inMoney(a.cents)}, ${a.say}`), [
      'twice: CT ABDOMEN PELVIS W/ CONTRAST, $5,860.00, there twice on the same day, $5,860.00 each',
      'days: ROOM AND BOARD SEMI-PRIVATE, $2,980.00, 3 days billed at $2,980.00 each, and you stayed 2 nights',
      'outside: PHYSICAL THERAPY EVAL, $512.00, dated 2 days after you went home',
      'inside: POTASSIUM, $96.00, one of the tests in COMPREHENSIVE METABOLIC PANEL, billed the same day',
      'inside: GLUCOSE, $84.00, one of the tests in COMPREHENSIVE METABOLIC PANEL, billed the same day',
      'everyday: GLOVES NON-STERILE BOX, $46.00, an everyday supply on a line of its own',
      'everyday: PATIENT GOWN DISPOSABLE, $28.00, an everyday supply on a line of its own',
      'level: EMERGENCY DEPT VISIT LEVEL 5, $3,412.00, an emergency visit at level 5. The level sets the price, so ask what made it a 5',
    ]);
    assert.equal(sample.worth, 960_600, 'the level is a question and no sum');
  });

  it('is the same however a hospital, a clinic or a dentist lays it out', () => {
    for (const [how, lines, sum, asks, text] of LAID_OUT) {
      const b = chargesIn(text), kinds = [...new Set(b?.ask.filter((a) => a.why !== 'level').map((a) => a.why as string)), ...(b?.said !== undefined && b.said !== b.sum ? ['sum'] : [])].sort().join(' ');
      assert.deepEqual([b?.items.length, b?.sum, kinds], [lines, sum, asks.split(' ').sort().join(' ')], how);
      assert.ok(b!.items.every((i) => /\p{L}{3}/u.test(i.name) && !/\$|\d{2}\/\d{2}/.test(i.name)), `${how}: ${b!.items.map((i) => i.name).join(' | ')}`);
    }
  });

  it('leaves alone what is there more than once for a reason, and what comes sterile or for an operation', () => {
    const none = (...l: string[]) => assert.deepEqual(bill(...FOUR, ...l).ask.map((a) => `${a.why} ${a.name}`), [], l.join(' / '));
    none('12/15/2026 93005 EKG 12 LEAD $180.00');
    none('12/14/2026 93005 EKG 12 LEAD $90.00');
    none('12/14/2026 STERILE GLOVES SURGICAL $22.00', '12/14/2026 WARMING GOWN $41.00');
    none('12/14/2026 80053 COMP METABOLIC PANEL $412.00', '12/15/2026 82947 GLUCOSE $30.00');
    none('12/14/2026 82465 CHOLESTEROL $30.00', '12/14/2026 84478 TRIGLYCERIDES $30.00');
    const three = bill(...FOUR, '12/14/2026 93005 EKG 12 LEAD $180.00', '12/14/2026 93005 EKG 12 LEAD $180.00').ask;
    assert.deepEqual(three.map((a) => [a.why, a.cents, a.say]), [['twice', 36_000, 'there 3 times on the same day, $180.00 each']]);
  });

  it('counts each line once, whatever else could be said about it', () => {
    const b = chargesIn(`${TOP}Patient: O Hill\nAdmitted: 12/14/2026 Discharged: 12/15/2026\n${[...FOUR, '12/18/2026 GLOVES $20.00', '12/18/2026 GLOVES $20.00'].join('\n')}`)!;
    assert.deepEqual(b.ask.map((a) => a.why), ['outside', 'outside']);
    assert.equal(b.worth, 4_000);
  });

  it('is not looked for in anything else, and a very long text does not hold the page up', () => {
    const read = (p: string) => readFileSync(at(p), 'utf8'), week = (w: string[], f: (x: string, i: number) => string) => w.map(f).join('\n');
    for (const [what, text] of [
      ['a statement', read('public/samples/bank-statement.csv')], ['the changelog', read('src/data/changelog.ts')], ['its own page', read('src/app/hospital-bill/page.tsx')],
      ['a bank that paid clinics', `Date,Description,Amount\n${week(['CITY DENTAL CLINIC', 'MUSEUM ADMISSION', 'INSURANCE PAYMENT', 'ST ALDER HOSPITAL PARKING', 'PATIENT PORTAL COPAY'], (w, i) => `12/0${i + 1}/2026,"${w}",-${20 + i}.50`)}`],
      ['a card statement', `Account activity\n${week(['DENTAL ASSOCIATES', 'QUICKFUEL 0467', 'KETTLE & BEAN', 'BRIGHTLINE ELECTRIC'], (w, i) => `12/0${i + 1} ${w} ${30 + i}.20`)}\nMinimum payment due $35.00\nNew balance $812.20`],
      ['a garage', 'INVOICE 2281\nQty  Description  Unit price  Amount\n4  Tyre 205/55  $88.00  $352.00\n1  Wheel alignment  $90.00  $90.00\n1  Oil change  $64.00  $64.00\n2  Wiper  $14.00  $28.00\nTotal  $534.00\nAmount due  $534.00'],
      ['a policy', 'Schedule of benefits\nHospital stay  per day  $250.00\nEmergency room visit  $150.00\nAmbulance  $400.00\nPhysician visit  $45.00\nThe insurer pays these amounts to the policyholder after discharge from the hospital.'],
      ['what a clinic asks', 'Fenmoor Clinic, what a visit costs\nConsultation  $210.00\nBlood draw  $30.00\nUltrasound  $195.00\nX-ray  $120.00\nVaccine  $60.00'],
      ['a pay slip', 'Earnings statement  Units  Rate  Amount\nRegular pay  80.00  22.00  1,760.00\nOvertime  4.00  33.00  132.00\nMedical insurance  -88.00\nDental  -12.00\nTotal  1,792.00'],
    ] as const) assert.deepEqual([chargesIn(text), onlySums(text)], [null, false], what);
    const t0 = process.cpuUsage().user, words = 'itemized bill patient: cpt hospital ';
    for (const s of ['\n12/03/2026 Saline 12 something 70 and more\n'.repeat(20_000), Array.from({ length: 1_990 }, (_, i) => `\n12/03/2026 99213 Saline ${i % 400} 2 $${i % 300}.10`).join(''), `\nSaline ${'1.00 '.repeat(70)}`.repeat(2_700), `Saline ${'1.00 2 '.repeat(100_000)}`, `\nSaline ${' '.repeat(350)}1.00`.repeat(2_600), `\nSaline ${'1,234'.repeat(70)}`.repeat(2_700), `\n${'12/03/2026 '.repeat(35)}`.repeat(2_500), 'admitted date '.repeat(70_000), `\n12/03/2026 ${'Saline dr '.repeat(30)}$1.00`.repeat(2_500)]) chargesIn(words + s);
    assert.ok(process.cpuUsage().user - t0 < 6_000_000, `${(process.cpuUsage().user - t0) / 1000} ms`);
  });

  it('is told apart from a bill that only says what it comes to', () => {
    const sums = 'Harrow Vale Medical Center\nPatient: O Hill\nHospital services 12/04/2026 - 12/06/2026\nTotal charges  $30,424.00\nInsurance payment  -$11,600.00\nAmount you owe  $4,950.00';
    assert.deepEqual([chargesIn(sums), onlySums(sums), onlySums(paper.text)], [null, true, false]);
    assert.deepEqual([noCharges(attachWords('a', sums)), noCharges(paper), questionsFor(attachWords('a', sums))], [true, false, FILE_QUESTIONS]);
  });
});

describe('whose bill it is', () => {
  const name = 'Zuzka Prochazkova', each = (f: (r: readonly string[], i: number) => string, head = '') => `${TOP}${head}${head && '\n'}${ROWS.map(f).join('\n')}`;
  it('never goes along in the name of a charge, though it stands in every row', () => {
    for (const [how, text] of [
      ['a table, the patient first', each(([c, d, q, m]) => `${name},12/14/2026,${c},${d},${q},"${m}"`, 'Patient,Date,Code,Description,Qty,Amount')],
      ['family name first, and the birthday', each(([c, d, q, m]) => `"Prochazkova, Zuzka","04/11/1989","12/14/2026","${c}","${d}","${q}","${m}"`, '"Patient","DOB","Date","Code","Description","Qty","Amount"')],
      ['a number, the name and the doctor', each(([, d, , m]) => `88213-A,${name},Dr. Tobias Wren,${d},"${m}"`, 'Account,Patient,Provider,Description,Amount')],
      ['tabs', each(([, d, , m]) => `12/14/2026\t${name}\t${d}\t${m}`, 'Date\tPatient\tDescription\tCharges')],
      ['words with one space between them', each(([, d, , m]) => `${name} ${d} ${m}`)],
      ['the day before the name', each(([c, d, q, m]) => `12/14/2026 ${c} ${name} ${d} ${q} $${m}`)],
      ['the doctor behind', each(([c, d, , m]) => `12/14/2026 ${c} ${d} DR ${name.toUpperCase()} $${m}`)],
      ['a doctor on some lines', each(([c, d, , m], i) => `12/14/2026 ${c} ${d}${i % 2 ? ` ${name.toUpperCase()}, MD` : ''} $${m}`)],
      ['one row alone', each(([c, d, , m], i) => `12/14/2026 ${c} ${i === 2 ? `${name} ` : ''}${d} $${m}`, `Patient: ${name}`)],
      ['a doctor nobody calls one', each(([c, d, , m], i) => `12/14/2026 ${c} ${d}${i === 1 ? ' MARY JOHNSON' : i === 3 ? ' JOHNSON, MARY' : ''} $${m}`)],
      ['capitals and a comma', each(([c, d, , m], i) => `12/14/2026 ${c} ${d}${i ? '' : ' PROCHAZKOVA,ZUZKA'} $${m}`, 'PATIENT NAME: PROCHAZKOVA, ZUZKA')],
    ] as const) {
      const got = chargesIn(text);
      assert.deepEqual(got?.items.map((i) => i.name), ROWS.map((r) => r[1]), how);
      for (const a of [undefined, 'ask', 'what'] as const) assert.doesNotMatch(chargesText(got!, a), /zuzka|prochazkova|wren|johnson|mary|88213|1989|2026|tarn/i, how);
    }
  });
  it('is found where the bill says it, and neither the codes nor a scan are taken for a number or a firm', () => {
    assert.deepEqual(keepBack(paper).hidden.map((h) => `${h.kind} ${h.show}`).sort(), ['address 220 Quarry Road', 'date 08/19/1984', 'name Rosalind Achterberg', 'number 7730-118254', 'phone 555-010-3364']);
    for (const q of ['Hi?', ...BILL_QUESTIONS]) assert.doesNotMatch(wentWith(keepBack(paper), q), /Company|Person|\[/);
    assert.match(wentWith(keepBack(paper), 'Hi?'), /- day 2, ULTRASOUND ABDOMEN LIMITED \(76705\): \$1,184\.00/);
  });
  it('and a charge keeps the words that are its own', () => {
    const things = ['JACKSON PRATT DRAIN', 'FOLEY CATHETER TRAY', 'WALKER FOLDING', 'THOMAS SPLINT', 'HOLTER MONITOR 24 HR', 'LACTATED RINGERS 1000 ML', 'ALLEN TEST', 'TED HOSE THIGH HIGH', 'GRAM STAIN'];
    assert.deepEqual(bill(...things.map((n, i) => `12/14/2026 ${n} $${100 + i}.00`)).items.map((i) => i.name), things);
    const lines = ['PHYSICAL THERAPY EVAL', 'PHYSICAL THERAPY 15 MIN', 'PHYSICAL THERAPY GROUP', 'PHYSICAL THERAPY HOME', 'PHYSICAL THERAPY GAIT'].map((n, i) => `12/14/2026 ${n} $${100 + i}.00`), b = chargesIn(`${TOP}Patient type: Emergency Room   Patient: O Hill\n${lines.join('\n')}`)!;
    assert.deepEqual(b.items.map((i) => i.name), ['PHYSICAL THERAPY EVAL', 'PHYSICAL THERAPY 15 MIN', 'PHYSICAL THERAPY GROUP', 'PHYSICAL THERAPY HOME', 'PHYSICAL THERAPY GAIT']);
    assert.equal(bill('12/14/2026 EMERGENCY ROOM LEVEL 3 $900.00', ...FOUR).items[0]!.name, 'EMERGENCY ROOM LEVEL 3');
  });
});

describe('a question about a hospital bill', () => {
  const file = keepBack(paper), gone = leaving(file), MINE = /rosalind|achterberg|harrow|vale|\b2026\b|12\/0\d|7730|118254|1984|insur/i;

  it('takes along its charges, whatever is asked, and no other line of it', () => {
    assert.match(file.text, MINE, 'they are in the file');
    for (const q of [...BILL_QUESTIONS, 'Whose bill is this, and which hospital sent it?', 'Why is the CT so much, and when was I there?']) {
      const sent = withFile(q, gone);
      assert.ok(sent.startsWith(`${q}\n\nMy medical bill:\nAn itemized medical bill, 28 lines, $30,424.00 in all, for a stay of 2 nights.`), sent.slice(0, 200));
      assert.doesNotMatch(sent.slice(q.length), MINE);
      assert.ok(sent.endsWith(wentWith(file, q)), 'and the page shows just that');
    }
    for (const r of [requestFitting(16_000, 'm', BILL_QUESTIONS[0], [], file), requestFitting(16_000, 'm', 'And the rest?', [{ q: BILL_QUESTIONS[0], a: 'Ask about the CT.', file }])]) {
      assert.doesNotMatch(JSON.stringify(r).replace(/"apart":"[^"]*"/, ''), MINE);
      assert.match(r.messages[0]!.content, /^Answer plainly in under 200 words, from the charges that come with the question and from what is commonly known about them\. Nobody has said yet that any of them is wrong, /);
    }
  });

  it('that the page offers takes along what was found for that one, and one of your own takes every charge', () => {
    const [ask, letter, what] = BILL_QUESTIONS.map((q) => wentWith(file, q)), own = wentWith(file, 'Hi?');
    assert.deepEqual([...BILL_ABOUT], ['ask', 'ask', 'what']);
    assert.equal(ask, letter);
    assert.match(ask!, /every sum below is whole already\.\nLeft to pay: \$4,950\.00\.\nWorth asking the billing office about, \$9,606\.00 together:\n- CT ABDOMEN PELVIS W\/ CONTRAST \(74177\), \$5,860\.00: there twice[^]*3 days billed at \$2,980\.00 each, and the patient stayed 2 nights[^]*\nWorth a question too, and not in that sum:\n- EMERGENCY DEPT VISIT LEVEL 5/);
    assert.doesNotMatch(ask!, /VENIPUNCTURE|TROPONIN/, 'nothing that raised no question');
    assert.match(what!, /- CT ABDOMEN PELVIS W\/ CONTRAST \(74177\): \$11,720\.00, 39% in 2 lines, a scan made of many X-rays\n[^]*- 15 others: \$2,219\.00, 7%$/);
    assert.match(own, /Left to pay: \$4,950\.00\.[^]*Its lines:\n- day 1, EMERGENCY[^]*- day 5, PHYSICAL THERAPY EVAL/);
    // A talk that began with one of them goes on with all of it.
    const next = requestFitting(16_000, 'm', 'What was the troponin for?', [{ q: BILL_QUESTIONS[0], a: 'Ask about the CT.', file }]);
    assert.match(next.messages.at(-1)!.content, /TROPONIN I \(84484\): \$318\.00, a blood test for strain on the heart/);
  });

  it('is offered with questions somebody has about one, and a bill is told apart from everything else', () => {
    assert.equal(questionsFor(file), BILL_QUESTIONS);
    assert.equal(questionsFor({ ...attachWords('My charges', paper.text), page: true }), BILL_QUESTIONS, 'on a hospital\u2019s own page as well');
    assert.match(withFile('Hi?', leaving({ ...attachWords('My charges', paper.text), page: true })), /^Hi\?\n\nMy medical bill:/);
    for (const f of [{ ...paper, chat: true as const }, { ...paper, mail: [] }, attachWords('a', 'Some words.'), attachWords('b.csv', readFileSync(at('public/samples/bank-statement.csv'), 'utf8')), ...others]) assert.equal(billOf(f), null);
    assert.deepEqual([labsOf(paper), statementOf(paper)], [null, null]);
  });

  it('never grows past what fits beside a question, and says how many it left out', () => {
    const long = (n: number, same: boolean) => chargesIn(`${TOP}Patient: O Hill\n${Array.from({ length: n }, (_, i) => (same ? i >> 1 : i)).map((i) => `12/14/2026 A9${String(i % 900).padStart(3, '0')} Something with a rather long name that a hospital gave it for no reason anybody knows, part ${i} $${100 + i}.10`).join('\n')}`)!;
    for (const b of [long(1_500, false), long(1_500, true)]) for (const a of [undefined, 'ask', 'what'] as const) assert.ok(new TextEncoder().encode(JSON.stringify(chargesText(b, a))).length < FILE_BYTES - 400, `${a} ${chargesText(b, a).length}`);
    assert.match(chargesText(long(1_500, false)), /\nIts \d+ largest lines:\n/);
    assert.match(chargesText(long(90, true), 'ask'), /\n- 29 more, \$[\d,.]+$/);
  });

  it('is on a page of its own that asks for one, shows what it found and says what goes', () => {
    const page = src('app/hospital-bill/page.tsx'), kept = src('components/KeptBack.tsx'), shown = src('components/Charges.tsx');
    assert.match(page, /<TryBox bill \/>/);
    assert.match(page, /It doesn\u2019t say a charge is wrong\./);
    assert.match(src('components/TryBox.tsx'), /bill && !file \? \(\s*<AddBill onFiles=\{addFiles\}/);
    assert.match(src('components/Attach.tsx'), /import\('@\/lib\/samplebill'\)/);
    assert.match(kept, /if \(bill\) return <>\{read\}<Charges b=\{bill\} photo=\{!!file\.photo\} stays=\{listOf\(here\)\} goes=\{\[/);
    assert.match(shown, /<b>Only charges go, whatever you ask\.<\/b>[^]*<pre>\{goes\}<\/pre>/);
    assert.match(shown, /doesn&apos;t make it wrong/);
    for (const f of ['lib/charges.ts', 'components/Charges.tsx']) assert.doesNotMatch(src(f), /fetch\(|localStorage|sessionStorage|sendBeacon/, f);
    assert.equal(src('lib/charges.ts'), readFileSync(fileURLToPath(new URL('../src/charges.ts', import.meta.url)), 'utf8'), 'the browser and the terminal read alike');
  });
});

describe('a hospital bill in a terminal and for an agent', () => {
  it('is laid out in lines that fit the window: the sum, the charge and why', () => {
    for (const wide of [60, 80, 100]) for (const l of worthText(sample, wide).split('\n')) assert.ok(l.length < wide, `${wide}: ${l}`);
    assert.match(worthText(sample), /^ {2}\$5,860\.00 {2}CT ABDOMEN PELVIS W\/ CONTRAST\n {13}there twice on the same day, \$5,860\.00 each\n/);
    assert.equal(worthIn(sample), '$9,606.00 of $30,424.00 is worth a question');
    assert.equal(worthIn(bill(...FOUR)), 'nothing stands out on its 4 lines');
    assert.equal(chargesOn('Just a few words about a hospital and a bill.'), null);
  });

  it('goes to an agent\u2019s question as charges alone', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bill-')), mine = 'rosalind-achterberg-december.pdf', shelf = new Shelf(root), private_ = /rosalind|achterberg|harrow|2026/i;
    writeFileSync(join(root, mine), PDF);
    writeFileSync(join(root, 'achterberg-june.txt'), `${TOP}Patient: Rosalind Achterberg   CPT\n${FOUR.join('\n')}`);
    const [page] = await shelf.read(mine), asked = withPages('What should I ask?', [page!]);
    assert.ok(asked.startsWith('What should I ask?\n\n--- Medical bill ---\nAn itemized medical bill, 28 lines'), asked.slice(0, 200));
    assert.doesNotMatch(asked, private_, 'nor does the name of the file');
    assert.match(page!.found!, /^this computer read 28 charges in rosalind-achterberg-december\.pdf, and only they went, with what is worth asking /);
    const two = await shelf.read([mine, 'achterberg-june.txt']);
    assert.deepEqual(two.map((p) => p.name), ['Medical bill 1', 'Medical bill 2']);
    assert.doesNotMatch(withPages('Which one is worse?', two), private_);
    await assert.rejects(shelf.read('achterberg-june.txt', '1-2'), /achterberg-june\.txt is a medical bill, and only its charges are ever sent\. Ask about it without lines/);
  });
});

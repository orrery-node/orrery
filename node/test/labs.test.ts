// What is outside its range in a lab report, found by the reader's own computer (labs.ts), and what of the report goes with a
// question: the tests, their numbers and ranges, and never another line of it.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { attach, attachWords, FILE_BYTES, labsOf, leaving, questionsFor, statementOf, wentWith, withFile } from '../../web/src/lib/attach.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { LAB_QUESTIONS, STATEMENT_QUESTIONS } from '../../web/src/lib/questions.ts';
import { labsIn, labsText, type Test } from '../src/labs.ts';
import { labsOn, resultsIn, resultsText } from '../src/letter.ts';
import { Shelf, withPages } from '../src/shelf.ts';

const at = (p: string) => fileURLToPath(new URL(`../../web/${p}`, import.meta.url)), src = (p: string) => readFileSync(at(`src/${p}`), 'utf8');
const PDF = new Uint8Array(readFileSync(at('public/samples/blood-results.pdf')));
const report = await attach('results.pdf', PDF), sample = labsIn(report.text)!;
const said = (t: Test | undefined) => (t ? `${t.name}|${t.value}|${t.side ?? ''}` : null);

type R = [name: string, value: string, unit: string, range: string, flag: '' | 'H' | 'L'];
const ROWS: R[] = [
  ['Hemoglobin', '11.2', 'g/dL', '11.7-15.5', 'L'], ['MCV', '77', 'fL', '80-100', 'L'], ['Platelets', '312', 'x10E3/uL', '150-450', ''], ['WBC', '6.1', 'x10E3/uL', '3.4-10.8', ''], ['Hemoglobin A1c', '5.4', '%', '4.8-5.6', ''],
  ['Sodium', '140', 'mmol/L', '134-144', ''], ['eGFR', '101', 'mL/min/1.73', '>59', ''], ['LDL Cholesterol', '118', 'mg/dL', '<100', 'H'], ['Vitamin D, 25-Hydroxy', '19.4', 'ng/mL', '30.0-100.0', 'L'], ['TSH', '2.310', 'uIU/mL', '0.450-4.500', ''], ['CRP', '<0.3', 'mg/L', '<5.0', ''],
];
const word = (f: string) => (f === 'H' ? 'High' : f === 'L' ? 'Low' : ''), apart = (r: string) => r.replace('-', ' - ');
const LAID_OUT: Record<string, (r: R) => string> = {
  'name, number, mark, unit, range': ([n, v, u, r, f]) => `${n} ${v} ${word(f)} ${u} ${r} 01`,
  'a footnote beside the name': ([n, v, u, r, f]) => `${n} 01 ${v} ${word(f)} ${u} ${r}`,
  'the last time in a column of its own': ([n, v, u, r, f]) => `${n} ${v} ${word(f)} ${v} 06/14/2025 ${u} ${r}`,
  'the unit last': ([n, v, u, r, f]) => `${n.toUpperCase()} ${v} ${f} ${r.replace('<', '< OR = ').replace('>', '> OR = ')} ${u} (calc)`,
  'a table with tabs': ([n, v, u, r]) => `${n}\t${v} ${u}\t${apart(r)} ${u}`,
  'name, range and number under each other': ([n, v, u, r, f]) => `${n}\nNormal range: ${apart(r)} ${u}\n${v}\n${word(f)}\n`,
  'name, number and range under each other': ([n, v, u, r, f]) => `${n}\n${v} ${u}\nNormal range: ${apart(r)} ${u}\n${f === 'L' ? 'Below low reference limit' : f === 'H' ? 'Above high reference limit' : ''}\n`,
  'square brackets': ([n, v, u, r]) => `${n} ${v} ${u} [${apart(r)}]`,
  'the range first': ([n, v, u, r, f]) => `${n} ${apart(r)} ${v} ${f} ${u}`,
  'the unit beside the name': ([n, v, u, r, f]) => `${n} (${u}) ${v} ${f} ${apart(r)}`,
  'a file with commas': ([n, v, u, r, f]) => `"${n}",${v},${u},${r},${word(f)}`,
  'semicolons and a decimal comma': ([n, v, u, r, f]) => [n, v.replace('.', ','), u, r.replaceAll('.', ','), f].join(';'),
  'no mark at all': ([n, v, u, r]) => `${n} ${v} ${u} ${r}`,
  'the mark stuck to the number': ([n, v, u, r, f]) => `${n} ${v}${f} ${u} ${r}`,
  'a star': ([n, v, u, r, f]) => `${n} ${v}${f ? '*' : ''} ${u} ${r}`,
  'an arrow': ([n, v, u, r, f]) => `${n} ${v} ${f === 'H' ? '\u2191' : f === 'L' ? '\u2193' : ''} ${u} ${r}`,
  'the word to': ([n, v, u, r]) => `${n}: ${v} ${u} (ref ${r.replace('-', ' to ')})`,
};
const AROUND = ['Fennel Row Diagnostics\nPatient: Imogen Ashdown   DOB: 04/11/1989   Age: 37\nPatient ID: 4471-20983   Phone: (555) 010-4471\nCollected: 12/14/2026 08:12 AM\nTest  Result  Flag  Units  Reference Range\n',
  '\nPrediabetes: 5.7 - 6.4\nDiabetes: >6.4\nGlycemic control for adults with diabetes: <7.0\nPage 1 of 2\n01: Fennel Row Lab 12 1480 Mill Street, Suite 4-12\nFor inquiries, the physician may contact Branch: 555-010-7781 Lab: 555-010-2210'];

describe('what is outside its range in a lab report', () => {
  it('is what the made-up report has marked, and nothing else, with every test read once', () => {
    assert.equal(sample.tests.length, 41);
    assert.deepEqual(sample.out.map((t) => `${t.name} ${t.value} ${t.side}`), ['Hemoglobin 11.2 below', 'Hematocrit 34.8 below', 'MCV 77.0 below', 'MCH 24.8 below', 'RDW 15.9 above', 'Iron, total 31 below', 'Iron saturation 7 below', 'Ferritin 7 below', 'LDL cholesterol 118 above', 'Vitamin D, 25-Hydroxy 19 below']);
    assert.ok(sample.out.every((t) => t.is && t.unit && t.range), 'each says what it measures');
    assert.deepEqual(sample.tests.find((t) => t.name === 'eGFR'), { name: 'eGFR', value: '112', unit: 'mL/min/1.73m2', range: 'at least 60', is: 'how well the kidneys filter', at: 0.47 });
  });

  it('is the same however a laboratory, a hospital or an app lays it out', () => {
    for (const [how, f] of Object.entries(LAID_OUT)) {
      // Two numbers under something, and nothing that says which is the range: read, and not held against each other.
      const rows = how === 'the range first' ? ROWS.filter((r) => r[0] !== 'CRP') : ROWS, got = labsIn(AROUND.join(rows.map(f).join('\n')));
      assert.deepEqual(got?.tests.map((t) => `${t.name.toLowerCase()} ${t.value.replace(',', '.')} ${t.side ?? ''}`), rows.map(([n, v, , , fl]) => `${n.toLowerCase()} ${v} ${fl === 'L' ? 'below' : fl === 'H' ? 'above' : ''}`), how);
    }
  });

  it('is found on the awkward lines too, and a number that sits on the end of its range is inside', () => {
    const base = 'Glucose 92 mg/dL 70-99\nSodium 140 mmol/L 134-144\nPotassium 4.2 mmol/L 3.5-5.2\n';
    for (const [line, want] of [
      ['CA 19-9 12 U/mL 0-35', 'CA 19-9|12|'], ['Vitamin D 25 Hydroxy 22 L 30-100 ng/mL', 'Vitamin D 25 Hydroxy|22|below'], ['WBC Count 11,400 /uL 4,000-11,000', 'WBC Count|11,400|above'], ['Platelet Count 143,000 cells/uL 150,000-450,000', 'Platelet Count|143,000|below'],
      ['LDL/HDL Ratio 3.9 High ratio 0.0-3.2', 'LDL/HDL Ratio|3.9|above'], ['Protein, Urine Trace Negative/Trace', 'Protein, Urine|Trace|'], ['Nitrite, Urine Positive Abnormal Negative', 'Nitrite, Urine|Positive|not as expected'], ['HIV Screen Non-Reactive Non Reactive', 'HIV Screen|Non-Reactive|'],
      ['Ferritin 154 ng/mL 16-154', 'Ferritin|154|'], ['Triglycerides 150 mg/dL <150', 'Triglycerides|150|above'], ['HDL Cholesterol 40 mg/dL > OR = 40', 'HDL Cholesterol|40|'], ['HDL Cholesterol 39 mg/dL >39', 'HDL Cholesterol|39|below'],
      ['Troponin T <0.01 ng/mL 0.00-0.04', 'Troponin T|<0.01|'], ['TSH <0.01 mIU/L 0.40-4.50', 'TSH|<0.01|below'], ['Vitamin B12 >2000 pg/mL 232-1245', 'Vitamin B12|>2000|above'], ['Ferritin 9 L ng/mL', 'Ferritin|9|below'], ['Insulin-like Growth Factor 1 187 ng/mL 88-246', 'Insulin-like Growth Factor 1|187|'], ['Factor 8 48 L 50-150 %', 'Factor 8|48|below'], ['Haematocrit 0.34 L/L 0.36-0.46', 'Haematocrit|0.34|below'],
      ['Prediabetes: 5.7 - 6.4', null], ['LDL goal for people with diabetes <70 mg/dL', null], ['Collected 12/14/2026 08:12 - 08:20', null], ['Dr. Tobias Wren 555-010-7781 9-5', null], ['Your next visit is on 14 January, between 9 and 5.', null], ['Age 37 18-99', null], ['Iron 8 mg per serving, 45% of what an adult needs in a day', null],
      // Somebody's name, age and number on one line, and two ranges to pick from: none of that is read as a result.
      ['Ashdown, Imogen 37 4471-20983', null], ['Imogen Ashdown 37 18-99', null], ['Ferritin 20 ng/mL 15-150 30-400', null], ['Ferritin 20 ng/mL Male: 30-400 Female: 15-150', null],
      // The laboratory marked it, though the number is inside: its mark is told, and no side is made up.
      ['Prolactin 20 H ng/mL 4-23', 'Prolactin|20|not as expected'],
    ] as const) assert.equal(said(labsIn(base + line)!.tests[3]), want, line);
    const is = (line: string) => labsIn(base + line)!.tests[3]?.is;
    for (const [line, want] of [['Insulin-like Growth Factor 1 187 ng/mL 88-246', undefined], ['Insulin 6 uIU/mL 2-20', 'the hormone that brings blood sugar down'], ['CHOLESTEROL HDL 61 mg/dL 40-100', 'the cholesterol on its way out of the arteries'], ['CHOL/HDLC RATIO 3.2 (calc) <5.0', 'one kind of cholesterol against another'], ['Folate, RBC 600 ng/mL 280-1000', 'a vitamin that new cells need'],
      ['Erythrocyte Sedimentation Rate 12 mm/hr 0-20', 'a slower sign of inflammation'], ['Sex Hormone Binding Globulin 60 nmol/L 17-124', 'what carries testosterone and estrogen in the blood'], ['AST/ALT Ratio 1.1 ratio 0.8-2.0', undefined], ['Glucose, Urine 5 mg/dL 0-15', undefined], ['Specific gravity, urine 1.012 1.005-1.030', 'how concentrated the urine is']] as const) assert.equal(is(line), want, line);
  });

  it('stands on the line where the number is: inside the range or beside it, and never off the line', () => {
    for (const t of sample.tests) if (t.at !== undefined) {
      const ends = /^under|^up to/.test(t.range) ? [0, 0.75] : /^at least|^over/.test(t.range) ? [0.25, 1] : [0.25, 0.75];
      assert.equal(t.at < ends[0]! ? 'below' : t.at > ends[1]! ? 'above' : undefined, t.side, `${t.name} at ${t.at}`);
    }
    const far = labsIn('Glucose 9000 mg/dL 70-99\nSodium 0 mmol/L 134-144\nLDL 100000 mg/dL <100\n')!;
    assert.deepEqual(far.tests.map((t) => t.at), [0.98, 0.02, 0.98]);
  });

  it('is not looked for in anything else, and a very long text does not hold the page up', () => {
    const csv = readFileSync(at('public/samples/bank-statement.csv'), 'utf8');
    for (const [what, text] of [['a statement', csv], ['a price list', 'Small box 12 10-20 items\nLarge box 30 20-40 items\nPallet 4 1-6 items\n'], ['a recipe', 'Sodium 140 mg\nIron 8 mg\nPotassium 300 mg\n'], ['advice', 'Glucose should be between 70-99. Ferritin of 15-150 is usual, and sodium of 134-144.'], ['a readme', readFileSync(fileURLToPath(new URL('../README.md', import.meta.url)), 'utf8')], ['the changelog', src('data/changelog.ts')]] as const) assert.equal(labsIn(text), null, what);
    const t0 = process.cpuUsage().user;
    for (const s of [`Glucose sodium ${'1-2 1 '.repeat(120_000)}`, `sodium\n${`Glucose ${'1,234'.repeat(56)}\n`.repeat(3_300)}`, `sodium\n${`Glucose ${'1-2 1 a '.repeat(36)}\n`.repeat(3_300)}`, `glucose sodium\n${'70-99\n'.repeat(160_000)}`]) labsIn(s);
    assert.ok(process.cpuUsage().user - t0 < 6_000_000, `${(process.cpuUsage().user - t0) / 1000} ms`);
  });
});

describe('whose results they are', () => {
  const FIVE = [['Hemoglobin', '11.2', 'g/dL', '11.7-15.5'], ['Ferritin', '7', 'ng/mL', '16-154'], ['Sodium', '139', 'mmol/L', '135-146'], ['TSH', '2.31', 'mIU/L', '0.40-4.50'], ['Zonulin', '44', 'ng/mL', '10-60']] as const;
  const inEach = (head: string, f: (r: readonly string[], i: number) => string) => `${head}\n${FIVE.map(f).join('\n')}`, name = 'Zuzka Prochazkova';
  it('never goes along in the name of a test, though it stands in every row', () => {
    for (const [how, text] of [
      ['a table, the patient first', inEach('Patient,Test,Result,Unit,Range', (r) => `${name},${r.join(',')}`)],
      ['family name first, and the birthday', inEach('"Patient","DOB","Test","Result","Unit","Range"', (r) => `"Prochazkova, Zuzka","04/11/1989",${r.map((c) => `"${c}"`).join(',')}`)],
      ['a number, the name and what was drawn', inEach('MRN,Name,Specimen,Test,Result,Unit,Range', (r) => `88213-A,${name},Blood,${r.join(',')}`)],
      ['a number of digits alone', inEach('MRN,Name,Specimen,Test,Result,Unit,Range', (r) => `88213,${name},Blood,${r.join(',')}`)],
      ['the doctor after the test', inEach('Test,Ordered by,Result,Unit,Range', ([t, ...r]) => `${t},Dr. ${name},${r.join(',')}`)],
      ['tabs and a day', inEach('', (r) => `2026-12-14\t${name}\t${r.join('\t')}`)],
      ['words with one space between them', inEach('', (r) => `${name} ${r.join(' ')}`)],
      ['one row alone, a name nobody has on a list', inEach(`Patient Name ${name}`, (r, i) => `${i === 4 ? `${name} ` : ''}${r.join(' ')}`)],
      ['capitals beside the first test', inEach('Name: PROCHAZKOVA, ZUZKA', (r, i) => `${i ? '' : 'ZUZKA PROCHAZKOVA  '}${r.join('  ')}`)],
    ] as const) {
      const got = labsIn(text);
      assert.deepEqual(got?.tests.map((t) => `${t.name} ${t.value} ${t.side ?? ''}`.trim()), ['Hemoglobin 11.2 below', 'Ferritin 7 below', 'Sodium 139', 'TSH 2.31', 'Zonulin 44'], how);
      assert.doesNotMatch(labsText(got!), /zuzka|prochazkova|88213|1989|2026/i, how);
    }
  });
  it('and a test keeps the words that are its own', () => {
    const got = labsIn(['Metabolic panel  Total  Cholesterol  196  125-200 mg/dL', 'Iron studies  Iron  Saturation  7  16-45 %', 'High-sensitivity CRP 0.4 0.0-1.0 mg/L', 'Mean corpuscular volume 77.0 80-100 fL', 'Hemoglobin A1c 5.4 4.8-5.6 %', 'Direct LDL 90 0-99 mg/dL', 'Whole blood zinc 71 60-120 ug/dL'].join('\n'))!;
    assert.deepEqual(got.tests.map((t) => t.name), ['Cholesterol', 'Iron Saturation', 'High-sensitivity CRP', 'Mean corpuscular volume', 'Hemoglobin A1c', 'Direct LDL', 'Whole blood zinc']);
  });
});

describe('a question about a lab report', () => {
  const file = keepBack(report), gone = leaving(file), MINE = /imogen|ashdown|tobias|wren|fennel|mill street|04\/11|1989|12\/1[45]|2026|4471|20983|555|\b37\b|physician/i;

  it('takes the tests, their numbers and ranges, whatever is asked, and no other line of it', () => {
    assert.match(file.text, MINE, 'they are in the file');
    for (const q of [...LAB_QUESTIONS, 'Who is my doctor and when was this taken?', 'What about my iron, and what is my date of birth?']) {
      const sent = withFile(q, gone);
      assert.ok(sent.startsWith(`${q}\n\nMy lab results:\nResults from a lab report, 41 in all`), sent.slice(0, 160));
      assert.doesNotMatch(sent.slice(q.length), MINE);
      assert.ok(sent.endsWith(wentWith(file, q)), 'and the page shows just that');
      assert.match(sent, /Outside the range:\n- Hemoglobin: 11\.2 g\/dL, below 11\.7\u201315\.5\n[\s\S]*- LDL cholesterol: 118 mg\/dL, above 100\n[\s\S]*Inside the range:\n- White blood cell count: 6\.1 Thousand\/uL \(3\.8\u201310\.8\)/);
    }
    // The same through everything a question goes through on its way out, a follow-up included.
    for (const r of [requestFitting(16_000, 'm', 'What about my iron?', [], file), requestFitting(16_000, 'm', 'And the rest?', [{ q: 'What about my iron?', a: 'It is low.', file }])]) {
      assert.doesNotMatch(JSON.stringify(r).replace(/"apart":"[^"]*"/, ''), MINE);
      assert.match(r.messages[0]!.content, /^Answer plainly in under 150 words, from the results that come with the question and from what is commonly known about such tests\./);
    }
    assert.match(requestFitting(16_000, 'm', 'Hi?', [], attachWords('a.txt', 'Some words.')).messages[0]!.content, /^Answer plainly in under 150 words, from the text that comes with the question\./);
  });

  it('is offered with questions somebody has about one, and is told apart from everything else', () => {
    assert.equal(questionsFor(file), LAB_QUESTIONS);
    assert.equal(questionsFor({ ...attachWords('Test results', report.text), page: true }), LAB_QUESTIONS, 'on a clinic\u2019s own page as well');
    assert.match(withFile('Hi?', leaving({ ...attachWords('Test results', report.text), page: true })), /^Hi\?\n\nMy lab results:/);
    for (const f of [{ ...report, chat: true as const }, { ...report, mail: [] }, attachWords('a', 'Some words.')]) assert.equal(labsOf(f), null);
    const statement = attachWords('b.csv', readFileSync(at('public/samples/bank-statement.csv'), 'utf8'));
    assert.deepEqual([labsOf(statement), statementOf(report), questionsFor(statement)], [null, null, STATEMENT_QUESTIONS]);
  });

  it('never grows past what fits beside a question, and says how many it left out', () => {
    const read = (out: (i: number) => boolean) => labsIn(`Sodium 140 mmol/L 134-144\n${Array.from({ length: 190 }, (_, i) => `Glucose two hours after breakfast, reading number R${i + 1} ${out(i) ? 120 : 92} mg/dL 70-99`).join('\n')}`)!, many = read((i) => i % 19 === 0), text = labsText(many);
    assert.equal(many.tests.length, 191);
    assert.equal(text.match(/, above 70\u201399/g)?.length, 10, 'everything outside is there');
    assert.match(text, /\n- and \d+ more$/);
    for (const t of [text, labsText(read(() => true))]) assert.ok(new TextEncoder().encode(JSON.stringify(t)).length < FILE_BYTES, `${t.length}`);
  });

  it('is on a page of its own that asks for one, shows what it found and says what goes', () => {
    const page = src('app/blood-test/page.tsx'), box = src('components/TryBox.tsx'), kept = src('components/KeptBack.tsx'), add = src('components/Attach.tsx');
    assert.match(page, /<TryBox labs \/>/);
    assert.match(page, /go to them and not to an AI/);
    assert.match(box, /labs && !file \? \(\s*<AddResults onFiles=\{addFiles\}/);
    assert.match(add, /import\('@\/lib\/sampleresults'\)/);
    assert.match(kept, /if \(labs\) return <>\{read\}<Results l=\{labs\} photo=\{!!file\.photo\} stays=\{listOf\(here\)\} goes=\{leaving\(file\)\.text\} open=\{open\} \/><\/>;/, 'the words shown are the words that go');
    assert.match(src('components/Results.tsx'), /<b>Only these tests, numbers and ranges go, whatever you ask\.<\/b>[^]*<pre>\{goes\}<\/pre>/);
    for (const f of ['lib/labs.ts', 'components/Results.tsx']) assert.doesNotMatch(src(f), /fetch\(|localStorage|sessionStorage|sendBeacon/, f);
    assert.equal(src('lib/labs.ts'), readFileSync(fileURLToPath(new URL('../src/labs.ts', import.meta.url)), 'utf8'), 'the browser and the terminal read alike');
  });
});

describe('a lab report in a terminal and for an agent', () => {
  it('is laid out in columns that fit the window, with what each test measures', () => {
    for (const wide of [60, 78, 100]) {
      const lines = resultsText(sample, wide).split('\n');
      assert.ok(lines.every((l) => l.length < Math.max(wide, 64)), `${wide}: ${lines.find((l) => l.length >= Math.max(wide, 64))}`);
      for (const t of sample.out) assert.ok(lines.some((l) => l.startsWith(`  ${t.name}`)), t.name);
    }
    assert.match(resultsText(sample), /^ {2}Hemoglobin +11\.2 g\/dL +below 11\.7\u201315\.5\n {4}what carries oxygen in the blood\n/);
    assert.equal(resultsIn(sample), '10 of 41 results are outside the range');
    assert.equal(resultsIn({ tests: sample.tests.filter((t) => !t.side), out: [] }), 'all 31 results are inside their range');
    assert.equal(labsOn('Just a few words about glucose and sodium.'), null);
  });

  it('goes to an agent\u2019s question as results alone', async () => {
    const root = mkdtempSync(join(tmpdir(), 'labs-'));
    const mine = 'imogen-ashdown-2026-12-14.pdf', shelf = new Shelf(root), private_ = /ashdown|imogen|wren|fennel|1989|2026/i;
    writeFileSync(join(root, mine), PDF);
    writeFileSync(join(root, 'ashdown-june.txt'), 'Patient: Imogen Ashdown\nHemoglobin 12.1 11.7-15.5 g/dL\nFerritin 19 16-154 ng/mL\nSodium 140 135-146 mmol/L\n');
    writeFileSync(join(root, 'notes.txt'), 'Ask about the tiredness.\n');
    const [page] = await shelf.read(mine), asked = withPages('What should I ask?', [page!]);
    assert.ok(asked.startsWith('What should I ask?\n\n--- Lab results ---\nResults from a lab report, 41 in all'), asked.slice(0, 200));
    assert.doesNotMatch(asked, private_, 'nor does the name of the file');
    assert.match(page!.found!, /^this computer read 41 results in imogen-ashdown-2026-12-14\.pdf, and only they went: /, 'the agent named the file, and is told which one it was');
    const two = await shelf.read([mine, 'notes.txt', 'ashdown-june.txt']), both = withPages('What changed?', two);
    assert.deepEqual(two.map((p) => p.name), ['Lab results 1', 'notes.txt', 'Lab results 2']);
    assert.doesNotMatch(both, private_);
    assert.match(two[2]!.found!, /3 results in ashdown-june\.txt, and only they went, as "Lab results 2": /);
    await assert.rejects(shelf.read('ashdown-june.txt', '1-2'), /ashdown-june\.txt is a lab report, and only its results are ever sent\. Ask about it without lines/, 'the lines around the results have the name in them');
  });
});

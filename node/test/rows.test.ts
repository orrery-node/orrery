// orrerynode.com/invoices: several files, each a sealed question of its own, and one table. Whatever the browser does here it
// does with the terminal's own code (table.ts). The computers are stand-ins that open and seal with a node's code.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { encrypt, mlkemKey, mlkemMessage, newEnclaveKey, openRequest, padFrame, wireMessage, type SealedBox } from '../src/seal.ts';
import { csvRows } from '../src/each.ts';
import { attach, billOf, labsOf, statementOf, type Attached } from '../../web/src/lib/attach.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { checksOf, csvOf, fillRows, MOST_ROWS, named, noteOn, paidFor, rowFor, tabsOf, type Row } from '../../web/src/lib/rows.ts';
import { LONG_BYTES } from '../../web/src/lib/sealbox.ts';
import { columnsIn, safeCell } from '../../web/src/lib/table.ts';

const url = (p: string) => new URL(`../../web/${p}`, import.meta.url), src = (p: string) => readFileSync(url(`src/${p}`), 'utf8');
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const COLUMNS = ['vendor', 'invoice number', 'date', 'total'];
const VAN = 'Osprey Van Hire\nRef OVH/77/12\nIssued 12/10/2026\nBalance to pay $232.80', PAPER = 'Lindenhof Papierwerk GmbH\nBill to: Greta Vollmer\nInvoice no. CH-20418\nRechnungsdatum 09.12.2026\nGesamtbetrag 841,20 EUR';
const paper = (name: string, text: string): Attached => ({ name, text });
const cells = (v: string, n: string | null, d: string, t: string) => JSON.stringify({ vendor: v, 'invoice number': n, date: d, total: t });

/** The site with some computers behind it. `say` is what a model writes about the request it was handed, or a refusal. */
function site(say: (asked: string, by: string, nth: number) => string | { status: number; error: string }, names = ['Alder', 'Birch']) {
  const nodes = names.map((name) => ({ name, address: Keypair.generate().publicKey.toBase58(), key: Keypair.generate(), wire: { ...newEnclaveKey(), mlkem: mlkemKey() } }));
  const asked: { by: string; words: string; system: string; request: string }[] = [], bodies: string[] = [];
  let open = 0, most = 0;
  const get = async (_: string, init: { body: string }): Promise<Response> => {
    bodies.push(init.body);
    const b = JSON.parse(init.body) as { not?: string[]; bytes?: number; sealed?: { to: string; box: string } & Record<string, string> };
    if (!b.sealed) {
      assert.equal(b.bytes, LONG_BYTES, 'a file goes in the larger box');
      return Response.json({ nodes: nodes.filter((n) => !b.not?.includes(n.address)).map((n) => ({ address: n.address, name: n.name, model: 'muse', outside: true, context: 32_000, node: hex(n.key.publicKey.toBytes()), key: hex(n.wire.publicKey), sig: hex(signerOf(n.key)(wireMessage(n.wire.publicKey))), mlkem: n.wire.mlkem.ek.toString('base64'), mlkemSig: hex(signerOf(n.key)(mlkemMessage(n.wire.publicKey, n.wire.mlkem.ek))) })) });
    }
    const n = nodes.find((x) => x.address === b.sealed!.to)!, opened = openRequest(n.wire, b.sealed as unknown as SealedBox), request = JSON.parse(opened.plaintext.toString('utf8')) as { messages: { role: string; content: string }[] };
    const words = request.messages.at(-1)!.content, said = say(words, n.name, asked.filter((a) => a.words === words).length);
    if (typeof said !== 'string') return Response.json({ error: said.error }, { status: said.status });
    asked.push({ by: n.name, words, system: request.messages[0]!.content, request: JSON.stringify(request) });
    most = Math.max(most, ++open);
    await new Promise((go) => setTimeout(go, 5));
    open--;
    const box = (d: string) => encrypt(opened.key, padFrame(JSON.stringify({ choices: [{ delta: { content: d } }] }))).toString('base64'), half = Math.ceil(said.length / 2);
    const paid = { t: 'paid', model: 'muse', provider: { address: n.address, name: n.name }, outside: true, inputTokens: 300, outputTokens: 40, cost: '0.000400', ttftMs: 5, totalMs: 9, sealed: 'browser', holderOff: 0, channel: null, spentToday: '0.01', card: null };
    return new Response([{ t: 'node', name: n.name, address: n.address, outside: true, sealed: 'browser', ms: 5 }, { t: 'box', d: box(said.slice(0, half)) }, { t: 'box', d: box(said.slice(half)) }, paid].map((e) => `${JSON.stringify(e)}\n`).join(''));
  };
  return { get, asked, bodies, nodes, most: () => most };
}
/** What the page keeps, and every state a row went through. */
async function fill(s: ReturnType<typeof site>, files: Attached[], columns = COLUMNS, before?: Row[]) {
  let rows = before ?? files.map((f) => rowFor(keepBack(f)));
  const went: string[] = [], again: [number, number][] = [];
  const stopped = await fillRows(rows.filter((r) => r.is !== 'done'), columns, (name, to) => { rows = rows.map((r) => (r.file.name === name ? to(r) : r)); went.push(`${name} ${rows.find((r) => r.file.name === name)!.is}`); }, s.get, { again: (n, ms) => again.push([n, ms]), pauseMs: 5 });
  return { rows, stopped, went, again };
}
const honest = (words: string) => (words.includes('OVH') ? cells('Osprey Van Hire', 'OVH/77/12', '2026-12-10', '$232.80') : cells(/Company A/.exec(words)?.[0] ?? 'Lindenhof', /Invoice no\. ([^\n]+)/.exec(words)![1]!, '2026-12-09', '841,20 EUR'));

describe('several files, one table', () => {
  it('asks about each on its own, one after another, and none of them brings another one along', async () => {
    const s = site(honest), { rows, stopped, went } = await fill(s, [paper('van.txt', VAN), paper('paper.txt', PAPER)]);
    assert.equal(stopped, null);
    assert.equal(s.asked.length, 2);
    assert.equal(s.most(), 1, 'there is room for other people\u2019s files in between');
    assert.ok(s.asked[0]!.words.includes('OVH/77/12') !== s.asked[1]!.words.includes('OVH/77/12'));
    assert.ok(!s.asked[0]!.request.includes('841,20') && !s.asked[1]!.request.includes('232.80'));
    assert.deepEqual(went.filter((w) => w.startsWith('van')).filter((w, i, a) => w !== a[i - 1]), ['van.txt asking', 'van.txt reading', 'van.txt done']);
    assert.deepEqual(rows.map((r) => r.is), ['done', 'done']);
    assert.deepEqual(rows[0]!.cells, ['Osprey Van Hire', 'OVH/77/12', '2026-12-10', '$232.80']);
  });
  it('sends stand-ins, tells the model so, and has the real ones back in the table', async () => {
    const s = site(honest), { rows } = await fill(s, [paper('Greta Vollmer.txt', PAPER)]), went = s.asked[0]!;
    assert.doesNotMatch(went.request, /Vollmer|20418|Greta/, 'neither the name, the number nor what the file is called');
    assert.match(went.system, /^Read the text that comes with the question and fill in what the question asks for, from that text alone\. Names and numbers were taken out/);
    assert.deepEqual(rows[0]!.cells.slice(0, 2), ['Lindenhof Papierwerk GmbH', 'CH-20418']);
    assert.deepEqual(checksOf(rows), [[]]);
    for (const b of s.bodies) assert.doesNotMatch(b, /Vollmer|20418|Lindenhof|invoice/i);
  });
  it('marks a number that is not in the file, and a day that reads two ways until another file settles it', async () => {
    const s = site(() => cells('Osprey Van Hire', 'OVH/77/12', '2026-10-12', '$323.80')), { rows } = await fill(s, [paper('van.txt', VAN)]), [check] = checksOf(rows);
    assert.equal(noteOn('total', check!), 'not in the file');
    assert.equal(noteOn('date', check!), '12/10/2026 can be read two ways');
    assert.equal(noteOn('vendor', check!), null);
    assert.equal(noteOn('invoice number', check!), null);
    const other = rowFor(paper('b.txt', 'Issued 12/25/2026')), [settled] = checksOf([...rows, other]);
    assert.equal(noteOn('date', settled!), '12/10/2026 reads as 2026-12-10');
  });
  it('asks another computer once more when an answer has none of the columns in it, and counts both as paid', async () => {
    const s = site((w, _by, nth) => (nth ? honest(w) : 'Here is a nice table for you!')), { rows, stopped, again } = await fill(s, [paper('van.txt', VAN)]);
    assert.equal(stopped, null);
    assert.deepEqual(again, [[1, 0]]);
    assert.deepEqual(s.asked.map((a) => a.by), ['Alder', 'Birch']);
    assert.equal(rows[0]!.is, 'done');
    assert.deepEqual(paidFor(rows), { usd: '0.000800', computers: 2, most: 1, asked: 2 });
  });
  it('stops at once when the site says that this was enough, and goes on later with what is missing', async () => {
    let left = 1;
    const no = 'Five questions per ten minutes from one address. Your own router has no such limit.', s = site((w) => (left-- > 0 ? honest(w) : { status: 429, error: no }));
    const first = await fill(s, [paper('van.txt', VAN), paper('paper.txt', PAPER), paper('c.txt', VAN)]);
    assert.equal(first.stopped, no);
    assert.deepEqual(first.rows.map((r) => r.is), ['done', 'missed', 'waits'], 'the third was never asked about');
    left = 5;
    const then = await fill(s, [], COLUMNS, first.rows);
    assert.deepEqual([then.stopped, then.rows.map((r) => r.is), s.asked.length], [null, ['done', 'done', 'done'], 3]);
  });
  it('waits a moment when other people\u2019s files are being read, and asks again', async () => {
    let busy = 3;
    const s = site((w) => (busy-- > 0 ? { status: 503, error: 'Other people\u2019s files are being read right now. Try again in a minute.' } : honest(w)));
    const { rows, stopped, again } = await fill(s, [paper('a.txt', VAN), paper('b.txt', VAN), paper('c.txt', VAN)]);
    assert.equal(stopped, null);
    assert.deepEqual(again, [[3, 5]]);
    assert.ok(rows.every((r) => r.is === 'done' && !r.why));
  });
  it('reads an invoice whole even when it looks like a statement, a lab report or a hospital bill', async () => {
    const bytes = readFileSync(url('public/samples/hospital-bill.pdf')), csv = readFileSync(url('public/samples/bank-statement.csv')), labs = readFileSync(url('public/samples/blood-results.pdf'));
    for (const [name, b, is] of [['a.pdf', bytes, billOf], ['b.csv', csv, statementOf], ['c.pdf', labs, labsOf]] as const) {
      const f = await attach(name, new Uint8Array(b));
      assert.ok(is(f), name);
      const r = rowFor(f).file;
      assert.ok(!billOf(r) && !statementOf(r) && !labsOf(r), name);
    }
  });
  it('gives two files of one name a row each', () => {
    assert.equal(named('invoice.pdf', ['a.pdf']), 'invoice.pdf');
    assert.equal(named('invoice.pdf', ['invoice.pdf', 'invoice 2.pdf']), 'invoice 3.pdf');
    assert.equal(named('.env', ['.env']), '.env 2');
  });
  it('makes a file a spreadsheet opens as it is, and nothing in it runs there', async () => {
    const s = site(() => cells('=HYPERLINK("http://x")', 'OVH/77/12', '2026-12-10', '-$232.80')), { rows } = await fill(s, [paper('van.txt', VAN)]), csv = csvOf(rows, COLUMNS);
    assert.ok(csv.startsWith('\ufefffile,vendor,invoice number,date,total,check\r\n'));
    assert.match(csv, /van\.txt,"'=HYPERLINK\(""http:\/\/x""\)",OVH\/77\/12,2026-12-10,-\$232\.80,/);
    assert.equal(csvRows(csv.slice(1)).length, 2);
    assert.equal(tabsOf(rows, COLUMNS).split('\n')[1]!.split('\t')[1], '\'=HYPERLINK("http://x")');
    assert.equal(safeCell('-$232.80'), '-$232.80');
    assert.equal(tabsOf([rowFor(paper('later.txt', VAN))], COLUMNS), 'file\tvendor\tinvoice number\tdate\ttotal\tcheck', 'a row nobody filled is not in it');
  });
  it('says what is wrong with a list of columns without speaking of flags', () => {
    for (const bad of ['', 'a, a', 'file, date', Array.from({ length: 13 }, (_, i) => `c${i}`).join(',')]) assert.throws(() => columnsIn(bad, 'Your list'), (e: Error) => !e.message.includes('--'), bad);
  });
});

describe('the page about invoices', () => {
  const page = src('app/invoices/page.tsx'), box = src('components/TableBox.tsx');
  it('uses the terminal\u2019s own code, and nothing that keeps or sends anything by itself', () => {
    assert.equal(src('lib/table.ts'), readFileSync(new URL('../src/table.ts', import.meta.url), 'utf8'), 'the browser and the terminal look up alike');
    for (const f of ['lib/table.ts', 'lib/rows.ts', 'data/invoices.ts']) assert.doesNotMatch(src(f), /fetch\(|localStorage|sessionStorage|sendBeacon/, f);
    assert.doesNotMatch(box, /localStorage|sessionStorage|sendBeacon|FormData/);
    assert.deepEqual(box.match(/fetch\([^)]*\)/g), ['fetch(url, init)'], 'only what lib/asksealed hands it');
  });
  it('takes as many files as the site answers questions, and shows what leaves before anything does', () => {
    assert.match(src('lib/free.ts'), new RegExp(`questions: ${MOST_ROWS}\\b`));
    assert.match(page, /Drop up to five\./);
    assert.match(box, /See what they read/);
    assert.match(page, /<TableBox \/>/);
  });
  it('looks in all the files for whom one of them only mentions, also in one that was here before', () => {
    assert.match(box, /const who = whoIn\(\[\.\.\.rows\.map\(\(r\) => r\.file\), \.\.\.got\]\.map\(\(f\) => f\.text\)\);/);
    assert.match(box, /keepBack\(f, \[\], who\)/);
    assert.match(box, /r\.is === 'waits' \? rowFor\(keepBack\(r\.file, r\.file\.hidden, who\)\) : r/);
  });
  it('shows a table that came back, with the mark this code puts on it', async () => {
    const { EXAMPLE, EXAMPLE_COLUMNS } = await import('../../web/src/data/invoices.ts');
    assert.deepEqual(EXAMPLE.map((r) => r.check), [[], [], [], [], ['date: 12/10/2026 can be read two ways']]);
    assert.ok(EXAMPLE.every((r) => r.cells.length === EXAMPLE_COLUMNS.length));
  });
  it('has three invoices for whoever has none, and reads every one of them', async () => {
    const { SAMPLE_INVOICES } = await import('../../web/src/lib/sampleinvoices.ts');
    const want = { 'copper-heron.pdf': ['CH-20418', '2026-12-03', '$1,043.50'], '2026-1187.pdf': ['2026-1187', '2026-12-09', '841,20 EUR'], 'scan_0031.pdf': ['OVH/77/12', '2026-12-10', '$232.80'] };
    for (const name of SAMPLE_INVOICES) {
      assert.ok(existsSync(url(`public/samples/invoices/${name}`)), name);
      const f = await attach(name, new Uint8Array(readFileSync(url(`public/samples/invoices/${name}`))));
      const { lookedUp } = await import('../../web/src/lib/table.ts');
      assert.deepEqual(lookedUp(want[name], ['number', 'date', 'total'], f.text).wrong, [], name);
    }
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { attach } from '../../web/src/lib/attach.ts';
import { pdfText, wordText } from '../../web/src/lib/papers.ts';

// A contract comes as a PDF or a Word file. The page reads the words out of it in the visitor's browser, with no library.
// The three files in fixtures/papers hold the same short lease, printed by Chrome, printed by macOS and saved for Word.
const file = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/papers/${name}`, import.meta.url)));
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const LEASE = flat(Buffer.from(file('lease.txt')).toString('utf8').replaceAll('\r\n', '\n'));

type Part = string | { dict: string; data: string | Buffer };
/** A PDF out of its objects, numbered from 1. Object 1 is its catalogue. */
function pdf(parts: Part[], o: { tail?: string } = {}): Uint8Array {
  const out: Buffer[] = [Buffer.from('%PDF-1.7\n%\u00e2\u00e3\n', 'latin1')];
  parts.forEach((p, i) => {
    if (typeof p === 'string') return void out.push(Buffer.from(p ? `${i + 1} 0 obj\n${p}\nendobj\n` : '', 'latin1'));
    const data = Buffer.isBuffer(p.data) ? p.data : Buffer.from(p.data, 'latin1');
    out.push(Buffer.from(`${i + 1} 0 obj\n<< ${p.dict} /Length ${data.length} >>\nstream\r\n`, 'latin1'), data, Buffer.from('\nendstream\nendobj\n'));
  });
  out.push(Buffer.from(o.tail ?? 'trailer << /Root 1 0 R >>\n%%EOF', 'latin1'));
  return new Uint8Array(Buffer.concat(out));
}
const HELVETICA = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
/** One page with this on it. F1 is Helvetica, and more objects go from number 6. */
const page = (content: string, more: Part[] = [], fonts = '', things = '') => pdf(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /Font << /F1 5 0 R ${fonts} >> /XObject << ${things} >> >> >>`, { dict: '', data: content }, HELVETICA, ...more]);
const said = (content: string, ...rest: [Part[]?, string?, string?]) => pdfText(page(content, ...rest));

it('the page and the package read files with one and the same code', () => {
  for (const f of ['papers.ts', 'closest.ts']) assert.equal(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), readFileSync(new URL(`../../web/src/lib/${f}`, import.meta.url), 'utf8'), f);
});

describe('the words in a PDF', () => {
  it('are all there and in order, from Chrome and from macOS', async () => {
    const chrome = await pdfText(file('chrome.pdf')), mac = await pdfText(file('macos.pdf'));
    assert.equal(flat(mac.replace(/\n/g, ' ')).replaceAll(' ', ''), LEASE.replaceAll(' ', ''));
    assert.ok(flat(chrome).includes(LEASE), chrome.slice(0, 400));
    assert.match(chrome, /Rent \$1,860\nDeposit \$2,790/, 'a row of a table stays a row');
    assert.ok(chrome.includes('\ud55c\uad6d\uc5b4 \uacc4\uc57d\uc11c, \u4e2d\u6587\u5408\u540c, na\u00efve caf\u00e9 \u201cquotes\u201d fine'), chrome.slice(-200));
    assert.match(chrome, /\n\n32\. LEAVING EARLY\. /, 'and a clause begins on a line of its own');
  });

  it('keep the spaces that are drawn as distance, and the lines that are drawn as height', async () => {
    assert.equal(await said('BT /F1 10 Tf 50 700 Td [(Clause)-300(32)20(.)] TJ 0 -12 Td (Two) Tj 40 0 Td (months) Tj 0 -40 Td (Then) Tj ET'), 'Clause 32.\nTwo months\n\nThen');
    assert.equal(await said('BT /F1 10 Tf 12 TL 50 700 Td (one) Tj T* (two) Tj (three) \' 1 0 (four) " ET'), 'one\ntwo\nthree\nfour');
    assert.equal(await said('q .1 0 0 -.1 0 800 cm BT /F1 100 Tf 1 0 0 -1 500 1000 Tm (up) Tj 1 0 0 -1 500 1120 Tm (side) Tj ET Q'), 'up\nside');
    assert.equal(await said('BT /F1 10 Tf 2.5 Tc 50 700 Td (wo) Tj 0 Tc 16 0 Td (rds apart) Tj ET'), 'w o rds apart', 'letters set apart by the width of a space');
    assert.equal(await said('BT /F1 12 Tf 0 1 -1 0 50 100 Tm (on its) Tj 0 1 -1 0 64 100 Tm (side) Tj ET'), 'on its\nside');
  });

  it('are read in every way a string is written, and past what is not text', async () => {
    assert.equal(await said('BT /F1 10 Tf (a \\(b\\) \\101\\\nc \\\\ (d)) Tj <2045 6> Tj ET % (not this)'), 'a (b) Ac \\ (d) E`');
    assert.equal(await said('BT /F1 10 Tf (before the picture) Tj ET BI /W 2 /H 2 /BPC 8 ID \u0001(Tj ET\u0002 EI BT /F1 10 Tf 0 -20 Td (and after it) Tj ET'), 'before the picture\nand after it');
    assert.equal(await said('BT /F1 10 Tf (\u0093quoted\u0094 \u0097 \u00a71 \u20acno) Tj ET'.replace('\u20ac', '\u0080')), '\u201cquoted\u201d \u2014 \u00a71 \u20acno');
  });

  it('come through a font of its own letters, by the table that says which they are', async () => {
    const table = '/CIDInit /ProcSet findresource begin 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0003> <0020> <0010> <D83DDD11> endbfchar 2 beginbfrange <0024> <003D> <0041> <0050> <0051> [<00660069> <D55C>] endbfrange endcmap';
    const more: Part[] = ['<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /ToUnicode 7 0 R /DescendantFonts [8 0 R] >>', { dict: '/Filter /FlateDecode', data: deflateSync(Buffer.from(table)) }, '<< /Subtype /CIDFontType2 /DW 600 /W [36 [700 700] 40 61 650] >>'];
    assert.equal(await said('BT /F2 10 Tf <00240025000300500051> Tj <0010> Tj ET', more, '/F2 6 0 R'), 'AB fi\ud55c\u{1f511}');
    const names = '<< /Type /Font /Subtype /Type1 /FirstChar 1 /Widths [500 500 500 500 500] /Encoding << /Differences [1 /fi /Eacute /quoteright /uni00A7 /g77] >> >>';
    assert.equal(await said('BT /F2 10 Tf (\u0001\u0002\u0003\u0004 and so on) Tj ET', [names], '/F2 6 0 R'), 'fi\u00c9\u2019\u00a7 and so on');
    const blind: Part[] = ['<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [7 0 R] >>', '<< /DW 600 >>'];
    await assert.rejects(said('BT /F2 10 Tf <002400250026002700280029> Tj ET', blind, '/F2 6 0 R'), /^Error: doesn\u2019t say which letters it is written in/);
  });

  it('come out of objects packed into others, of a form inside a page, and of the newest version of an object', async () => {
    const inside = ['<< /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 5 0 R >> /XObject << /Fm 7 0 R >> >> >>', '<< /Type /Page /Parent 2 0 R /Contents [4 0 R 9 0 R] >>', HELVETICA], at = inside.map((_, i) => inside.slice(0, i).join(' ').length + (i ? 1 : 0)), head = `2 ${at[0]} 3 ${at[1]} 5 ${at[2]} `;
    const packed = { dict: `/Type /ObjStm /N 3 /First ${head.length} /Filter /FlateDecode`, data: deflateSync(Buffer.from(head + inside.join(' '))) };
    const old = { dict: '', data: 'BT /F1 10 Tf 50 700 Td (an older page) Tj ET' }, now = '4 0 obj\n<< /Length 8 0 R >>\nstream\nBT /F1 10 Tf 50 700 Td (first) Tj ET /Fm Do\nendstream\nendobj\n';
    const b = pdf(['<< /Type /Catalog /Pages 2 0 R >>', '', '', old, '', packed, { dict: '/Subtype /Form /Matrix [1 0 0 1 0 -30]', data: 'BT /F1 10 Tf 50 700 Td (in a form) Tj ET' }, '43', { dict: '/Filter [/ASCII85Decode /FlateDecode]', data: `${to85(deflateSync(Buffer.from('BT /F1 10 Tf 50 600 Td (last) Tj ET')))}~>` }], { tail: `${now}trailer << /Root 1 0 R >>` });
    assert.equal(await pdfText(b), 'first\n\nin a form\n\nlast');
    // The same file with its end torn off has no list of pages, and still has the page.
    assert.equal(await pdfText(b.subarray(0, Buffer.from(b).indexOf('trailer'))), 'first\n\nin a form\n\nlast');
  });

  it('in Hebrew or Arabic are turned around, and the numbers in them are not', async () => {
    const drawn = [...'\u05e9\u05db\u05e8 \u05d3\u05d9\u05e8\u05d4'].reverse().join(''), codes = [...new Set(drawn.replace(' ', ''))], table = `${codes.length} beginbfchar ${codes.map((c, i) => `<${(i + 1).toString(16).padStart(2, '0')}> <${c.charCodeAt(0).toString(16).padStart(4, '0')}>`).join(' ')} endbfchar`;
    const hex = [...drawn].map((c) => (c === ' ' ? '20' : (codes.indexOf(c) + 1).toString(16).padStart(2, '0'))).join('');
    assert.equal(await said(`BT /F1 10 Tf ($1,860 a month ) Tj /F2 10 Tf <${hex}> Tj ET`, ['<< /Type /Font /Subtype /TrueType /Encoding /WinAnsiEncoding /ToUnicode 7 0 R >>', { dict: '', data: table }], '/F2 6 0 R'), '\u05e9\u05db\u05e8 \u05d3\u05d9\u05e8\u05d4 $1,860 a month');
  });

  it('are not made up when there are none: a scan, a locked file, one cut short', async () => {
    await assert.rejects(said('q 600 0 0 800 0 0 cm /Im Do Q', [{ dict: '/Subtype /Image /Filter /DCTDecode', data: '\u00ff\u00d8' }], '', '/Im 6 0 R'), /^Error: is a scan, pictures of its pages with no text in them$/);
    await assert.rejects(pdfText(pdf(['<< /Type /Catalog >>'], { tail: 'trailer << /Root 1 0 R /Encrypt 9 0 R >>' })), /^Error: is locked with a password or against copying/);
    for (const n of [9, 400, 5_000]) await assert.rejects(pdfText(file('chrome.pdf').subarray(0, n)), Error);
    // Rubbish ends, whatever it says about itself.
    await assert.rejects(pdfText(pdf(['<< /Type /Catalog /Pages 1 0 R /Kids [1 0 R 1 0 R] >>', '<< /Type /Pages /Kids [2 0 R] >>', '[[[[(((', '<< << << >> /W [0 99999999 1]'])), Error);
  });
});

/** Data in letters, the way some programs keep it. */
function to85(b: Buffer): string {
  let out = '';
  for (let i = 0; i < b.length; i += 4) {
    const n = Math.min(4, b.length - i), v = Buffer.concat([b.subarray(i, i + n), Buffer.alloc(4 - n)]).readUInt32BE();
    out += v || n < 4 ? [4, 3, 2, 1, 0].map((k) => String.fromCharCode(33 + (Math.floor(v / 85 ** k) % 85))).join('').slice(0, n + 1) : 'z';
  }
  return out;
}

/** A zip of these files, the first one packed and the others as they are. */
function zip(files: Record<string, string>): Uint8Array {
  const local: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  Object.entries(files).forEach(([name, text], i) => {
    const raw = Buffer.from(text), data = i ? raw : deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(i ? 0 : 8, 8); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(3, 28);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(i ? 0 : 8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    local.push(h, Buffer.from(name), Buffer.from('xyz'), data);
    list.push(c, Buffer.from(name));
    at += 33 + name.length + data.length;
  });
  const size = list.reduce((n, b) => n + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(list.length / 2, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...local, ...list, end]));
}
const doc = (body: string, numbering = '') => zip({ 'word/document.xml': `<w:document><w:body>${body}</w:body></w:document>`, 'word/numbering.xml': numbering });
const p = (text: string, how = '') => `<w:p w:rsidR="1">${how ? `<w:pPr>${how}</w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

describe('the words in a Word file', () => {
  it('are the words of the lease', async () => assert.equal(flat(await wordText(file('word.docx'))), LEASE));

  it('come with the numbers Word gives the clauses itself, so an answer can name one', async () => {
    const level = (i: number, how: string, as: string, start = 1) => `<w:lvl w:ilvl="${i}"><w:start w:val="${start}"/><w:numFmt w:val="${how}"/><w:lvlText w:val="${as}"/></w:lvl>`;
    const plan = `<w:abstractNum w:abstractNumId="7">${level(0, 'decimal', '%1.', 31)}${level(1, 'lowerLetter', '(%2)')}${level(2, 'upperRoman', '%1.%2.%3')}</w:abstractNum><w:abstractNum w:abstractNumId="8">${level(0, 'bullet', '\u00b7')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num>`;
    const at = (id: number, l: number) => `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="${id}"/></w:numPr>`;
    const text = await wordText(doc([p('Fire', at(1, 0)), p('Leaving early', at(1, 0)), p('notice', at(1, 1)), p('fee', at(1, 1)), p('paid', at(1, 2)), p('Renewal', at(1, 0)), p('rent', at(1, 1)), p('a key', at(2, 0)), p('plain', at(0, 0))].join(''), plan));
    assert.equal(text, '31. Fire\n32. Leaving early\n(a) notice\n(b) fee\n32.b.I paid\n33. Renewal\n(a) rent\n- a key\nplain');
  });

  it('come without what was deleted, said twice or written as a sign', async () => {
    const body = `${p('Tom &amp; Ana&#8217;s &lt;flat&gt;')}<w:p><w:r><w:t>one</w:t><w:tab/><w:t>two</w:t><w:br/><w:t>three</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p><mc:AlternateContent><mc:Choice>${p('box')}</mc:Choice><mc:Fallback>${p('box')}</mc:Fallback></mc:AlternateContent>`;
    assert.equal(await wordText(doc(body)), 'Tom & Ana\u2019s <flat>\none two\nthree\nbox');
    await assert.rejects(wordText(zip({ 'xl/workbook.xml': '<x/>' })), /isn\u2019t a kind of file that can be read here/);
  });

  it('are the chat, when it is what an iPhone makes of a WhatsApp chat', async () => {
    const chat = '\u200e[21/12/2026, 22:14:03] Zuzka: did you tell him\n[21/12/2026, 22:15:40] Tolu: not yet';
    assert.equal(await wordText(zip({ '_chat.txt': `${chat}\n` })), chat);
    assert.equal(await wordText(zip({ '00000012-PHOTO.jpg': 'x', 'WhatsApp Chat - Zuzka.txt': chat, '__MACOSX/._chat.txt': 'x' })), chat);
    await assert.rejects(wordText(zip({ 'a.txt': 'one', 'b.txt': 'two' })), /isn\u2019t a kind of file that can be read here/, 'which of the two was meant is not guessed');
  });
});

it('a PDF, a Word file and plain text are the same lease once they are beside a question', async () => {
  const text = async (name: string) => flat((await attach(name, file(name))).text).replaceAll(' ', '');
  assert.equal(await text('word.docx'), await text('lease.txt'));
  assert.equal(await text('macos.pdf'), await text('lease.txt'));
  await assert.rejects(attach('scan.pdf', page('/Im Do', [{ dict: '/Subtype /Image', data: 'x' }], '', '/Im 6 0 R')), /^Error: scan\.pdf is a scan, pictures of its pages with no text in them\. Paste the words you\u2019re asking about instead\.$/);
});

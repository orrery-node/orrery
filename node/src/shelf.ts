// `orrery mcp --files <folder>`: the files an agent may put in front of a model without reading them itself. The agent
// names a file, this computer reads it and puts it into the question, and the agent gets the answer. What it can see of
// the folder is names and sizes. Nothing outside the folder is read, and nothing whose name starts with a dot. With
// `--keep-names` the agent may also leave a new file there. One that is there already is never written over.
import { closeSync, fstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { LEFT_OUT, lengthOf } from './closest.ts';
import type { Doc } from './folder.ts';
import { chargesOn, labsOn, letterIn, looksLikeMail, near, statementOn, versionsIn } from './letter.ts';
import { textIn } from './plain.ts';
import { rowsIn, together } from './statement.ts';

/** The longest text and the longest PDF or Word file that is read, and the most files that go into one question. */
export const MOST_BYTES = 1024 * 1024, MOST_PAPER = 40 * MOST_BYTES, MOST_ASKED = 8;
const MOST_NAMED = 300, DEEPEST = 8;

/** A file that did not go into a question, in words for the agent. The question was not sent either. */
export class NotRead extends Error {}

export type Named = { name: string; bytes: number };
/** What a lab report is called beside a question. */
const LAB_NAME = 'Lab results', BILL_NAME = 'Medical bill';

export type Page = { name: string; text: string; /** It is a page of the web, and not a file. */ web?: true; /** The file it was held against, and what this computer found, for the agent. */ was?: string; found?: string };

const kept = (path: string) => path.split(/[\\/]/).some((part) => part.startsWith('.') && part !== '.');

/** Whether a path from the folder leads out of it. */
const out = (path: string) => isAbsolute(path) || path.split(sep)[0] === '..';

export class Shelf {
  private readonly root: string;
  /** The folder as it was typed, for a file named by its whole path. */
  private readonly typed: string;
  /** What the papers say that were read for a question about all of them. In this program's memory only. */
  private readonly known: Known = new Map();

  constructor(folder: string) {
    this.typed = resolve(folder);
    try {
      this.root = realpathSync(folder);
    } catch {
      throw new Error(`--files takes a folder, and there is none at ${folder}`);
    }
    if (!statSync(this.root).isDirectory()) throw new Error(`--files takes a folder, and ${folder} is a file. Name the folder it is in`);
  }

  /** The names and sizes, in order, and how many more there are. */
  list(): { files: Named[]; more: number } {
    const files: Named[] = [];
    const look = (dir: string, deep: number) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.name.startsWith('.') || e.name === 'node_modules') continue;
        const at = join(dir, e.name);
        try {
          if (e.isDirectory() && deep < DEEPEST) look(at, deep + 1);
          else if (e.isFile()) files.push({ name: this.nameOf(at), bytes: statSync(at).size });
        } catch { /* it went, or it is not ours to read */ }
      }
    };
    look(this.root, 1);
    files.sort((a, b) => (a.name < b.name ? -1 : 1));
    return { files: files.slice(0, MOST_NAMED), more: Math.max(0, files.length - MOST_NAMED) };
  }

  /** What the files say. `lines` takes a part of one file, as "1-80". A file that is not there and one that may not be
   * read are answered alike, so an agent learns nothing about the rest of this computer by asking. `was` names the version
   * of a contract that came before the file: what was changed since then is found here and stands on top of it. */
  async read(names: unknown, lines?: unknown, was?: unknown): Promise<Page[]> {
    const asked = (Array.isArray(names) ? names : [names]).map((n) => (typeof n === 'string' ? n.trim() : ''));
    if (!asked.length || asked.some((n) => !n)) throw new NotRead('files takes the names of files, as the files tool lists them');
    if (asked.length > MOST_ASKED) throw new NotRead(`one question takes ${MOST_ASKED} files at the most`);
    const part = lines === undefined ? null : /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(String(lines));
    if (lines !== undefined && (!part || Number(part[1]) < 1 || Number(part[2]) < Number(part[1]))) throw new NotRead('lines takes a first and a last line, e.g. 1-80');
    if (part && asked.length > 1) throw new NotRead('lines goes with one file');
    if (was !== undefined) {
      if (typeof was !== 'string' || !was.trim() || asked.length > 1 || part) throw new NotRead('was takes the name of one file, the version before the one file in files, and no lines');
      const [now, old] = await Promise.all([this.page(asked[0]), this.page(was.trim())]), both = versionsIn(old.text, now.text), n = both?.found.changes.length ?? 0;
      if (!both) throw new NotRead(`${old.name} and ${now.name} do not look like two versions of one contract. Name both in files to ask about them side by side`);
      return [{ name: now.name, text: both.text, was: old.name, found: `${n ? `${n === 1 ? 'one clause' : `${n} clauses`} of ${now.name} ${n === 1 ? 'is' : 'are'}` : `nothing in ${now.name} is`} different from ${old.name}. This computer compared them word by word and put ${n ? 'what was changed' : 'that'} on top of the file` }];
    }
    const pages = await Promise.all(asked.map((name) => this.page(name)));
    if (pages.length > 1 && pages.every((p) => rowsIn(p.text).length)) {
      // The months of one statement are one thing to ask about: what comes back every month is in no file alone.
      const all = together(pages.map((p) => p.text)), s = 'text' in all ? statementOn(all.text) : null;
      if (s) return [{ name: pages.map((p) => p.name).join(', '), text: s.text, found: `this computer put the ${s.found.rows} lines of ${pages.length} statements together by dates and amounts, and put the charges that come back on top of them` }];
    }
    const labs = pages.map((p) => labsOn(p.text)), reports = labs.filter(Boolean).length;
    const bills = pages.map((p, i) => (labs[i] ? null : chargesOn(p.text))), many = bills.filter(Boolean).length;
    return pages.map((page, i) => {
      const l = labs[i], b = bills[i];
      if (l) {
        // Who a lab report is about is no part of what an agent asks, and nothing that says so leaves this computer: no
        // line of it, and not the name of the file, which is often somebody's name and a day.
        if (part) throw new NotRead(`${page.name} is a lab report, and only its results are ever sent. Ask about it without lines`);
        const as = reports > 1 ? `${LAB_NAME} ${labs.slice(0, i + 1).filter(Boolean).length}` : LAB_NAME;
        return { name: as, text: l.text, found: `this computer read ${l.found.tests.length} results in ${page.name}, and only they went${reports > 1 ? `, as "${as}"` : ''}: the tests, their numbers and ranges, with the ones outside their range on top. Neither another line of the file nor its name did` };
      }
      if (b) {
        // The same for a medical bill: its charges, and neither whose they are nor what the file is called.
        if (part) throw new NotRead(`${page.name} is a medical bill, and only its charges are ever sent. Ask about it without lines`);
        const as = many > 1 ? `${BILL_NAME} ${bills.slice(0, i + 1).filter(Boolean).length}` : BILL_NAME;
        return { name: as, text: b.text, found: `this computer read ${b.found.items.length} charges in ${page.name}, and only they went${many > 1 ? `, as "${as}"` : ''}, with what is worth asking the billing office about on top. Neither another line of the file nor its name did` };
      }
      if (!part) {
        const s = statementOn(page.text);
        return s ? { ...page, text: s.text, found: `this computer went through the ${s.found.rows} lines of ${page.name} by dates and amounts and put the charges that come back on top of the file` } : page;
      }
      const all = page.text.split('\n'), some = all.slice(Number(part[1]) - 1, Number(part[2]));
      if (!some.length) throw new NotRead(`${page.name} has ${all.length} lines`);
      return { name: `${page.name}, lines ${Number(part[1])} to ${Math.min(all.length, Number(part[2]))} of ${all.length}`, text: some.join('\n') };
    });
  }

  /** The words of every paper in this folder, or in one inside it, for a question about all of them. A file that was read
   * once is not read again while it stays as it is, so the next question waits for nothing. An agent's tools may only take
   * so long: when there is more to read than that, it is told how far this got, and the next call goes on from there. */
  async papers(name: unknown, most = READING_MS): Promise<Papers> {
    const typed = name === true ? '.' : typeof name === 'string' ? name.trim() : '', at = typed ? this.at(typed) : null;
    if (!at || !statSync(at.real).isDirectory()) throw new NotRead(typed ? `there is no folder ${typed} in the folder this server was given. "." is all of it` : 'folder takes the name of a folder in the one this server was given, or "." for all of it');
    const until = Date.now() + most;
    try {
      return await papersIn(at.real, (read, of, fresh) => {
        if (read < of && fresh && Date.now() > until) throw new NotRead(`${read.toLocaleString('en-US')} of the ${of.toLocaleString('en-US')} files are read so far. Ask the same again and this computer goes on from there, or name a folder inside it`);
      }, { as: at.real === this.root ? 'this folder' : typed, top: this.root, known: this.known });
    } catch (e) {
      throw e instanceof NotRead ? e : new NotRead((e as NodeJS.ErrnoException).code ? 'the folder could not be read' : (e as Error).message);
    }
  }

  /** A new file beside the others, for the person at this computer. */
  save(name: unknown, text: string): string {
    const as = typeof name === 'string' ? name.trim() : '';
    if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._-]{0,79}\.(?:md|txt|csv)$/u.test(as)) throw new NotRead('save takes a plain name that ends in .md, .txt or .csv, e.g. reply.md');
    if (!text.trim() || Buffer.byteLength(text) > MOST_BYTES) throw new NotRead(`save takes a text of up to ${MOST_BYTES.toLocaleString('en-US')} bytes`);
    try {
      writeFileSync(join(this.root, as), text, { flag: 'wx', mode: 0o600 });
    } catch (e) {
      throw new NotRead((e as NodeJS.ErrnoException).code === 'EEXIST' ? `there is a ${as} in the folder already, and save never writes over a file. Pick another name` : `${as} could not be written in the folder this server was given`);
    }
    return as;
  }

  /** The same for a picture somebody had drawn. */
  keep(name: unknown, bytes: Uint8Array, ext: 'jpg' | 'png' | 'webp'): string {
    const typed = typeof name === 'string' ? name.trim().replace(/\.(?:jpe?g|png|webp)$/i, '') : '', as = `${typed}.${ext}`;
    if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._-]{0,79}$/u.test(typed)) throw new NotRead('save_as takes a plain name, e.g. hero.jpg');
    try {
      writeFileSync(join(this.root, as), bytes, { flag: 'wx' });
    } catch (e) {
      throw new NotRead((e as NodeJS.ErrnoException).code === 'EEXIST' ? `there is a ${as} in the folder already, and nothing is written over. Pick another name` : `${as} could not be written in the folder this server was given`);
    }
    return as;
  }

  private nameOf(at: string): string {
    return relative(this.root, at).split(sep).join('/');
  }

  /** Where something in this folder is on the disk. Null for what is not there and for what may not be read. */
  private at(name: string): { typed: string; real: string } | null {
    const under = isAbsolute(name) && !out(relative(this.typed, name)) ? relative(this.typed, name) : name, typed = resolve(this.root, under);
    try {
      const real = realpathSync(typed);
      return [relative(this.root, typed), relative(this.root, real)].some((r) => out(r) || kept(r)) ? null : { typed, real };
    } catch {
      return null;
    }
  }

  private async page(name: string): Promise<Page> {
    const at = this.at(name);
    if (!at || !statSync(at.real).isFile()) throw new NotRead(`there is no file ${name} in the folder this server was given. The files tool lists them`);
    const fd = openSync(at.real, 'r');
    try {
      const { size } = fstatSync(fd), head = Buffer.alloc(1024), most = kindOf(head.subarray(0, readSync(fd, head, 0, head.length, 0))) ? MOST_PAPER : MOST_BYTES;
      if (size > most) throw new NotRead(`${name} is ${size.toLocaleString('en-US')} bytes, and a file up to ${most.toLocaleString('en-US')} is read. Ask about a part of it saved on its own`);
      const text = await wordsIn(readFileSync(fd)).catch((e: Error) => { throw new NotRead(`${name} ${e.message}. Save its words as text first`); });
      if (!text.trim()) throw new NotRead(`${name} is empty`);
      return { name: this.nameOf(at.typed), text };
    } finally {
      closeSync(fd);
    }
  }
}

/** What a file is by the way it begins: a PDF, a Word file, an email, or none of them. */
export const kindOf = (bytes: Uint8Array): 'pdf' | 'word' | 'mail' | null => {
  const head = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(1024, bytes.byteLength)).toString('latin1');
  return head.includes('%PDF-') ? 'pdf' : head.startsWith('PK\x03\x04') ? 'word' : looksLikeMail(head) ? 'mail' : null;
};

/** The words in a file. Throws the end of a sentence that starts with its name when there are none to read. */
export async function wordsIn(bytes: Uint8Array): Promise<string> {
  const kind = kindOf(bytes);
  if (kind === 'mail') {
    const text = letterIn(bytes);
    if (text) return text;
    if (bytes.length > MOST_BYTES) throw new Error('is too long to be read as text');
  } else if (kind) { const { pdfText, wordText } = await import('./papers.ts'); return kind === 'pdf' ? pdfText(bytes) : wordText(bytes); }
  const text = textIn(bytes);
  if (text === null) throw new Error('is not a text file');
  return text.replace(/\r\n/g, '\n');
}

/** The files banks give, and as many as three years of them. */
const STATEMENTS = /\.(?:csv|tsv|txt|pdf)$/i, MOST_MONTHS = 36;
/** The statements in a folder as one, or a single one: what is no statement is left out, and named. */
export async function statementsIn(at: string): Promise<{ text: string; files: number; without: string[]; between: number }> {
  let names: string[];
  try {
    names = statSync(at).isDirectory() ? readdirSync(at).filter((n) => STATEMENTS.test(n) && !n.startsWith('.')).sort().map((n) => join(at, n)) : [at];
  } catch {
    throw new Error(`--statements takes a folder with the files your bank gave you, and there is none at ${at}`);
  }
  if (!names.length) throw new Error(`there is no CSV file and no PDF in ${at}`);
  if (names.length > MOST_MONTHS) throw new Error(`${at} has ${names.length} files in it, and up to ${MOST_MONTHS} are read together. Put the ones you mean in a folder of their own`);
  const words = await Promise.all(names.map((n) => wordsIn(readFileSync(n)).catch(() => ''))), without: string[] = [];
  let texts = words.map((text, i) => ({ text, name: basename(names[i]!) }));
  for (;;) {
    if (!texts.length) throw new Error(`no file in ${at} has a line of a statement in it`);
    const all = together(texts.map((t) => t.text));
    if ('money' in all) throw new Error(`the statements in ${at} are in ${all.money.map((m) => m.trim()).join(' and ')}. Put the ones in one currency in a folder of their own`);
    if ('text' in all) return { text: all.text, files: texts.length, without, between: all.between };
    without.push(texts[all.none]!.name);
    texts = texts.filter((_, i) => i !== all.none);
  }
}

/** What people write and are sent. A settings file, a key and a program are none of these, and are not opened. */
const PAPERS = /\.(?:pdf|docx|eml|txt|text|md|markdown|csv|tsv)$/i;
/** The most papers one question goes through, and the most entries that are looked at to find them. */
export const MOST_PAPERS = 2_000, MOST_ENTRIES = 100_000;
/** What a file said the last time it was read, for as long as it is the same file: its words, or why there are none. */
export type Known = Map<string, { stamp: string; text: string } | { stamp: string; why: string }>;
/** How long an agent waits for one reading, and how much of what was read is kept between its questions. */
const READING_MS = 20_000, MOST_KEPT = 100_000_000;
export type Papers = { docs: Doc[]; /** Files with no words to read, and why. */ without: string[]; /** Files that say word for word what another one says. */ same: number; /** Files of other kinds, which were not opened. */ other: number };
/** The words of every paper in a folder and in the folders inside it, for a question about all of them (folder.ts). Of a lab
 * report and a medical bill only what may ever leave is kept, so no question can take another line of them along. `as`: what
 * the folder is called when something is said about it, `top`: where the names begin, `known`: what was read before. */
export async function papersIn(at: string, on: (read: number, of: number, /** Read just now, and not before. */ fresh: number) => void = () => {}, { as = at, top, known = new Map() }: { as?: string; top?: string; known?: Known } = {}): Promise<Papers> {
  let root: string;
  try { root = realpathSync(at); } catch { throw new Error(`--folder takes a folder, and there is none at ${at}`); }
  if (!statSync(root).isDirectory()) throw new Error(`--folder takes a folder, and ${at} is a file. For one file: ask "\u2026" < ${basename(at)}`);
  if (root === resolve('/') || root === realpathSync(homedir())) throw new Error(`${as} is everything you have. Name the folder the papers are in`);
  const found: string[] = [];
  let other = 0, entries = 0;
  const look = (dir: string, deep: number) => {
    let inside: ReturnType<typeof list>;
    try { inside = list(dir); } catch { return; }
    for (const e of inside) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      if (++entries > MOST_ENTRIES) throw new Error(`there are more than ${MOST_ENTRIES.toLocaleString('en-US')} files in ${as}. Name a folder inside it`);
      if (e.isDirectory()) { if (deep < DEEPEST) look(join(dir, e.name), deep + 1); } else if (e.isFile()) { if (PAPERS.test(e.name)) found.push(join(dir, e.name)); else other++; }
    }
  };
  look(root, 1);
  if (!found.length) throw new Error(`there is nothing to read in ${as}. PDF, Word, email, text and CSV files are read${other ? `, and the ${other === 1 ? 'file' : `${other.toLocaleString('en-US')} files`} there ${other === 1 ? 'is' : 'are'} of another kind` : ''}`);
  if (found.length > MOST_PAPERS) throw new Error(`${as} has ${found.length.toLocaleString('en-US')} papers in it, and one question goes through up to ${MOST_PAPERS.toLocaleString('en-US')}. Name a folder inside it`);
  const nameOf = (f: string) => relative(top ?? root, f).split(sep).join('/');
  const { compare } = new Intl.Collator('en', { numeric: true });
  found.sort((a, b) => compare(nameOf(a), nameOf(b)));
  const docs: Doc[] = [], without: string[] = [], seen = new Set<string>();
  let same = 0, fresh = 0, held = [...known.values()].reduce((n, k) => n + ('text' in k ? k.text.length : 0), 0);
  for (const [i, f] of found.entries()) {
    on(i, found.length, fresh);
    try {
      const { size, mtimeMs } = statSync(f), stamp = `${size} ${mtimeMs}`, before = known.get(f);
      let read = before?.stamp === stamp ? before : null;
      if (!read) {
        read = await sayOf(f, size).then((text) => ({ stamp, text }), (e: NodeJS.ErrnoException) => { if (e.code) throw e; return { stamp, why: e.message }; });
        fresh++;
        const more = 'text' in read ? read.text.length : 0;
        if (before) { known.delete(f); held -= 'text' in before ? before.text.length : 0; }
        if (held + more <= MOST_KEPT) { known.set(f, read); held += more; }
      }
      if ('why' in read) throw new Error(read.why);
      const print = createHash('sha256').update(read.text).digest('hex');
      if (seen.has(print)) { same++; continue; }
      seen.add(print);
      docs.push({ name: nameOf(f), text: read.text });
    } catch (e) { without.push(`${nameOf(f)} ${(e as NodeJS.ErrnoException).code ? 'could not be opened' : (e as Error).message}`); }
  }
  on(found.length, found.length, fresh);
  const there = new Set(found);
  for (const f of known.keys()) if (f.startsWith(root + sep) && !there.has(f)) known.delete(f);
  if (!docs.length) throw new Error(`no file in ${as} has words to read: ${without.slice(0, 3).join(', ')}`);
  return { docs, without, same, other };
}
/** What one paper says, or an error with the end of a sentence that starts with its name. */
async function sayOf(f: string, size: number): Promise<string> {
  const most = /\.(?:pdf|docx)$/i.test(f) ? MOST_PAPER : MOST_BYTES * 4;
  if (size > most) throw new Error(`is longer than ${most / MOST_BYTES} MB`);
  const words = (await wordsIn(readFileSync(f))).trim();
  if (!words) throw new Error('has no words in it');
  return labsOn(words)?.text ?? chargesOn(words)?.text ?? statementOn(words)?.text ?? words;
}
const list = (dir: string) => readdirSync(dir, { withFileTypes: true });

const sizeOf = (text: string) => Buffer.byteLength(JSON.stringify(text)) - 2;
/** The bytes the files take in a question. */
export const pagesSize = (pages: Page[]): number => pages.reduce((n, p) => n + sizeOf(p.text), 0);

/** The same files in so many bytes: of each one that is too long, the parts closest to the question. A short file stays
 * whole and leaves its room to the others. `said` is what went along of the ones that did not. */
export function pagesWithin(question: string, pages: Page[], bytes: number): { pages: Page[]; said: string[] } {
  const out = [...pages], said: string[] = [];
  let left = bytes;
  [...pages.entries()].sort(([, a], [, b]) => a.text.length - b.text.length).forEach(([i, p], k) => {
    const share = Math.floor(left / (pages.length - k)), size = sizeOf(p.text);
    if (size <= share) { left -= size; return; }
    const text = near(p.text, question, share);
    left -= sizeOf(text);
    out[i] = { name: `${p.name}, the parts of it closest to the question. ${LEFT_OUT} stands where something was left out`, text };
    said.push(`${p.name}: ${lengthOf(p.text, text)} went along, the parts closest to the question`);
  });
  return { pages: out, said };
}

/** The question with the files under it, each with its name over it. A lab report goes by another name than its own. */
export function withPages(question: string, pages: Page[]): string {
  return [question, ...pages.map((p) => `--- ${p.name} ---\n${p.text.trimEnd()}`)].join('\n\n');
}

/** What the files tool answers. */
export function shelfText({ files, more }: { files: Named[]; more: number }): string {
  if (!files.length) return 'the folder this server was given has no files yet';
  const size = (n: number) => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
  return `${files.map((f) => `${f.name}  ·  ${size(f.bytes)}`).join('\n')}${more ? `\n(and ${more} more)` : ''}`;
}

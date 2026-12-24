// `orrery mcp --files <folder>`: the files an agent may put in front of a model without reading them itself. The agent
// names a file, this computer reads it and puts it into the question, and the agent gets the answer. What it can see of
// the folder is names and sizes. Nothing outside the folder is read, and nothing whose name starts with a dot.
import { closeSync, fstatSync, openSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

/** The longest file that is read, and the most files that go into one question or are named in one list. */
export const MOST_BYTES = 1024 * 1024, MOST_ASKED = 8;
const MOST_NAMED = 300, DEEPEST = 8;

/** A file that did not go into a question, in words for the agent. The question was not sent either. */
export class NotRead extends Error {}

export type Named = { name: string; bytes: number };
export type Page = { name: string; text: string };

const kept = (path: string) => path.split(/[\\/]/).some((part) => part.startsWith('.') && part !== '.');

/** Whether a path from the folder leads out of it. */
const out = (path: string) => isAbsolute(path) || path.split(sep)[0] === '..';

export class Shelf {
  private readonly root: string;
  /** The folder as it was typed, for a file named by its whole path. */
  private readonly typed: string;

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
   * read are answered alike, so an agent learns nothing about the rest of this computer by asking. */
  read(names: unknown, lines?: unknown): Page[] {
    const asked = (Array.isArray(names) ? names : [names]).map((n) => (typeof n === 'string' ? n.trim() : ''));
    if (!asked.length || asked.some((n) => !n)) throw new NotRead('files takes the names of files, as the files tool lists them');
    if (asked.length > MOST_ASKED) throw new NotRead(`one question takes ${MOST_ASKED} files at the most`);
    const part = lines === undefined ? null : /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(String(lines));
    if (lines !== undefined && (!part || Number(part[1]) < 1 || Number(part[2]) < Number(part[1]))) throw new NotRead('lines takes a first and a last line, e.g. 1-80');
    if (part && asked.length > 1) throw new NotRead('lines goes with one file');
    return asked.map((name) => {
      const page = this.page(name);
      if (!part) return page;
      const all = page.text.split('\n'), some = all.slice(Number(part[1]) - 1, Number(part[2]));
      if (!some.length) throw new NotRead(`${page.name} has ${all.length} lines`);
      return { name: `${page.name}, lines ${Number(part[1])} to ${Math.min(all.length, Number(part[2]))} of ${all.length}`, text: some.join('\n') };
    });
  }

  private nameOf(at: string): string {
    return relative(this.root, at).split(sep).join('/');
  }

  private page(name: string): Page {
    const none = new NotRead(`there is no file ${name} in the folder this server was given. The files tool lists them`);
    const under = isAbsolute(name) && !out(relative(this.typed, name)) ? relative(this.typed, name) : name, typed = resolve(this.root, under);
    let at: string;
    try {
      at = realpathSync(typed);
    } catch {
      throw none;
    }
    const inside = [relative(this.root, typed), relative(this.root, at)];
    if (inside.some((r) => !r || out(r) || kept(r)) || !statSync(at).isFile()) throw none;
    const fd = openSync(at, 'r');
    try {
      const { size } = fstatSync(fd);
      if (size > MOST_BYTES) throw new NotRead(`${name} is ${size.toLocaleString('en-US')} bytes, and a file up to ${MOST_BYTES.toLocaleString('en-US')} is read. Ask about a part of it saved on its own`);
      const text = wordsIn(readFileSync(fd));
      if (text === null) throw new NotRead(`${name} is not a text file. Save its words as text first`);
      if (!text.trim()) throw new NotRead(`${name} is empty`);
      return { name: this.nameOf(typed), text };
    } finally {
      closeSync(fd);
    }
  }
}

/** The words in a file; null when it is not text. */
function wordsIn(bytes: Buffer): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n/g, '\n');
  } catch {
    return null;
  }
}

/** The question with the files under it, each with its name over it. */
export function withPages(question: string, pages: Page[]): string {
  return [question, ...pages.map((p) => `--- ${p.name} ---\n${p.text.trimEnd()}`)].join('\n\n');
}

/** What the files tool answers. */
export function shelfText({ files, more }: { files: Named[]; more: number }): string {
  if (!files.length) return 'the folder this server was given has no files yet';
  const size = (n: number) => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
  return `${files.map((f) => `${f.name}  ·  ${size(f.bytes)}`).join('\n')}${more ? `\n(and ${more} more)` : ''}`;
}

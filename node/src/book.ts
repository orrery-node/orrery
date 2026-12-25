// The files a program writes down money in: what came in, and what it sent. Each is written whole. Two copies of a program
// may be started with the same folder, and each would send what the file says is still to be sent. So a copy writes only
// what nobody else wrote since it read it, and it always writes before it sends.
import { existsSync, readFileSync } from 'node:fs';
import { writePrivate } from './keys.ts';

const textOf = (path: string): string | null => (existsSync(path) ? readFileSync(path, 'utf8') : null);

export class Sheet {
  private seen: string | null = null;
  constructor(readonly path: string) {}

  /** What it says now, or null while there is none. */
  read(): string | null {
    return (this.seen = textOf(this.path));
  }

  /** Writes it, unless somebody else did since it was read. */
  write(body: string): void {
    if (textOf(this.path) !== this.seen) throw new Error(`another copy of this program wrote in ${this.path}, so this one sends nothing for now`);
    writePrivate(this.path, body);
    this.seen = body;
  }
}

/** A sum that only grows, with the moment it began. What cannot be written down is added with the next amount. */
export class Tally {
  private written = 0n;
  private unwritten = 0n;
  since: number;

  constructor(private readonly path: string, private readonly name: string, now: number) {
    this.since = now;
    this.read();
  }

  get sum(): bigint {
    return this.written + this.unwritten;
  }

  /** Another copy may have added to it meanwhile. */
  read(): void {
    const text = textOf(this.path);
    if (text === null) return;
    const kept = JSON.parse(text) as Record<string, string> & { since: number };
    this.written = BigInt(kept[this.name]);
    this.since = kept.since;
  }

  add(units: bigint): void {
    this.unwritten += units;
    this.read();
    writePrivate(this.path, JSON.stringify({ [this.name]: this.sum.toString(), since: this.since }));
    this.written = this.sum;
    this.unwritten = 0n;
  }
}

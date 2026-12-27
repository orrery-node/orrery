import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { keeper } from '../src/kept.ts';

// `orrery ask --keep-names`: what leads to somebody stays on this computer, and the node reads stand-ins.
const NODE = fileURLToPath(new URL('..', import.meta.url));
const OFFER = 'Between Kestrel Labs Inc. and PRIYA RAMAN. A bonus of $8,000 is repaid if Raman leaves. Notice goes to Grace Holloway, grace@kestrel.example.';
/** `orrery ask … < file`: the file itself is the program's standard input. */
function run(args: string[], input: string) {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-keep-')), at = join(dir, 'in.txt');
  writeFileSync(at, input);
  const fd = openSync(at, 'r');
  try {
    return spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'ask', ...args], { cwd: NODE, stdio: [fd, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60_000, env: { ...process.env, ORRERY_HOME: '/nonexistent', SOLANA_RPC_URL: 'http://127.0.0.1:9' } });
  } finally {
    closeSync(fd);
    rmSync(dir, { recursive: true });
  }
}

describe('orrery ask --keep-names', () => {
  it('stands the same thing for the same person through a whole conversation', () => {
    const k = keeper();
    assert.equal(k.note(), undefined);
    assert.equal(k.out(OFFER), 'Between Company A and Person A. A bonus of $8,000 is repaid if Person A leaves. Notice goes to Person B, [email 1].');
    assert.equal(k.out('Does Kestrel owe Priya, or Tomasz Nowak?'), 'Does Company A owe Person A, or Person C?');
    assert.equal(k.again('Priya Raman owes Kestrel Labs Inc. $8,000.'), 'Person A owes Company A $8,000.');
    assert.equal(k.whole('Person C signs for Company A.'), 'Tomasz Nowak signs for Kestrel Labs Inc.');
    assert.match(k.note()!, /^\(Names and numbers were taken out of this before it reached you, and stand-ins such as Person A put in their place\./);
    assert.equal(k.said(), '3 names, a company and an email address');
    const b = k.back();
    assert.equal(['Per', 'son A and [em', 'ail 1', ']'].map((d) => b.more(d)).join('') + b.end(), 'Priya Raman and grace@kestrel.example');
  });

  it('prints with --look what would go, says who stands for whom beside it, and sends nothing', () => {
    const r = run(['--keep-names', '--look', '--paid-by', 'site.example', 'What does Priya owe?'], OFFER);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'What does Person A owe?\n\nBetween Company A and Person A. A bonus of $8,000 is repaid if Person A leaves. Notice goes to Person B, [email 1].\n');
    assert.match(r.stderr, /Company A {2}Kestrel Labs Inc\.\nPerson A {2}Priya Raman\nPerson B {2}Grace Holloway\n\[email 1\] {2}grace@kestrel\.example\n\nNothing was sent\. It can miss a name: look before you ask\./);
    const chat = run(['--keep-names', '--look', 'Who is right?'], '[21/12/2026, 22:14:03] Zuzka: did you tell him\n[21/12/2026, 22:15:40] Tolu: not yet, Zuzka');
    assert.equal(chat.stdout, 'Who is right?\n\n[21/12/2026, 22:14:03] Person A: did you tell him\n[21/12/2026, 22:15:40] Person B: not yet, Person A\n');
    const alone = run(['--look', 'What does Priya owe?'], '');
    assert.equal(alone.status, 1);
    assert.match(alone.stderr, /--look goes with --keep-names/);
  });

  it('finds what the page finds: the same files on both sides', () => {
    for (const f of ['veil.ts', 'names.ts', 'chat.ts', 'findprivate.ts', 'mail.ts']) assert.equal(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), readFileSync(new URL(`../../web/src/lib/${f}`, import.meta.url), 'utf8'), f);
  });
});

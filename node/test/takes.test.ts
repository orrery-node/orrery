// The recorded terminals on /try and /uses: small, whole, true to what the page says next to them, and with nothing on them that a
// page should not show.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { USES, USES_USD } from '../../web/src/lib/uses.ts';
import { clock, colourOf, screenAt, screens, TAKES, type Recorded, type Screen } from '../../web/src/lib/take.ts';

const WEB = fileURLToPath(new URL('../../web/', import.meta.url)), page = readFileSync(join(WEB, 'src/app/try/page.tsx'), 'utf8'), uses = readFileSync(join(WEB, 'src/app/uses/page.tsx'), 'utf8');
const read = (file: string) => JSON.parse(readFileSync(join(WEB, 'public/takes', `${file}.json`), 'utf8')) as Recorded;
const said = (s: Screen) => s.lines.map((l) => l.map(([t]) => t).join('')).join('\n');
/** Every letter that was ever on it, the lines that scrolled away too. */
const everything = (t: Recorded) => t.steps.flatMap(([, lines]) => lines.map(([, l]) => l.map(([s]) => s).join(''))).join('\n');

describe('the recorded terminals', () => {
  it('are whole, in order, and small enough to fetch without a thought', () => {
    for (const { file } of Object.values(TAKES)) {
      const t = read(file), at = t.steps.map(([ms]) => ms);
      assert.deepEqual([t.cols, t.rows], [80, 22], file);
      assert.ok(at[0] === 0 && at.every((ms, i) => !i || ms >= at[i - 1]) && at.at(-1)! <= t.ms, file);
      assert.ok(t.ms > 10_000 && t.ms < 60_000, `${file}: ${t.ms}`);
      assert.ok(readFileSync(join(WEB, 'public/takes', `${file}.json`)).length < 32_000, file);
      for (const s of screens(t)) {
        assert.equal(s.lines.length, 22);
        assert.ok(s.lines.every((l) => l.map(([x]) => x).join('').length <= 80), file);
      }
      const colours = new Set(t.steps.flatMap(([, lines]) => lines.flatMap(([, l]) => l.map(([, c]) => c).filter(Boolean))));
      for (const c of colours) assert.ok(colourOf(c) || c === 'white' || c === 'brightwhite', `${file}: ${c}`);
    }
  });

  it('show what the commands next to them do, with the answer on the last screen', () => {
    const [lease, python, javascript] = (['terminal', 'python', 'javascript'] as const).map((k) => read(TAKES[k].file));
    assert.match(everything(lease), /npx -y orrery-node ask --paid-by orrerynode\.com/);
    assert.match(said(screens(lease).at(-1)!), /Under Clause 32[\s\S]*32\. LEAVING EARLY\./);
    assert.match(everything(python), /curl -sO https:\/\/orrerynode\.com\/ask\.py[\s\S]*\+from ask import OpenAI/);
    assert.match(said(screens(javascript).at(-1)!), /sealedFetch\('orrerynode\.com', \{ model: 'auto' \}\)[\s\S]*\nNo\.\n/);
    for (const k of ['terminal', 'python', 'javascript']) assert.equal(page.split(`<Filmed of="${k}" />`).length, 2, k);
    const shown = new Set<string>(['terminal', 'python', 'javascript', ...USES.map((u) => u.take)]);
    assert.deepEqual(Object.keys(TAKES).filter((k) => !shown.has(k)), []);
  });

  it('are the five of /uses, each answering what is said beside it at the cost beside it', () => {
    assert.match(uses, /<Filmed of=\{u\.take\} \/>/);
    const all = Object.fromEntries(USES.map((u) => [u.id, everything(read(TAKES[u.take].file)).replace(/\s+/g, ' ')]));
    assert.deepEqual(Object.keys(all), ['lease', 'log', 'database', 'review', 'letter']);
    assert.match(all.lease, /1633 lease\.txt.*Under Clause 32.*two months' rent/);
    assert.match(all.log, /23:58:06 order 8816.*coupon XMAS26 expired.*line 9 /);
    assert.match(all.database, /pg_dump -s clinic \|.*\(11 rows\)/);
    assert.match(all.review, /Promise\.all.*If `charge` fails.*receipt/);
    for (const id of ['lease', 'log', 'database']) assert.ok(all[id].includes(`$${USES.find((u) => u.id === id)!.usd} by orrerynode.com`), id);
    assert.equal(USES_USD, '0.005111');
    assert.match(uses, /Half a cent for all of them\.<\/h1>/);
    for (const u of USES) assert.match(u.line, /npx -y orrery-node ask --paid-by orrerynode\.com "/, u.id);
  });

  it('come with who reads what is sent, and nothing about it that is not so', () => {
    const text = uses.replace(/\s+/g, ' ') + JSON.stringify(USES);
    assert.match(text, /That node opens it and reads all of it\. It gets no name, no account and no address of yours\./);
    assert.match(text, /the log went as it was, email addresses included/);
    assert.match(text, /The files are made up\. The runs are real/);
    assert.doesNotMatch(text, /\b(anonymous|untraceable|nobody can read|the only|guarantee)\b/i);
  });

  it('hold no wallet, no key and no address of a computer', () => {
    for (const { file } of Object.values(TAKES)) {
      const all = everything(read(file));
      assert.doesNotMatch(all, /[1-9A-HJ-NP-Za-km-z]{32,}|\b\d{1,3}(\.\d{1,3}){3}\b|BEGIN [A-Z ]*KEY|sk-[a-z0-9]/i, file);
    }
  });

  it('are played from what changed: an unchanged line is the same one, and a moment finds its screen', () => {
    const t: Recorded = { cols: 80, rows: 2, ms: 900, steps: [[0, [[0, [['$ ']]]], [2, 0]], [400, [[1, [['yes', 'green', 1]]]], 0], [700, [], [0, 1]]] };
    const s = screens(t);
    assert.deepEqual(s.map((x) => [x.ms, said(x), x.cursor]), [[0, '$ \n', [2, 0]], [400, '$ \nyes', 0], [700, '$ \nyes', [0, 1]]]);
    assert.ok(s[1].lines[0] === s[0].lines[0] && s[2].lines === s[1].lines);
    assert.deepEqual([-5, 0, 399, 400, 699, 700, 5_000].map((ms) => screenAt(s, ms)), [0, 0, 0, 1, 1, 2, 2]);
    assert.deepEqual([0, 9_999, 61_000].map(clock), ['0:00', '0:09', '1:01']);
  });

  it('are packed from the whole screens, starting a moment before the first key', () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-take-'));
    try {
      const pad = (s: string) => s.padEnd(80), none = { fg: null };
      const frame = (at: number, a: string, cur: [number, number, number]) => ({ at, rows: [[[pad(a), none.fg, 0, 0]], [['ok', 'green', 1, 0], ['   ', null, 0, 0]], [[' ', null, 0, 1]]], cur });
      writeFileSync(join(dir, 'in.json'), JSON.stringify({ cols: 80, rows: 3, marks: { key: 2, end: 4 }, frames: [frame(1, '$', [1, 0, 1]), frame(2.5, '$ ls', [4, 0, 1]), frame(3, '$ ls', [0, 1, 0])] }));
      execFileSync(process.execPath, [join(WEB, 'scripts/pack-take.mjs'), join(dir, 'in.json'), 'key', join(dir, 'out.json')]);
      assert.deepEqual(JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')), {
        cols: 80, rows: 3, ms: 2_300,
        steps: [[0, [[0, [['$']]], [1, [['ok', 'green', 1]]], [2, [[' ', null, 0, 1]]]], [1, 0]], [800, [[0, [['$ ls']]]], [4, 0]], [1_300, [], 0]],
      });
      assert.throws(() => execFileSync(process.execPath, [join(WEB, 'scripts/pack-take.mjs'), join(dir, 'in.json'), 'nokey', join(dir, 'out.json')], { stdio: 'pipe' }), /no mark nokey: key, end/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

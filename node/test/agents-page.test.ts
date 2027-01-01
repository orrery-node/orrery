import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOX_BYTES } from '../src/ask.ts';
import { MOST_ASKED, MOST_BYTES } from '../src/shelf.ts';
import { BOX, CLAUSE, EYES, FILE, FOR_CLAUDE, FOR_CODEX, FOR_JSON, RUN, SEES } from '../../web/src/lib/agents.ts';
import { eyesAt, lay } from '../../web/src/lib/eyes.ts';
import { ADDS, IN_CURSOR, IN_VSCODE } from '../../web/src/lib/install.ts';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const page = read('web/src/app/agents/page.tsx').replace(/\s+/g, ' ');

describe('/agents shows one file as each party sees it', () => {
  it('draws one dot a byte of the file, inside the page, on a wide screen and on a phone', () => {
    assert.equal(Buffer.byteLength(FILE), FILE.length);
    for (const cols of [74, 46]) {
      const at = lay(cols);
      assert.equal(at.dots.length, FILE.length, `${cols} columns`);
      assert.ok(at.rows.every((r) => r.text.trimEnd().length <= cols), `no row is longer than ${cols}`);
      assert.equal(at.rows.map((r) => r.text).join('').replace(/\s+/g, ''), FILE.replace(/\s+/g, ''));
      assert.equal(new Set(at.dots.map((d) => `${d.row}:${d.col}`)).size, FILE.length, 'no two bytes share a place');
      assert.ok(at.rows.some((r) => r.key && r.text.startsWith(CLAUSE)));
    }
  });

  it('can be read by you and by the node, and is a shut box only at the site that pays', () => {
    const at = EYES.map((_, i) => eyesAt(i));
    assert.deepEqual(EYES.map((e) => e.key), ['you', 'agent', 'site', 'node', 'back']);
    assert.deepEqual(at.map((a) => [a.you, a.node]), [[1, 0], [0, 0], [0, 0], [0, 1], [0, 0]]);
    for (const late of [0, 0.5, 0.999]) assert.deepEqual(at.map((a) => a.shut(late)), [0, 0, 1, 0, 0], `a dot that is ${late} late`);
    for (let p = 0; p <= 4; p += 0.01) {
      const { you, node, shut } = eyesAt(p);
      if (Math.max(you, node) > 0.02) assert.ok([0, 0.5, 0.999].every((l) => shut(l) < 0.05), `words and the box together at ${p.toFixed(2)}`);
    }
  });

  it('says the sizes the code keeps to', () => {
    assert.equal(BOX, BOX_BYTES);
    assert.ok(FILE.length + RUN.ask.length < BOX, 'the file and its question fit in the box they are shown in');
    assert.equal(MOST_BYTES, 1024 ** 2);
    assert.equal(MOST_ASKED, 8);
    assert.match(page, /Text files, up to 1 MB each and eight to a question/);
  });

  it('gives commands this version runs, the same ones the docs give', () => {
    const help = read('node/src/cli.ts'), args = JSON.parse(FOR_JSON).mcpServers.orrery;
    assert.deepEqual([args.command, ...args.args.slice(0, -1)].join(' '), FOR_CLAUDE.split(' -- ')[1].split(' ').slice(0, -1).join(' '));
    assert.equal(FOR_CODEX.split(' -- ')[1], FOR_CLAUDE.split(' -- ')[1]);
    for (const flag of FOR_CLAUDE.match(/ --[a-z-]+/g)!) assert.ok(help.includes(flag.trim()), `${flag.trim()} is an option of orrery`);
    const docs = read('web/src/app/docs/page.tsx');
    assert.match(docs, /import \{ FOR_CLAUDE, FOR_JSON \} from '@\/lib\/agents'/);
  });

  it('adds the same command in one click, in the form each editor reads', () => {
    const cursor = new URL(IN_CURSOR), inside = cursor.searchParams.get('config')!;
    assert.deepEqual([cursor.protocol, cursor.host, cursor.pathname, cursor.searchParams.get('name')], ['cursor:', 'anysphere.cursor-deeplink', '/mcp/install', 'orrery']);
    // Nothing in it needs escaping, so a link that is escaped once more on its way still says the same.
    assert.match(inside, /^[A-Za-z0-9]+$/);
    assert.ok(IN_CURSOR.endsWith(inside));
    const given = JSON.parse(Buffer.from(inside, 'base64').toString('utf8')), code = JSON.parse(decodeURIComponent(IN_VSCODE.slice('vscode:mcp/install?'.length)));
    assert.deepEqual(code, { name: 'orrery', ...given });
    assert.equal([given.command, ...given.args].join(' '), ADDS);
    const args = JSON.parse(FOR_JSON).mcpServers.orrery;
    assert.deepEqual([given.command, ...given.args], [args.command, ...args.args.slice(0, args.args.indexOf('--files'))]);
    for (const at of ['IN_CURSOR', 'IN_VSCODE']) for (const p of ['agents', 'docs']) assert.ok(read(`web/src/app/${p}/page.tsx`).includes(`href={${at}}`), `${at} on /${p}`);
  });

  it('never says the file stays unread: the node that answers reads it', () => {
    const node = SEES.find((r) => r.who.startsWith('The node'))!;
    assert.match(node.file, /^Yes/);
    assert.doesNotMatch(page + JSON.stringify(SEES), /nobody (can )?(read|see)s?|no one (can )?(read|see)s?|zero bytes|0 bytes/i);
    assert.match(page, /An answer can quote the file, and your agent reads the answer/);
  });
});

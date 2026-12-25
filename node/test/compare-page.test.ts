import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ASK_FROM, ASK_LINE } from '../../web/src/lib/askline.ts';
import { OTHERS, READ, ROWS } from '../../web/src/lib/compare.ts';
import { RELEASES } from '../../web/src/data/changelog.ts';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const page = read('web/src/app/compare/page.tsx').replace(/\s+/g, ' '), says = JSON.stringify(ROWS);

describe('/compare puts five projects side by side', () => {
  it('every cell about another project links to a page of that project, and the page says when it was read', () => {
    assert.equal(ROWS.length, 6);
    for (const r of ROWS) {
      assert.ok(r.asks && r.ours);
      assert.equal(r.theirs.length, OTHERS.length, r.asks);
      r.theirs.forEach((t, i) => {
        const at = new URL(t.from);
        assert.equal(at.protocol, 'https:');
        assert.ok(at.hostname === OTHERS[i].site || at.hostname.endsWith(`.${OTHERS[i].site}`), `${OTHERS[i].name}, ${r.asks}: ${t.from}`);
        assert.ok(t.says.length > 3 && t.says.length < 48, t.says);
      });
    }
    assert.match(READ, /^\d{1,2} [A-Z][a-z]+ 20\d\d$/);
    assert.match(page, /Read in each project’s own documentation on \{READ\}/);
    assert.match(page, /<a href=\{t\.from\}/);
  });

  it('the program has no fee field, as our first cell says', () => {
    const program = read('program/programs/orrery/src/lib.rs');
    const fields = [...program.matchAll(/pub struct \w+[^{]*\{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/pub (\w+):/g)].map((f) => f[1]));
    assert.ok(fields.includes('usage_hash') && fields.length > 30, `${fields.length} fields read`);
    assert.deepEqual(fields.filter((f) => /fee|bps|cut|treasury|commission/i.test(f)), []);
    assert.match(ROWS[0].ours, /^No fee field in the program/);
  });

  it('the line it gives runs in a version that is out', () => {
    assert.ok(RELEASES.some((r) => r.version === ASK_FROM), `${ASK_FROM} is released`);
    assert.match(ASK_LINE, /^npx -y orrery-node ask --paid-by orrerynode\.com "/);
    assert.match(page, /<pre className="num">\{ASK_LINE\}<\/pre>/);
  });

  it('says where others are ahead, and claims no place in a ranking', () => {
    assert.equal(ROWS.at(-1)!.asks, 'Hardware enclaves');
    assert.match(page, /Here others are ahead: Venice and Chutes answer from hardware enclaves today/);
    assert.doesNotMatch(page + says, /\b(the only|cheapest|the best|the first (?:project|network))\b/i);
  });

  it('can be reached from the home page', () => {
    assert.equal(read('web/src/app/page.tsx').match(/href="\/compare"/g)?.length, 2);
  });
});

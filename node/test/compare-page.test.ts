import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ROUTER_PORT } from '../src/brand.ts';
import { ASK_FROM, ASK_LINE, FREE_ROUTER } from '../../web/src/lib/askline.ts';
import { FIRST, FIRST_READ, OTHERS, PROOF, PROOF_READ, READ, ROWS } from '../../web/src/lib/compare.ts';
import { HERE, PAIRS, PAIRS_READ, nameOf } from '../../web/src/lib/pairs.ts';
import { RELEASES } from '../../web/src/data/changelog.ts';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const page = read('web/src/app/compare/page.tsx').replace(/\s+/g, ' '), says = JSON.stringify(ROWS);

describe('/compare puts five projects side by side', () => {
  it('every cell about another project links to a page of that project, and the page says when it was read', () => {
    assert.equal(ROWS.length, 8);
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
    assert.match(PROOF_READ, /^\d{1,2} [A-Z][a-z]+ 20\d\d$/);
    assert.match(page, /Read in each project’s own documentation on \{READ\}, and “\{PROOF\}” on \{PROOF_READ\}/);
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

  it('says of a key what the page that sells it says', () => {
    const row = ROWS.find((r) => r.asks === 'What an API key says about you')!;
    assert.match(row.ours, /^Only that an answer is paid for\. Your browser makes the key, and we never see it$/);
    assert.match(read('web/src/app/key/page.tsx').replace(/\s+/g, ' '), /[Yy]our browser makes/);
  });

  it('says of a signed answer what the node does, and from which release on', () => {
    const row = ROWS.find((r) => r.asks === PROOF)!;
    assert.equal(ROWS.indexOf(row), ROWS.length - 2);
    const from = RELEASES.find((r) => r.version === '1.23.0')!;
    assert.ok(from.changes.some((c) => /\bsigns?\b/.test(c.text) && /answer/.test(c.text)), 'the release that began it');
    assert.match(row.ours, /^A node on 1\.23 or newer signs each answer, word for word, and anyone can check one$/);
    assert.match(read('web/src/app/signed/page.tsx'), /1\.23/);
  });

  it('says where others are ahead, and claims no place in a ranking', () => {
    assert.equal(ROWS.at(-1)!.asks, 'Hardware enclaves');
    assert.match(page, /Here others are ahead: Venice and Chutes answer from hardware enclaves today/);
    assert.doesNotMatch(page + says, /\b(the only|cheapest|the best|the first (?:project|network))\b/i);
  });

  it('the trays hold what the words under them say, and the words link to the page they came from', () => {
    const lie = JSON.parse(read('web/src/data/trays.json')) as Record<string, [string, number, number, number][]>;
    assert.deepEqual(FIRST.map((f) => f.slug), Object.keys(lie));
    const want: [string, RegExp][] = [['badge', /\bAn account\b/], ['key', /\ba key\b/], ['card', /\bcard\b|\bprepaid credits\b/], ['coins', /\bUSDC\b/], ['or', /\bor\b/], ['bead', /\bquestion\b/]];
    for (const f of FIRST) {
      assert.deepEqual(want.filter(([, r]) => r.test(f.says)).map(([k]) => k).sort(), lie[f.slug].map(([k]) => k).sort(), f.name);
      assert.ok(existsSync(new URL(`../../web/public/trays/${f.slug}.webp`, import.meta.url)), f.slug);
      const row = OTHERS.findIndex((o) => o.name === f.name);
      if (f.slug === 'orrery') { assert.equal(f.from, undefined); assert.match(f.then ?? '', /^Free up to a daily limit\. After that, \$1 buys a key for 50 answers$/); continue; }
      const host = new URL(f.from!).hostname, site = row < 0 ? 'openrouter.ai' : OTHERS[row].site;
      assert.ok(host === site || host.endsWith(`.${site}`), f.from);
    }
    assert.match(ROWS.find((r) => r.asks === 'How it’s paid')!.ours, /50 answers for \$1, with a key/);
    assert.match(FIRST_READ, /^\d{1,2} [A-Z][a-z]+ 20\d\d$/);
    assert.match(read('web/src/components/Trays.tsx'), /<a href=\{f\.from\}[^>]*>\{f\.says\}<\/a>/);
    assert.match(page, /<Trays \/>/);
  });

  it('can be reached from the home page', () => {
    assert.equal(read('web/src/app/page.tsx').match(/href="\/compare"/g)?.length, 2);
  });
});

describe('/compare/<name> puts one of them next to us', () => {
  const pair = read('web/src/components/Pair.tsx').replace(/\s+/g, ' ');
  it('there is one for each project of the table, in its order, under its own name', () => {
    assert.deepEqual(PAIRS.map((p) => p.n), OTHERS.map((_, i) => i));
    for (const p of PAIRS) {
      assert.equal(p.slug, nameOf(p).toLowerCase());
      assert.match(read(`web/src/app/compare/${p.slug}/page.tsx`), new RegExp(`pairMeta\\('${p.slug}'\\)[^]*<Pair slug="${p.slug}" />`));
      assert.ok(p.about.includes(nameOf(p)) && p.about.includes('Orrery') && p.about.length < 260, `${p.slug}: ${p.about.length}`);
    }
    assert.match(page, /\/compare\/\$\{PAIRS\[n\]\.slug\}/);
  });
  it('says what the other one is the better pick for, each with the page of theirs it was read on', () => {
    for (const p of PAIRS) {
      assert.deepEqual([p.theirs.length, p.ours.length], [3, 3], p.slug);
      for (const t of [...p.theirs, p.calls]) {
        const at = new URL(t.from);
        assert.ok(at.protocol === 'https:' && (at.hostname === OTHERS[p.n].site || at.hostname.endsWith(`.${OTHERS[p.n].site}`)), t.from);
      }
    }
    for (const n of [0, 3]) assert.match(PAIRS[n].theirs.map((t) => t.says).join('\n'), /hardware enclave today/, nameOf(PAIRS[n]));
    assert.match(PAIRS_READ, /^\d{1,2} [A-Z][a-z]+ 20\d\d$/);
    assert.match(pair, /Read in \{name\}’s own documentation, the table on \{READ\} and this list on \{PAIRS_READ\}/);
    assert.doesNotMatch(pair + JSON.stringify(PAIRS), /\b(the only|cheapest|the best|the first (?:project|network)|anonymous|nobody can read)\b/i);
  });
  it('gives the address our router listens on for theirs, and says who reads the question', () => {
    assert.equal(HERE, `http://127.0.0.1:${ROUTER_PORT}/v1`);
    for (const p of PAIRS) assert.ok(new URL(p.calls.says).pathname.endsWith('/v1') && p.calls.says !== HERE, p.calls.says);
    assert.match(FREE_ROUTER, /^npx -y orrery-node router --paid-by orrerynode\.com --model auto$/);
    assert.match(pair, /<del>\{p\.calls\.says\}<\/del>\{'\\n'\}<ins>\{HERE\}<\/ins>/);
    assert.match(pair, /The computer that answers reads the question\. While a site pays, it isn’t told who asked\./);
  });
});

describe('/no-account says what the API asks for, and what it does not hide', () => {
  const src = read('web/src/app/no-account/page.tsx'), here = src.replace(/\s+/g, ' ');
  it('the line, the address and the limits are the ones the router and the site go by', () => {
    assert.match(here, /\{code\(FREE_ROUTER\)\}/);
    assert.doesNotMatch(FREE_ROUTER, /wallet|keypair|--key/);
    assert.deepEqual([...new Set([...here.matchAll(/127\.0\.0\.1:(\d+)/g)].map((m) => m[1]))], [String(ROUTER_PORT)]);
    for (const n of ['ASKS.questions', 'ASKS.minutes', 'LONGEST.question', 'LONGEST.answer']) assert.ok(here.includes(n), n);
    assert.match(ROWS.find((r) => r.asks === 'How it’s paid')!.ours, /50 answers for \$1, with a key/);
    assert.match(here, /<dt>\$1 for 50 answers<\/dt>/);
  });
  it('the request it gives to curl is one the router can read', () => {
    const body = JSON.parse(src.match(/-d '(\{[^']*\})'/)![1]);
    assert.equal(body.model, 'auto');
    assert.deepEqual(body.messages.map((m: { role: string }) => m.role), ['user']);
  });
  it('says what the site still learns, who reads the question and which models it has not got', () => {
    assert.match(here, /Gets the box, the model it is for and the internet address it came from\./);
    assert.match(here, /Reads the question, because somebody has to\./);
    assert.match(here, /<dt>Not here<\/dt> <dd><p>GPT, Claude and Gemini\./);
    assert.doesNotMatch(here, /\b(anonymous|untraceable|the only|nobody can read)\b/i);
  });
  it('shows the belt, has its two pictures and can be reached', () => {
    assert.match(here, /<Trays \/>/);
    for (const f of ['trays/belt.webp', 'og-no-account.jpg']) { assert.ok(existsSync(new URL(`../../web/public/${f}`, import.meta.url)), f); assert.ok(here.includes(`/${f}`)); }
    for (const from of ['compare', 'integrations']) assert.match(read(`web/src/app/${from}/page.tsx`), /href="\/no-account"/);
  });
});

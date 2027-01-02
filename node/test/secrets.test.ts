import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { emptied, HasAKey, isKeyed, keysIn, masked, onLines, type KeyIn } from '../../web/src/lib/keysin.ts';
import { attachWords, employersToo, FILE_BYTES, keysOf, keysOut, keysToo, leaving, questionsFor, wentWith, type Attached } from '../../web/src/lib/attach.ts';
import { askSealed, requestFitting } from '../../web/src/lib/asksealed.ts';
import { keepBack } from '../../web/src/lib/namesin.ts';
import { SECRET_QUESTIONS } from '../../web/src/lib/questions.ts';
import { sampleEnv } from '../../web/src/lib/samplesecrets.ts';
import { talkOf, talkText } from '../../web/src/lib/talk.ts';
import { unveil } from '../../web/src/lib/veil.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');
const ANY = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', some = (n: number, from = ANY) => Array.from({ length: n }, () => from[randomInt(from.length)]).join('');
const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'), token = (o: object) => `${part({ alg: 'HS256' })}.${part(o)}.${some(43)}`;
// Put together here, so that no text in this repo has a key in it, not even one that opens nothing.
const k = (...p: string[]) => p.join('_');
const added = (name: string, text: string): Attached => keysToo(employersToo(keepBack(attachWords(name, text))));
const one = (text: string, now?: number): KeyIn => { const all = keysIn(text, now); assert.equal(all.length, 1, `${all.length} in ${text.slice(0, 60)}`); return all[0]; };

describe('the keys in a file', () => {
  it('says what each is, and which to change first', () => {
    const ways: [string, string, KeyIn['turn'], RegExp][] = [
      [`STRIPE=${k('sk', 'live', some(24))}`, 'a live Stripe key', 'first', /stripe\.com/], [`x = "${k('sk', 'test', some(24))}"`, 'a Stripe test key', 'none', /^$/], [`key: '${k('pk', 'live', some(24))}'`, 'a publishable Stripe key', 'none', /^$/],
      [`id ${'AK' + 'IA'}${some(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}`, 'the ID of an AWS key', 'first', /docs\.aws/], [`AWS_SECRET_ACCESS_KEY=${some(38)}/+`, 'the secret of an AWS key', 'first', /docs\.aws/],
      [`git clone https://${k('ghp', some(36))}@github.com/a/b`, 'a classic GitHub token', 'first', /docs\.github/], [`T=${k('github', 'pat', some(22), some(59))}`, 'a GitHub token', 'first', /docs\.github/],
      [`curl -H "Authorization: Bearer ${['sk', 'ant', 'api03', some(80)].join('-')}"`, 'an Anthropic key', 'soon', /claude\.com/], [`OPENAI_API_KEY=${['sk', 'proj', some(48)].join('-')}`, 'an OpenAI key', 'soon', /openai\.com/],
      [`SLACK=${['xoxb', some(11, '0123456789'), some(24)].join('-')}`, 'a Slack bot\u2019s token', 'soon', /slack\.com/], [`//registry.npmjs.org/:_authToken=${k('npm', some(36))}`, 'an npm token', 'first', /npmjs/], [`BOT=${some(9, '123456789')}:${'AA' + some(33)}`, 'a Telegram bot\u2019s token', 'soon', /telegram/],
      [`SUPA=${k('sb', 'secret', some(24))}`, 'a secret Supabase key', 'first', /supabase/], [`G=${'AI' + 'za'}${some(35)}`, 'a Google API key', 'soon', /google/],
      [`DB=mysql://root:${some(14)}@10.0.0.7/app`, 'a database password', 'first', /^$/], [`DB=mysql://root:${some(14)}@localhost/app`, 'a database password', 'none', /^$/], [`SESSION_SECRET=${some(32)}`, 'what your sign-ins are signed with', 'first', /^$/], [`smtp_password: "tr0ub4dor&3"`, 'a password', 'soon', /^$/],
      [`-----BEGIN RSA PRIVATE KEY-----\n${some(64)}\n${some(64)}\n-----END RSA PRIVATE KEY-----`, 'a private key', 'first', /^$/], [`-----BEGIN OPENSSH PRIVATE KEY-----\n${some(64)}\n-----END OPENSSH PRIVATE KEY-----`, 'an SSH key', 'first', /^$/],
      ['legal winner thank year wave sausage worth useful legal winner thank yellow', 'a wallet\u2019s 12-word recovery phrase', 'first', /^$/],
    ];
    for (const [text, is, turn, to] of ways) { const got = one(text); assert.deepEqual([got.is, got.turn], [is, turn], is); assert.match(got.where?.to ?? '', to, is); }
  });

  it('reads what a signed token says about itself', () => {
    const now = Date.UTC(2027, 0, 2), at = (d: string) => Date.parse(d) / 1000;
    assert.deepEqual([one(`T=${token({ sub: 'a', exp: at('2025-12-31') })}`, now)].map((x) => [x.turn, x.lets])[0], ['none', 'It ran out on 31 December 2025.']);
    assert.deepEqual([one(`T=${token({ sub: 'a', exp: at('2027-03-01') })}`, now)].map((x) => [x.turn, x.lets])[0], ['soon', 'Somebody\u2019s sign-in. It works until 1 March 2027.']);
    assert.equal(one(`T=${token({ iss: 'supabase', role: 'service_role', exp: at('2034-01-01') })}`, now).turn, 'first');
    assert.equal(one(`T=${token({ iss: 'supabase', role: 'anon', exp: at('2034-01-01') })}`, now).turn, 'none');
  });

  it('takes nothing for a key that is none', () => {
    const none = ['OPENAI_API_KEY=your-key-here', 'API_TOKEN=${TOKEN}', 'const apiKey = process.env.STRIPE_KEY;', 'const token = getToken(user, 12);', 'password: string', 'MAX_TOKENS=4096', 'TOKEN_TTL=3600000000', 'api_key: config.services.api.key', 'SECRET=changeme-please-123', 'AUTH_URL=https://login.example.com/Abc123', 'password = "********"', 'SECRET_NAME=prod/App-1/db',
      'DB=postgres://user:password@localhost/app', 'DB=postgres://$USER:$PASS@db/app', 'PUBLIC_KEY=Ab12Cd34Ef56Gh78', `STRIPE=${k('sk', 'live', 'x'.repeat(24))}`, 'The secret to a good loaf: patience, and 78% water.', 'twelve ordinary words in a row that are about nothing in particular here', 'Order 4417-AKIA, ask for Ghp at the desk.', 'PASSWORD_FILE=/run/secrets/Db1', 'token = tokens[index + 1]'];
    for (const t of none) assert.deepEqual(keysIn(t).map((x) => x.is), [], t);
    for (const f of ['chat.txt', 'bank-statement.csv', 'folder']) { let text = ''; try { text = readFileSync(new URL(`../../web/public/samples/${f}`, import.meta.url), 'utf8'); } catch { continue; } assert.deepEqual(keysIn(text), [], f); }
  });

  it('knows a key that stands there twice for one, and shows enough of it to tell it by', () => {
    const key = k('sk', 'live', some(24)), got = one(`A=${key}\nB=1\n# old: ${key}\n`);
    assert.deepEqual([got.lines, onLines(got), got.name], [[1, 3], 'lines 1 and 3', 'A']);
    assert.equal(masked(got), `sk_live_\u2026${key.slice(-4)}`);
    for (const x of keysIn(sampleEnv())) { const m = masked(x); assert.ok(x.word.length - m.length >= 8 || !x.word.includes(m), m); assert.ok(!m.includes(x.word)); }
  });

  it('puts the ones with money or everything behind them on top, in the made-up file too', () => {
    const all = keysIn(sampleEnv(), Date.UTC(2027, 0, 2));
    assert.equal(all.length, 12);
    assert.deepEqual(all.map((x) => x.turn), [...Array(7).fill('first'), 'soon', ...Array(4).fill('none')]);
    assert.equal(all.find((x) => x.name === 'ADMIN_SESSION')!.lets, 'It ran out on 31 December 2025.');
  });

  it('gives back the file without them, and every other letter of it as it was', () => {
    const text = sampleEnv(), all = keysIn(text), clean = emptied(text, all);
    for (const x of all) assert.ok(!clean.includes(x.word), x.is);
    assert.match(clean, /^STRIPE_SECRET_KEY=<stripe_secret_key>$/m);
    assert.match(clean, /^DATABASE_URL=postgres:\/\/shop:<database_url>@db\.nightjar\.example:5432\/orders$/m);
    const back = all.reduce((t, x) => t.replaceAll(`<${x.name!.toLowerCase()}>`, () => x.word), clean);
    assert.equal(back, text);
  });
});

describe('asking about a file with keys in it', () => {
  it('sends the list and the file, and no key', () => {
    const file = added('shop.env', sampleEnv()), all = keysOf(file)!, went = wentWith(file, SECRET_QUESTIONS[0]);
    assert.deepEqual([...questionsFor(file)], [...SECRET_QUESTIONS]);
    assert.match(went, /^My browser found these keys in the file before anything was sent/);
    assert.match(went, /\n- \[key 4\] \(STRIPE_SECRET_KEY, line 10\): a live Stripe key\. Real money: [^\n]+ Change it first\.\n/);
    assert.match(went, /\nSTRIPE_SECRET_KEY=\[key 4\]\n/);
    assert.doesNotMatch(went, /db\.nightjar/, 'nor the computer a password is for');
    const box = JSON.stringify(requestFitting(64_000, 'muse', 'Is the Stripe one the worst?', [], keysOut(file)));
    for (const x of all) { assert.ok(!went.includes(x.word), x.is); assert.ok(!box.includes(x.word), x.is); }
    assert.match(box, /looks after servers/);
    assert.equal(unveil('Change [key 4] first.', keysOut(file).hidden!), 'Change <STRIPE_SECRET_KEY> first.');
  });

  it('keeps them out of a talk that is saved, and goes on with it all the same', () => {
    const file = keysOut(added('shop.env', sampleEnv())), by = { name: 'Node', outside: true, model: 'muse', address: 'A'.repeat(44) };
    assert.ok(isKeyed(file)); assert.equal(keysOut(file), file); assert.equal(keysOf(file), null);
    const text = talkText({ on: '2 January 2027', heard: by, turns: [{ q: 'What do I change first?', a: 'Change [key 4].', file }], also: [] } as never);
    for (const x of keysIn(sampleEnv())) assert.ok(!text.includes(x.word), x.is);
    const again = talkOf(text)!.turns[0].file! as Attached;
    assert.ok(isKeyed(again)); assert.deepEqual([...questionsFor(again)], [...SECRET_QUESTIONS]);
    assert.equal(wentWith(again, 'And then?'), wentWith(file, 'And then?'));
  });

  it('lets nobody send one that is known for a key, and leaves the choice with the others', () => {
    const live = k('sk', 'live', some(24)), pass = `Hx${some(14)}7`, file = added('a.env', `STRIPE=${live}\nDOOR_SECRET=${pass}\n`), flip = { ...file, hidden: file.hidden!.map((h) => ({ ...h, go: true as const })) };
    const went = wentWith(flip, 'x');
    assert.ok(!went.includes(live)); assert.ok(went.includes(`DOOR_SECRET=${pass}`)); assert.match(went, /- left in \(DOOR_SECRET, line 2\)/);
  });

  it('stops a question with a key typed into it before the first word goes, and offers it without', async () => {
    const live = k('sk', 'live', some(24)), q = `Why does ${live} say invalid?`, never = (() => assert.fail('something was sent')) as never;
    const e = await askSealed(q, null, () => undefined, never).then(() => null, (x: HasAKey) => x);
    assert.equal(e!.name, 'HasAKey'); assert.match(e!.message, /^That looks like a live Stripe key, .* nothing was sent\. /); assert.ok(!e!.message.includes(live));
    assert.equal(e!.rest(q), 'Why does [a live Stripe key, left out] say invalid?');
    await assert.rejects(askSealed(q, null, () => undefined, never, undefined, keysOut(added('shop.env', sampleEnv()))), /^HasAKey/);
    // One that is made to be seen goes, and so does the one every AWS page has in it.
    for (const fine of [`What is ${k('pk', 'live', some(24))}?`, `Is ${'AK' + 'IAIOSFODNN7' + 'EXAMPLE'} a real key?`]) await assert.rejects(askSealed(fine, null, () => undefined, never), /something was sent/);
  });

  it('loses none of them, whatever they stand in', () => {
    const makes: (() => string)[] = [() => k('sk', 'live', some(24 + randomInt(60))), () => `${'AK' + 'IA'}${some(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}`, () => k('ghp', some(36)), () => ['xoxb', some(11, '0123456789'), some(24)].join('-'), () => token({ sub: some(5), exp: 2e9 }), () => k('sb', 'secret', some(24)), () => ['sk', 'ant', 'api03', some(40), some(20)].join('-')];
    const ways: ((n: string, v: string) => string)[] = [(n, v) => `${n}=${v}`, (n, v) => `export ${n}="${v}"`, (n, v) => `  "${n}": "${v}",`, (n, v) => `const ${n.toLowerCase()} = '${v}';`, (_n, v) => `curl -H 'Authorization: Bearer ${v}' https://api.example.com/v1`, (n, v) => `2027-01-02T09:14:03Z ERROR ${n} rejected: ${v}`, (_n, v) => `https://api.example.com/v1?key=${v}&x=1`, (n, v) => `<add key="${n}" value="${v}" />`];
    for (let i = 0; i < 250; i++) {
      const keys = Array.from({ length: 1 + randomInt(6) }, () => makes[randomInt(makes.length)]()), text = [...keys, ...keys.slice(0, 1)].map((v, n) => `${'note '.repeat(randomInt(4))}\n${ways[randomInt(ways.length)](`KEY_${n}`, v)}`).join('\n');
      const file = added('x', text), went = wentWith(file, 'What is this?');
      for (const v of keys) assert.ok(!went.includes(v), `${v.slice(0, 8)} in\n${text}`);
      assert.equal(keysOf(file)!.length, new Set(keys).size);
    }
  });

  it('sends what is closest of a long log, with the list on top', () => {
    const live = k('sk', 'live', some(24)), log = [...Array.from({ length: 1_500 }, (_, i) => `2027-01-02 09:${String(i % 60).padStart(2, '0')} GET /cakes/${i} 200`), `ERROR the oven timer could not reach the kitchen, token ${live}`, ...Array.from({ length: 1_500 }, (_, i) => `2027-01-02 10:${String(i % 60).padStart(2, '0')} GET /bread/${i} 200`)].join('\n');
    const went = wentWith(added('a.log', log), 'Why could the oven timer not reach the kitchen?');
    assert.match(went, /^My browser found/); assert.match(went, /oven timer could not reach the kitchen, token \[key 1\]/);
    assert.ok(!went.includes(live)); assert.ok(new TextEncoder().encode(JSON.stringify(went)).length <= FILE_BYTES + 200);
    assert.ok(leaving(added('a.log', log)).text.startsWith('My browser found'));
  });

  it('reads a million letters at once', () => {
    const t = Date.now();
    for (const text of ['a'.repeat(1_000_000), 'A_KEY='.repeat(160_000), `${'x'.repeat(200)}\n`.repeat(4_900), 'postgres://'.repeat(90_000), `${'sk_live_'.repeat(120_000)}`, 'eyJhbGciOi.'.repeat(90_000), '-----BEGIN PRIVATE KEY-----\n'.repeat(35_000), '"password": '.repeat(80_000)]) keysIn(text);
    assert.ok(Date.now() - t < 9_000, `${Date.now() - t} ms`);
  });

  it('has a page that tries no key and sends nothing anywhere', () => {
    assert.match(src('app/secrets/page.tsx'), /<TryBox secrets \/>/);
    assert.match(src('components/KeptBack.tsx'), /\{ring && <Ring /);
    assert.match(src('components/useAsk.ts'), /if \(along\) along = keysOut\(now!\);/);
    for (const f of ['lib/keysin.ts', 'components/Ring.tsx', 'lib/samplesecrets.ts']) assert.doesNotMatch(src(f), /fetch\(|localStorage|sessionStorage|XMLHttp|sendBeacon|console\.(?!cloud)/, f);
    for (const m of src('lib/keysin.ts').matchAll(/to: '([^']+)'/g)) assert.match(m[1], /^https:\/\/(?:docs\.aws\.amazon|dashboard\.stripe|docs\.github|platform\.openai|platform\.claude|api\.slack|console\.cloud\.google|docs\.npmjs|app\.sendgrid|www\.twilio|core\.telegram|discord|supabase)\.(?:com|org)\//);
  });
});

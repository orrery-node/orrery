// `orrery ask --talk boss.txt --phone` and `--talk <link>`: a talk that leaves a terminal for another device, and one that comes.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fetched, leave, linkOf, secretIn } from '../src/moved.ts';
import { fromDevice, linkIn, staysHere } from '../src/moving.ts';
import { notesText } from '../src/notes.ts';
import { talkOf, talkText, type Talk } from '../src/talk.ts';
import { at, dir, network, open, run, skip } from './talknet.ts';

const MAC = '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg', SECRET = 'q'.repeat(22);
const talk = (more: Partial<Talk> = {}): Talk => ({ on: '30 December 2026', heard: { name: 'Porch Node', address: MAC, model: 'muse', outside: true }, turns: [{ q: 'Do I tell my boss?', a: 'Not yet.' }], also: [], ...more });
const linkOut = (err: string) => /(http:\/\/127\.0\.0\.1:\d+\/try#go=[A-Za-z0-9_-]{22})/.exec(err.replace(/\n\s+/g, ' '))?.[1];

describe('a talk that leaves a terminal for a phone', () => {
  it('goes as it stands in its file, locked, and nothing is asked', { skip }, async () => {
    const net = await network(['Porch Node'], open);
    const first = await run(`$O ask --talk out.txt ${net.by} "Do I tell my boss?"`);
    assert.equal(first.code, 0, first.err);
    const asked = net.nodes[0]!.read.length, r = await run(`$O ask --talk out.txt --phone ${net.by}`), link = linkOut(r.err);
    assert.equal(r.code, 0, r.err);
    assert.ok(link, r.err);
    assert.equal(r.out, '');
    assert.match(r.err.replace(/\s+/g, ' '), /phone +open http.+ works +once, until \d\d:\d\d\. The talk was locked on this computer: 127\.0\.0\.1:\d+ holds the box until then, and the key is in the link alone\./);
    assert.equal(net.nodes[0]!.read.length, asked, 'no computer was asked anything');
    assert.equal(net.waited.length, 1);
    assert.ok(!net.waited[0]!.includes('boss') && !net.waited[0]!.includes(secretIn(new URL(link!).hash)!));
    const there = talkOf(await fetched(secretIn(new URL(link!).hash), { site: net.site }))!, here = talkOf(readFileSync(at('out.txt'), 'utf8'))!;
    assert.deepEqual(there, here, 'with the signature of the computer that answered');
    assert.ok(there.turns[0]!.signed);
  });

  it('can go right after an answer, and a program gets the link in its JSON', { skip }, async () => {
    const net = await network(['Porch Node'], open), r = await run(`$O ask --talk both.txt --phone --json ${net.by} "Do I tell my boss?"`);
    assert.equal(r.code, 0, r.err);
    const said = JSON.parse(r.out) as { answer: string; link: string; until: string };
    assert.ok(said.answer);
    assert.ok(Date.parse(said.until) > Date.now() + 8 * 60_000 && Date.parse(said.until) < Date.now() + 11 * 60_000);
    assert.equal(talkOf(await fetched(secretIn(new URL(said.link).hash), { site: net.site }))!.turns[0]!.a, said.answer.trim());
  });

  it('stays when the page could not go on with it, and when there is none', { skip }, async () => {
    assert.equal(staysHere(talk()), null);
    assert.match(staysHere(talk({ names: true }))!, /the names in this talk stay on this computer/);
    assert.equal(staysHere(talk({ names: true, turns: [{ q: 'a', a: 'b', file: { name: 'x', text: 'y' } }] })), null);
    assert.match(staysHere(talk({ heard: { ...talk().heard, model: 'muse:private' } }))!, /only your own router checks one/);
    const net = await network(['Porch Node'], open);
    for (const [line, why] of [['ask --phone "hello"', /--phone goes with --talk and the file the talk is in/], ['ask --talk none.txt --phone', /nothing was said in none\.txt yet/]] as const) {
      const r = await run(`$O ${line} ${net.by}`);
      assert.notEqual(r.code, 0);
      assert.match(r.err.replace(/\s+/g, ' '), why);
    }
    writeFileSync(at('here.txt'), talkText(talk()));
    const nowhere = await run('$O ask --talk here.txt --phone');
    assert.notEqual(nowhere.code, 0);
    assert.match(nowhere.err.replace(/\s+/g, ' '), /--phone needs the site that holds the locked talk until your phone has it: .+ --paid-by orrerynode\.com --talk here\.txt --phone/, 'the package calls no site nobody named');
    assert.equal(net.held.length + net.waited.length, 0, 'and nothing was sent anywhere');
  });
});

describe('a talk that comes to a terminal by its link', () => {
  it('is kept in a new file for its owner alone, and the next question goes to the computer that heard it', { skip }, async () => {
    const net = await network(['Porch Node', 'Dawn Works'], open), heard = net.nodes[1]!;
    const link = linkOf((await leave(talkText(talk({ heard: { name: heard.name, address: heard.address, model: 'muse', outside: true } })), { site: net.site })).secret, net.site), before = readdirSync(dir);
    const r = await run(`$O ask --talk '${link}' ${net.by} "And on Monday?"`);
    assert.equal(r.code, 0, r.err);
    const [name, ...more] = readdirSync(dir).filter((f) => !before.includes(f));
    assert.match(name!, /^talk-\d{4}-\d\d-\d\d-\d{4}(-\d)?\.txt$/);
    assert.deepEqual(more, []);
    assert.equal(statSync(at(name!)).mode & 0o777, 0o600);
    assert.match(r.err.replace(/\s+/g, ' '), new RegExp(`came over from your other device and is kept in ${name!.replaceAll('.', '\\.')}, on this computer\\. Its link is used up`));
    assert.equal(net.nodes[0]!.read.length, 0);
    assert.deepEqual(heard.read[0]!.filter((m) => m.role !== 'system').map((m) => m.content).slice(0, 2), ['Do I tell my boss?', 'Not yet.']);
    assert.deepEqual(talkOf(readFileSync(at(name!), 'utf8'))!.turns.map((t) => t.q), ['Do I tell my boss?', 'And on Monday?']);
    const again = await run(`$O ask --talk '${link}' ${net.by} "And on Monday?"`);
    assert.notEqual(again.code, 0);
    assert.match(again.err.replace(/\s+/g, ' '), /that link was used already, or it is older than ten minutes/);
  });

  it('is kept without a question too, and says how to go on', { skip }, async () => {
    const net = await network(['Porch Node'], open), link = linkOf((await leave(talkText(talk()), { site: net.site })).secret, net.site), r = await run(`$O ask --talk '${link}' ${net.by}`);
    assert.equal(r.code, 0, r.err);
    assert.match(r.err.replace(/\s+/g, ' '), /go on .+ ask --paid-by 127\.0\.0\.1:\d+ --talk talk-[\d-]+\.txt "<your next question>"/);
    assert.equal(net.held.length, 0);
  });

  it('is shown without what a terminal would take for an order', () => {
    assert.match(readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8'), /console\.log\(`> \$\{plain\(turns\.at\(-1\)!\.q\)\}\\n\\n\$\{plain\(turns\.at\(-1\)!\.a\)\}\\n`\)/);
  });
  it('is asked for only with a whole link, from the site or this computer', () => {
    assert.equal(linkIn('boss.txt'), null);
    assert.equal(linkIn(undefined), null);
    assert.deepEqual(linkIn(linkOf(SECRET, 'https://orrerynode.com')), { site: 'https://orrerynode.com', secret: SECRET });
    assert.deepEqual(linkIn(`http://localhost:3000/try#go=${SECRET}`), { site: 'http://localhost:3000', secret: SECRET });
    for (const l of [`https://orrerynode.com/try#go=${SECRET.slice(1)}`, `http://orrerynode.com/try#go=${SECRET}`, `#go=${SECRET}`, `https://a b/try#go=${SECRET}`]) assert.throws(() => linkIn(l), /that link was cut short, or is not one from Continue on another device/, l);
  });

  it('never takes the place of a file, and tries the folder before it uses the link up', { skip }, async () => {
    const now = new Date(2026, 11, 30, 9, 5), get = (body: unknown) => (async () => Response.json(body)) as unknown as typeof fetch;
    let asked = 0;
    await assert.rejects(fromDevice({ site: 'http://localhost', secret: SECRET }, at('no-such-folder'), now, (async () => { asked += 1; return Response.json({}); }) as unknown as typeof fetch), /so the link was not used\. Go to another folder first/);
    assert.equal(asked, 0);
    writeFileSync(at('talk-2026-12-30-0905.txt'), 'mine');
    const net = await network([], open), link = linkOf((await leave(talkText(talk()), { site: net.site })).secret, net.site);
    assert.deepEqual(await fromDevice(linkIn(link)!, dir, now), { talk: 'talk-2026-12-30-0905-2.txt' });
    assert.equal(readFileSync(at('talk-2026-12-30-0905.txt'), 'utf8'), 'mine');
    const other = linkOf((await leave('A shopping list', { site: net.site })).secret, net.site);
    await assert.rejects(fromDevice(linkIn(other)!, dir, now), /is neither a talk nor notes, so nothing was kept/);
    const lines = linkOf((await leave(notesText([{ t: 'I have a dog' }]), { site: net.site })).secret, net.site);
    assert.deepEqual(await fromDevice(linkIn(lines)!, dir, now), { notes: [{ t: 'I have a dog' }] }, 'the other kind of link is not lost');
    assert.ok(!existsSync(at('talk-2026-12-30-0905-3.txt')));
    await assert.rejects(fromDevice({ site: 'http://localhost', secret: SECRET }, dir, now, get({})), /that link was used already/);
  });
});

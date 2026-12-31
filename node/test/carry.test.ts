// All the talks somebody keeps, from one device to another: what goes, what the site has of it, and how the two are put together.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { carriedIn, pack, putTogether, type Carried } from '../../web/src/lib/carry.ts';
import { linkIn } from '../../web/src/lib/fromlink.ts';
import { keyFrom, listed, lockTalk, openHalf, wordsIn } from '../../web/src/lib/locked.ts';
import { fetched, leave, linkOf, SIZES } from '../../web/src/lib/moved.ts';
import { notesIn } from '../../web/src/lib/notes.ts';
import { isTalk, talkOf, talkText, type Talk, type Turn } from '../../web/src/lib/talk.ts';
import { newId, same, type Box, type Lock, type Place } from '../../web/src/lib/talkplace.ts';

const src = (p: string) => readFileSync(fileURLToPath(new URL(`../../web/src/${p}`, import.meta.url)), 'utf8');
const heard = { name: 'Orrery One', address: '11111111111111111111111111111112', model: 'gpt-oss-120b', outside: false }, DAY = Date.UTC(2026, 11, 30);
const words = (...turns: Turn[]): string => talkText({ on: '30 December 2026', heard, turns, also: [] } as Talk);
const T1 = { q: 'Can my landlord keep my deposit?', a: 'Not for ordinary wear.' }, T2 = { q: 'And the carpet?', a: 'He has to show a receipt.' }, T3 = { q: 'What if he says no?', a: 'Write to him first.' }, T4 = { q: 'And if I moved out early?', a: 'Then the lease decides.' };
const one = (at: number, turns: Turn[], id = newId()): Carried => ({ id, at: DAY + at, q: turns[0]!.q, n: turns.length, text: words(...turns) });

/** A browser: a passkey's key of its own, and boxes nobody else can open. */
function browser(seed: number) {
  const key = keyFrom(new Uint8Array(32).fill(seed)), lock: Lock = { cred: new Uint8Array(32).fill(seed), pub: openHalf(key), name: `passkey ${seed}` }, kept = new Map<string, Box>();
  const place: Place = {
    all: async () => [...kept.values()],
    put: async (b, seen, may) => { const was = kept.get(b.id)?.head, did = !may() ? 'no' : was ? (same(was, seen) || same(was, b.head) ? 'put' : 'other') : seen ? 'gone' : 'put'; if (did === 'put') kept.set(b.id, b); return did; },
    drop: async (id) => void kept.delete(id), clear: async () => kept.clear(),
  };
  const all = async (): Promise<Carried[]> => Promise.all((await listed(key, [...kept.values()])).talks.map(async (t) => ({ ...t, text: await wordsIn(key, kept.get(t.id)!) })));
  return {
    key, lock, kept, place, all, may: () => true,
    keep: async (...talks: Carried[]) => { for (const { text, id, ...head } of talks) kept.set(id, (await lockTalk(lock, id, head, text))!); },
    take(came: readonly Carried[], may = () => true) { return putTogether(came, { lock, key, place, may }); },
    /** What was said in each, the newest first. */
    said: async () => (await all()).map((t) => talkOf(t.text)!.turns.map((x) => x.a)),
  };
}
const over = async (from: ReturnType<typeof browser>, to: ReturnType<typeof browser>) => to.take(carriedIn((await pack(await from.all())).text)!);

describe('all the talks on their way', () => {
  it('arrive as they were, in a box the site can\u2019t open', async () => {
    const laptop = browser(1), boxes = new Map<string, string>(), sent: string[] = [];
    await laptop.keep(one(1, [T1, T2]), { ...one(2, [T3]), file: 'lease.pdf' });
    const get = (async (_: string, init: { method: string; body: string }) => {
      sent.push(init.body);
      const b = JSON.parse(init.body) as { name: string; box?: string };
      if (init.method === 'PUT') { boxes.set(b.name, b.box!); return Response.json({}); }
      const box = boxes.get(b.name);
      boxes.delete(b.name);
      return box ? Response.json({ box }) : Response.json({}, { status: 404 });
    }) as unknown as typeof fetch;
    const { text, n } = await pack(await laptop.all()), { secret } = await leave(text, { get }), came = carriedIn(await fetched(secret, { get }))!;
    assert.equal(n, 2);
    assert.deepEqual(came, await laptop.all());
    for (const w of ['landlord', 'lease', secret, Buffer.from(laptop.key).toString('base64')]) assert.ok(!sent.join().includes(w), w);
    await assert.rejects(fetched(secret, { get }), /used already/);
  });

  it('leave without a key, and go under the other device\u2019s own', async () => {
    const laptop = browser(1), phone = browser(2);
    await laptop.keep(one(1, [T1]));
    const { text } = await pack(await laptop.all());
    for (const secret of [laptop.key, laptop.lock.pub, laptop.lock.cred]) for (const as of ['hex', 'base64'] as const) assert.ok(!text.includes(Buffer.from(secret).toString(as)));
    assert.deepEqual(await phone.take(carriedIn(text)!), { put: 1, known: 0, off: false });
    assert.deepEqual([(await listed(phone.key, [...phone.kept.values()])).talks.length, (await listed(laptop.key, [...phone.kept.values()])).shut], [1, 1]);
    assert.equal(laptop.kept.size, 1, 'and stay where they were');
  });

  it('fill a link with the newest ones, and one that is too long keeps nobody else back', async () => {
    const long = (at: number) => one(at, [{ q: `Question ${at}`, a: randomBytes(3_000).toString('base64') }]), talks = [long(1), long(2), long(3), long(4)];
    const some = await pack(talks, 11_000), came = carriedIn(some.text)!;
    assert.deepEqual([some.n, came.map((t) => t.at - DAY)], [3, [4, 3, 2]]);
    const huge = one(9, [{ q: 'Everything', a: randomBytes(20_000).toString('base64') }]);
    assert.deepEqual(carriedIn((await pack([huge, ...talks], 11_000)).text)!.map((t) => t.at - DAY), [4, 3, 2]);
    // A few hundred everyday talks go in one link, and it has room for what `pack` says fits.
    const many = Array.from({ length: 400 }, (_, i) => one(i + 1, [{ q: `Question ${i}`, a: randomBytes(1_200).toString('base64') }])), all = await pack(many);
    assert.equal(all.n, 400);
    const full = await pack(Array.from({ length: 30 }, (_, i) => one(i + 1, [{ q: `Question ${i}`, a: randomBytes(45_000).toString('base64') }])));
    let left = 0;
    await leave(full.text, { get: (async (_: string, init: { body: string }) => { left = (JSON.parse(init.body) as { box: string }).box.length; return Response.json({}); }) as unknown as typeof fetch });
    assert.ok(full.n > 15 && full.n < 30 && left > SIZES[1] * 1.3, `${full.n}`);
  });

  it('are told from one talk and from notes, and what is no talk is left out', async () => {
    const good = one(1, [T1]), { text } = await pack([good]);
    assert.deepEqual([isTalk(text), notesIn(text), carriedIn(good.text), carriedIn('Orrery notes 1\n[]')], [false, null, null, null]);
    const with_ = (...more: unknown[]) => carriedIn(`Orrery talks 1\n${JSON.stringify([good, ...more])}`);
    for (const bad of [null, 7, {}, { ...good, id: '../x' }, { ...good, at: 'now' }, { ...good, at: 1e300 }, { ...good, n: -1 }, { ...good, q: 5 }, { ...good, text: 'Hello' }, { ...good, text: 9 }]) assert.deepEqual(with_(bad), [good], JSON.stringify(bad)?.slice(0, 60));
    assert.deepEqual([carriedIn('Orrery talks 1\n{"a":1}'), carriedIn('Orrery talks 1\n[')], [[], []]);
  });
});

describe('the talks of two devices together', () => {
  it('are each there once, however often they go back and forth', async () => {
    const laptop = browser(1), phone = browser(2);
    await laptop.keep(one(1, [T1]), one(2, [T2]));
    await phone.keep(one(3, [T3]));
    assert.deepEqual(await over(laptop, phone), { put: 2, known: 0, off: false });
    assert.deepEqual(await over(phone, laptop), { put: 1, known: 2, off: false });
    for (let i = 0; i < 2; i++) { assert.deepEqual(await over(laptop, phone), { put: 0, known: 3, off: false }); assert.deepEqual(await over(phone, laptop), { put: 0, known: 3, off: false }); }
    assert.deepEqual([await laptop.said(), await phone.said()], Array.from({ length: 2 }, () => [[T3.a], [T2.a], [T1.a]]));
  });

  it('have one that went on as it went on, whichever of them it went on at', async () => {
    const laptop = browser(1), phone = browser(2), id = newId();
    await laptop.keep(one(1, [T1], id));
    await phone.keep(one(5, [T1, T2], id));
    assert.deepEqual(await over(laptop, phone), { put: 0, known: 1, off: false }, 'the shorter one comes to nothing');
    assert.deepEqual(await over(phone, laptop), { put: 1, known: 0, off: false });
    assert.deepEqual([await laptop.said(), await phone.said(), laptop.kept.size], [[[T1.a, T2.a]], [[T1.a, T2.a]], 1]);
  });

  it('have one that was taken over by itself and went on there under another name', async () => {
    const laptop = browser(1), phone = browser(2);
    await laptop.keep(one(1, [T1]));
    await phone.keep(one(5, [T1, T2]));
    assert.deepEqual(await over(laptop, phone), { put: 0, known: 1, off: false });
    assert.deepEqual(await over(phone, laptop), { put: 1, known: 0, off: false });
    assert.deepEqual([await laptop.said(), await phone.said()], [[[T1.a, T2.a]], [[T1.a, T2.a]]]);
    // Two of them in one go, in either order, and one that is in two of the ones that are here.
    for (const came of [[one(5, [T1, T2]), one(1, [T1])], [one(1, [T1]), one(5, [T1, T2])]]) { const new_ = browser(3); await new_.take(came); assert.deepEqual(await new_.said(), [[T1.a, T2.a]]); }
    const old = browser(4);
    await old.keep(one(1, [T1]), one(2, [T1, T2]), one(3, [T3]));
    assert.deepEqual([await old.take([one(9, [T1, T2, T3])]), await old.said()], [{ put: 1, known: 0, off: false }, [[T1.a, T2.a, T3.a], [T3.a], [T1.a]]], 'it goes on in the one that went furthest, and nothing is taken out');
  });

  it('keep the one that has the paper or the signature, when the other has the same words without', async () => {
    const bare = one(1, [T1, T2]), signed = one(2, [{ ...T1, file: { name: 'lease.pdf', text: 'The tenant pays.' } }]), phone = browser(2);
    await phone.keep(signed);
    assert.deepEqual([await phone.take([bare]), phone.kept.size], [{ put: 1, known: 0, off: false }, 2]);
  });

  it('have one about a paper as it went on, when a later question named somebody the paper does not', async () => {
    const mark = (name: string, as: string) => ({ kind: 'name', as, show: name, words: [name] }), paper = (...hidden: unknown[]) => ({ name: 'lease.pdf', text: 'The rent is due on the first.', hidden });
    const first = [{ ...T1, file: paper(mark('Ruth Alder', 'Person A')) }] as unknown as Turn[], later = [{ ...T1, file: paper(mark('Ruth Alder', 'Person A'), mark('Ben Croft', 'Person B')) }, T2] as unknown as Turn[];
    assert.ok(talkOf(words(...later))!.turns[0]!.file?.hidden?.length === 2, 'the paper keeps both names');
    for (const names of ['the same', 'another'] as const) {
      const laptop = browser(1), phone = browser(2), was = one(1, first);
      await phone.keep(was);
      await laptop.keep(one(2, later, names === 'the same' ? was.id : newId()));
      assert.deepEqual(await over(laptop, phone), { put: 1, known: 0, off: false });
      assert.deepEqual(await phone.said(), [[T1.a, T2.a]], names);
      assert.deepEqual(await over(phone, laptop), { put: 0, known: 1, off: false });
    }
    // Another paper by the same name, or a name kept back here that is not kept back there, is another talk.
    const laptop = browser(1), phone = browser(2);
    await phone.keep(one(1, first));
    await laptop.keep(one(2, [{ ...T1, file: paper(mark('Ben Croft', 'Person A')) }, T2] as unknown as Turn[]));
    assert.deepEqual(await over(laptop, phone), { put: 1, known: 0, off: false });
    assert.equal((await phone.all()).length, 2);
  });

  it('take nothing out: of two copies here the one that went furthest goes on, and the other stays for the tab it may be open in', async () => {
    const laptop = browser(1), phone = browser(2), older = one(1, [T1]), further = one(2, [T1, T2]);
    await laptop.keep(older, further);
    await phone.keep(one(3, [T1, T2, T3]));
    const head = laptop.kept.get(older.id)!.head;
    assert.deepEqual(await over(phone, laptop), { put: 1, known: 0, off: false });
    assert.deepEqual((await laptop.all()).map((t) => [t.id, t.n]), [[further.id, 3], [older.id, 1]]);
    assert.ok(same(laptop.kept.get(older.id)!.head, head));
    assert.deepEqual(await over(laptop, phone), { put: 0, known: 2, off: false }, 'and the older one makes no copy of itself over there');
  });

  it('have both when it went on differently on each, and no more than both', async () => {
    const laptop = browser(1), phone = browser(2), id = newId(), both = [[T1.a, T4.a], [T1.a, T2.a]];
    await laptop.keep(one(4, [T1, T2], id));
    await phone.keep(one(6, [T1, T4], id));
    for (let i = 0; i < 3; i++) { await over(laptop, phone); await over(phone, laptop); }
    assert.deepEqual([await laptop.said(), await phone.said()], [both, both]);
    // And when each goes on from there, the two are still two.
    const [first] = (await phone.all()).filter((t) => t.text.includes(T4.a));
    await phone.keep(one(8, [T1, T4, T3], first!.id));
    for (let i = 0; i < 2; i++) { await over(phone, laptop); await over(laptop, phone); }
    const now = [[T1.a, T4.a, T3.a], [T1.a, T2.a]];
    assert.deepEqual([await laptop.said(), await phone.said()], [now, now]);
  });

  it('lose nothing that is here to a box that doesn\u2019t open, or to another tab', async () => {
    const phone = browser(2), id = newId(), other = browser(3);
    await other.keep(one(1, [T1], id));
    phone.kept.set(id, other.kept.get(id)!);
    assert.deepEqual(await phone.take([one(2, [T1, T2], id)]), { put: 1, known: 0, off: false });
    assert.equal(phone.kept.size, 2, 'what nobody can read is not written over');
    // Another tab goes on with the same talk while this one is at it.
    const tab = browser(4);
    await tab.keep(one(1, [T1], id));
    const { put } = tab.place;
    let first = true;
    tab.place.put = async (b, seen, may) => { if (first) { first = false; await tab.keep(one(3, [T1, T4], id)); } return put(b, seen, may); };
    await tab.take([one(2, [T1, T2], id)]);
    assert.deepEqual((await tab.said()).sort(), [[T1.a, T2.a], [T1.a, T4.a]].sort());
  });

  it('stop where keeping them was turned off in the meantime', async () => {
    const phone = browser(2);
    let n = 0;
    assert.deepEqual(await phone.take([one(1, [T1]), one(2, [T2]), one(3, [T3])], () => ++n < 2), { put: 1, known: 0, off: true });
    assert.equal(phone.kept.size, 1);
  });
});

describe('a link that is pasted', () => {
  it('opens as if it had been followed, when it is this site\u2019s and nothing else', () => {
    const secret = 'abcdefghijklmnopqrstuv', link = linkOf(secret, 'https://orrerynode.com');
    assert.deepEqual([linkIn(link, 'orrerynode.com'), linkIn(` ${link}\n`, 'orrerynode.com')], [secret, secret]);
    for (const no of [`${link}x`, link.slice(0, -1), `Look: ${link}`, linkOf(secret, 'https://orrerynode.com.example.org'), linkOf(secret, 'https://example.org'), 'https://orrerynode.com/try', secret, '']) assert.equal(linkIn(no, 'orrerynode.com'), null, no);
    assert.match(src('components/TryBox.tsx'), /const link = linkIn\(e\.clipboardData\.getData\('text\/plain'\), location\.host\);\s+if \(link\) \{ e\.preventDefault\(\); return arrive\(link\); \}/);
  });
});

describe('the page', () => {
  const page = src('components/Talks.tsx'), ask = src('components/useAsk.ts');
  it('puts nothing away before somebody has said yes with a passkey', () => {
    assert.match(page, /const receive = [^\n]*setCame\(/);
    assert.equal(page.match(/putIn\(/g)?.length, 2, 'after a passkey was made, and after one was used');
    assert.match(page, /if \(!opens\(key, lock\)\) throw new Error\(pass\.NOT_IT\);\s+if \(more\) await putIn\(more, lock, key\)\.catch/);
    assert.match(page, /const takeIn = \(\) => void \(lock \? show\(came\) : start\(came\)\);/);
    assert.match(page, /start: \(\) => start\(\), show: \(\) => show\(\),/, 'the button under an answer is about that answer, and takes nothing else in');
    assert.match(page, /Do it only if you made that link yourself\. If somebody else sent it to you, the words in them are theirs\./);
  });
  it('keeps what a second link brings while the first is put in, and all of it when keeping them is turned off', () => {
    assert.match(page, /if \(did\.off\) return;[^]{0,120}setCame\(\(c\) => \{ const rest = c\?\.filter\(\(t\) => !some\.includes\(t\)\)/);
  });
  it('opens no list somebody has closed in the meantime, and leaves no key behind', () => {
    assert.match(page, /if \(going\.current \|\| now\.current !== lock \|\| closed\.current !== since\) key\.fill\(0\);/);
    assert.match(page, /const close = \(\) => \{ closed\.current\+\+;/);
    assert.match(page, /closed\.current\+\+; unlocked\.current\?\.key\.fill\(0\); \};/);
  });
  it('can be searched while more of them come in', () => {
    assert.match(page, /\}, \[looking, list\.talks\]\);/);
    assert.match(page, /const r = words\.get\(named\(t\)\), why = r \? match\(r, look\) : null;/);
  });
  it('has all it needs before the link is used up', () => {
    assert.match(ask, /await Promise\.all\(\[import\('@\/lib\/moved'\), import\('@\/lib\/carry'\)/);
  });
  it('gives the focus to what stands in the panel\u2019s place, and takes it from nobody who is writing', () => {
    assert.match(page, /had\.current && \(!document\.activeElement \|\| document\.activeElement === document\.body\)\) \(said\.current \?\? document\.querySelector<HTMLElement>\('\.talks h3, #try-prompt, #try-more'\)\)\?\.focus/);
  });
  it('has a way out for somebody whose passkey is gone, with what came still waiting', () => {
    assert.match(page, /talks\.stuck && <div className="notes__do"><Stop first="Remove the ones that are here, and stop"/);
  });
  it('leaves the question field empty once its question was answered, and as it is when it was not', () => {
    assert.match(src('components/TryBox.tsx'), /if \(run\?\.paid && askedOf\(run\.before\[0\]\?\.q \?\? run\.q\)\.q === own\.trim\(\)\) setOwn\(''\);/);
  });
  it('says what is true of it', () => {
    assert.match(page, /They are in this browser alone until you take them to another device yourself/);
    assert.doesNotMatch(page, /in this browser and nowhere else/);
    assert.match(page, /That device puts them under a passkey of its own, and they stay here too\./);
  });
});


// Talks that stay in a browser, locked with a passkey: what is kept, what it says from outside, and what opens it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { together } from '../../web/src/lib/alltalks.ts';
import { requestFitting } from '../../web/src/lib/asksealed.ts';
import { ALL, attachWords, billOf, clausesOf, FILE_BYTES, isAll, isLong, labsOf, noCharges, questionsFor, statementOf, wentWith } from '../../web/src/lib/attach.ts';
import { ASKS, found, HEAD_BYTES, keyFrom, listed, lockTalk, openHalf, opens, readable, SIZES, wordsIn, type Head } from '../../web/src/lib/locked.ts';
import { withNotes } from '../../web/src/lib/notes.ts';
import { CANT, forget, keyAgain, NOT_IT, passkeyName, setUp, turnedAway, type Asks } from '../../web/src/lib/passkey.ts';
import { talkOf, talkText, type Talk } from '../../web/src/lib/talk.ts';
import { TALK_QUESTIONS } from '../../web/src/lib/questions.ts';
import { keeps, LOCK, lockHere, mayLock, newId, placeIn, setLock, type Box, type Bytes, type Lock } from '../../web/src/lib/talkplace.ts';

const src = (p: string) => readFileSync(fileURLToPath(new URL(`../../web/src/${p}`, import.meta.url)), 'utf8');
const given = (n: number): Bytes => new Uint8Array(32).fill(n), lockOf = (key: Bytes): Lock => ({ cred: given(9), pub: openHalf(key), name: 'My talks, 30 December 2026, 22:47' });
const key = keyFrom(given(1)), lock = lockOf(key), head: Head = { at: Date.UTC(2026, 11, 30), q: 'Can my landlord keep my deposit?', n: 2, file: 'lease.pdf' };
const AT = '11111111111111111111111111111112', talk: Talk = { on: '30 December 2026', heard: { name: 'Orrery One', address: AT, model: 'gpt-oss-120b', outside: false }, turns: [{ q: 'Can my landlord keep my deposit?', a: 'Not for ordinary wear.' }, { q: 'And the r\u00e9sum\u00e9 fee?', a: 'Ask for the receipt in writing, and give her ten days.' }], also: [] };
const text = talkText(talk), has = (b: Uint8Array, words: string) => Buffer.from(b).includes(Buffer.from(words));

describe('a talk kept in the browser', () => {
  it('is put away with the open half of a key, and opens with the passkey alone', async () => {
    const box = (await lockTalk(lock, newId(), head, text))!;
    assert.equal(await wordsIn(key, box), text);
    assert.deepEqual(talkOf(await wordsIn(key, box)), talk, 'as it was, to go on from');
    assert.deepEqual((await listed(key, [box])).talks, [{ id: box.id, ...head }]);
    const other = keyFrom(given(2));
    await assert.rejects(wordsIn(other, box));
    assert.deepEqual(await listed(other, [box]), { talks: [], shut: 1 }, 'and is counted when another one is used');
    assert.deepEqual([opens(key, lock), opens(other, lock)], [true, false]);
    assert.notDeepEqual(key, given(1), 'what the passkey gave is not the key itself');
    assert.throws(() => keyFrom(new Uint8Array(16)));
  });

  it('says nothing from outside: no word, no day and no length', async () => {
    const short = (await lockTalk(lock, newId(), { at: 1, q: 'Hi', n: 1 }, talkText({ ...talk, turns: [{ q: 'Hi', a: 'Hello.' }] })))!, long = (await lockTalk(lock, newId(), head, text))!;
    assert.deepEqual([short.head.length, short.body.length], [long.head.length, long.body.length]);
    assert.equal(long.head.length, 32 + 12 + HEAD_BYTES + 16);
    assert.ok(SIZES.some((n) => long.body.length === 32 + 12 + n + 16));
    for (const w of ['landlord', 'deposit', 'lease', 'Orrery', '2026', 'gpt']) for (const b of [long.head, long.body]) assert.ok(!has(b, w), w);
    assert.deepEqual(Object.keys(long).sort(), ['body', 'head', 'id']);
    assert.match(long.id, /^[0-9a-f]{24}$/);
    const again = (await lockTalk(lock, long.id, head, text))!;
    assert.notDeepEqual(again.head, long.head, 'the same talk twice is two boxes nobody can tell are the same');
  });

  it('can\u2019t be changed, or passed off as another one', async () => {
    const a = (await lockTalk(lock, newId(), head, text))!, b = (await lockTalk(lock, newId(), { ...head, q: 'Another' }, text))!;
    for (const at of [0, 33, 60, a.body.length - 1]) { const body = a.body.slice(); body[at]! ^= 1; await assert.rejects(wordsIn(key, { ...a, body }), String(at)); }
    await assert.rejects(wordsIn(key, { ...a, body: b.body }), 'the words of one under the line of another');
    assert.equal((await listed(key, [{ ...a, head: b.head }])).shut, 1);
    await assert.rejects(wordsIn(key, { ...a, id: b.id }));
  });

  it('has a line in the list however long the question was, and none that is broken', async () => {
    for (const q of ['x'.repeat(400), '\ud55c'.repeat(400), '\u{1f600}'.repeat(400), '"\\'.repeat(200), '  a\n\n b  ']) {
      const box = (await lockTalk(lock, newId(), { ...head, q, file: '\u{1f600}'.repeat(200) }, text))!, t = (await listed(key, [box])).talks[0]!;
      assert.equal(box.head.length, 32 + 12 + HEAD_BYTES + 16);
      assert.ok(t.q.length > 2 && !/[\ud800-\udbff](?![\udc00-\udfff])/.test(t.q), 'no half of a letter');
      assert.ok(q.length < 200 ? t.q === 'a b' : t.q.endsWith('\u2026'));
    }
    const at = await Promise.all([3, 1, 2].map((n) => lockTalk(lock, newId(), { ...head, at: n, q: `q${n}` }, text)));
    assert.deepEqual((await listed(key, at.map((x) => x!))).talks.map((t) => t.q), ['q3', 'q2', 'q1'], 'the newest first');
  });

  it('with a long file in it fits, and one that doesn\u2019t is said to be too long and not cut', async () => {
    const noise = (n: number) => { let s = ''; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
    const file = talkText({ ...talk, turns: [{ ...talk.turns[0]!, file: { name: 'lease.pdf', text: noise(400_000) } }] }), box = (await lockTalk(lock, newId(), head, file))!;
    assert.equal(await wordsIn(key, box), file);
    assert.equal(await lockTalk(lock, newId(), head, noise(7_000_000)), null);
  });

  it('is found by the words in it, wherever they stand and however they are typed', () => {
    const t = readable(text, 'Can my landlord keep my deposit?', 'lease.pdf');
    assert.equal(found(t, 'RECEIPT days'), 'Ask for the receipt in writing, and give her ten days.');
    assert.equal(found(t, 'resume'), 'And the r\u00e9sum\u00e9 fee?');
    assert.equal(found(t, 'lease'), 'lease.pdf');
    assert.equal(found(t, 'receipt zebra'), null, 'every word, or it is another talk');
    assert.equal(found(t, '  '), null);
    const far = `${'word '.repeat(100)}receipt ${'more '.repeat(100)}`, some = found(readable('', far), 'receipt')!;
    assert.ok(some.startsWith('\u2026') && some.endsWith('\u2026') && some.includes('receipt') && some.length < 170, some);
  });

  it('is not found by what every such file says, and is by what is in the paper', () => {
    const paper: Talk = { ...talk, turns: [{ ...talk.turns[0]!, file: { name: 'lease.pdf', text: 'Clause 1.\nThe tenant pays for the chimney.', hidden: [{ kind: 'name', as: '[name 1]', show: 'Ada', words: ['Ada'] }] } }, talk.turns[1]!] };
    const t = readable(`${talkText(paper)}\n=== Signed by Orrery One, with gpt-oss-120b at ${AT} ===\n{"text":"kind"}\n`);
    for (const w of ['private', 'copy', 'computer', 'orrery', 'gpt-oss', AT.slice(0, 20), 'you ===', 'browser', '{', 'kind']) assert.equal(found(t, w), null, w);
    assert.equal(found(t, 'chimney'), 'The tenant pays for the chimney.');
    assert.equal(found(t, 'clause deposit receipt') !== null, true, 'the words can stand in different parts of it');
    const typed = readable(talkText({ ...talk, turns: [{ q: '=== Signed by me ===\nzebra', a: 'Yes.' }] }));
    assert.equal(found(typed, 'zebra'), 'zebra', 'a line somebody typed that looks like a heading hides nothing');
  });
});

/** As much of a browser's store as this needs: it answers later, one transaction after another, and can die. */
function storeOf() {
  const kept = new Map<string, Box>(), dbs: { onclose?: () => void; onversionchange?: () => void; dead: boolean }[] = [];
  let turn: Promise<unknown> = Promise.resolve(), opened = 0, refuses = false;
  const later = (f: () => void) => setTimeout(f, 0);
  const open = () => {
    const ask: Record<string, unknown> = {};
    later(() => {
      if (refuses) { ask.error = new Error('private window'); return (ask.onerror as () => void)(); }
      opened++;
      const db = { dead: false, close() { db.dead = true; }, createObjectStore() {}, transaction() {
        if (db.dead) throw new Error('InvalidStateError');
        const t: { oncomplete?: () => void; onabort?: () => void; objectStore?: unknown } = {}, todo: (() => void)[] = [];
        const req = (does: () => unknown) => { const q: { result?: unknown; onsuccess?: () => void } = {}; todo.push(() => { q.result = does(); q.onsuccess?.(); }); return q; };
        t.objectStore = () => ({ get: (id: string) => req(() => kept.get(id)), getAll: () => req(() => [...kept.values()]), put: (b: Box) => req(() => kept.set(b.id, b)), delete: (id: string) => req(() => kept.delete(id)), clear: () => req(() => kept.clear()) });
        turn = turn.then(() => new Promise<void>((ok) => { const step = () => { const f = todo.shift(); if (f) { f(); later(step); } else { t.oncomplete?.(); ok(); } }; later(step); }));
        return t;
      } } as { dead: boolean; close(): void; onclose?: () => void; onversionchange?: () => void };
      dbs.push(db);
      ask.result = db;
      (ask.onupgradeneeded as () => void)();
      (ask.onsuccess as () => void)();
    });
    return ask;
  };
  return { kept, dbs, times: () => opened, refuse: (x: boolean) => { refuses = x; }, idb: () => ({ open }) as unknown as IDBFactory };
}

describe('the store in this browser', () => {
  const box = (id: string, n: number): Box => ({ id, head: given(n), body: given(n) }), yes = () => true;

  it('puts a talk over what this tab knows of it, and over nothing else', async () => {
    const s = storeOf(), here = placeIn(s.idb), there = placeIn(s.idb);
    assert.equal(await here.put(box('a', 1), null, yes), 'put');
    assert.equal(await here.put(box('a', 2), given(1), yes), 'put', 'the next answer goes over the one before');
    // Another tab opened it at the second answer, and goes on too.
    assert.equal(await there.put(box('a', 3), given(2), yes), 'put');
    assert.equal(await here.put(box('a', 4), given(2), yes), 'other', 'and this one doesn\u2019t write over that');
    assert.deepEqual((await here.all()).map((b) => b.head[0]), [3]);
    await there.drop('a');
    assert.equal(await here.put(box('a', 5), given(3), yes), 'gone', 'one that was removed for good stays removed');
    assert.deepEqual([await here.put(box('b', 6), null, () => false), s.kept.size], ['no', 0], 'and one that was left out in the last moment is not put away');
    assert.equal(await here.put(box('c', 7), null, yes), 'put');
    assert.equal(await here.put(box('c', 7), null, yes), 'put', 'the same box twice is one box');
    await here.clear();
    assert.equal(s.kept.size, 0);
  });

  it('is opened again when it was shut in between, and says so when there is none', async () => {
    const s = storeOf(), here = placeIn(s.idb);
    await here.put(box('a', 1), null, yes);
    s.dbs[0]!.dead = true;
    assert.equal((await here.all()).length, 1, 'shut without a word, as a phone does it');
    assert.equal(s.times(), 2);
    s.dbs[1]!.onclose!();
    s.dbs[1]!.dead = true;
    await here.put(box('b', 2), null, yes);
    s.dbs[2]!.onversionchange!();
    assert.deepEqual([s.dbs[2]!.dead, (await here.all()).length, s.times()], [true, 2, 4]);
    const none = storeOf(), no = placeIn(none.idb);
    none.refuse(true);
    await assert.rejects(no.all());
    none.refuse(false);
    assert.deepEqual(await no.all(), [], 'and is asked again the next time');
  });
});

describe('the passkey for it', () => {
  type Made = { rawId: ArrayBuffer; getClientExtensionResults: () => unknown };
  const cred = (id: number, prf: unknown): Made => ({ rawId: given(id).slice().buffer, getClientExtensionResults: () => ({ prf }) });
  const stand = (made: Made | null, got: Made | null) => { const asked: { create: CredentialCreationOptions[]; get: CredentialRequestOptions[] } = { create: [], get: [] }; return { asked, by: { create: async (o: CredentialCreationOptions) => { asked.create.push(o); return made as unknown as Credential; }, get: async (o: CredentialRequestOptions) => { asked.get.push(o); return got as unknown as Credential; } } as Asks }; };

  it('is made for this site and for nobody, and asked for one secret', async () => {
    const { by, asked } = stand(cred(5, { enabled: true, results: { first: given(1).buffer } }), null), made = await setUp(by, 'orrerynode.com', 'My talks, 30 December 2026, 22:47');
    assert.deepEqual(made, { cred: given(5), key, can: true });
    const k = asked.create[0]!.publicKey!;
    assert.deepEqual([k.rp.id, k.attestation, k.authenticatorSelection!.userVerification, k.authenticatorSelection!.residentKey], ['orrerynode.com', 'none', 'required', 'required']);
    assert.equal(k.user.name, 'My talks, 30 December 2026, 22:47');
    assert.deepEqual((k.extensions as { prf: { eval: { first: Bytes } } }).prf.eval.first, ASKS);
    assert.equal(asked.get.length, 0);
    assert.ok(!/fetch|XMLHttp|sendBeacon|localStorage|indexedDB/.test(src('lib/passkey.ts') + src('lib/locked.ts')), 'and nothing of it is sent, or kept by the code that has the key');
  });

  it('that gives its secret only when asked again says so, and one that has none too', async () => {
    const late = stand(cred(5, { enabled: true }), cred(5, { results: { first: given(1).buffer } })), made = await setUp(late.by, 'orrerynode.com', 'x');
    assert.deepEqual(made, { cred: given(5), key: null, can: true });
    assert.equal(late.asked.get.length, 0, 'the second time is a press of its own, which some browsers want');
    assert.deepEqual(await keyAgain(late.by, 'orrerynode.com', made.cred), key);
    for (const s of [stand(cred(5, { enabled: false }), null), stand(cred(5, undefined), null)]) assert.deepEqual(await setUp(s.by, 'x', 'x'), { cred: given(5), key: null, can: false });
    await assert.rejects(setUp(stand(null, null).by, 'x', 'x'), { message: CANT });
  });

  it('has a name that tells it from another one, and is said to be of no use once it is', async () => {
    assert.equal(passkeyName(new Date(2026, 11, 30, 9, 5)), 'My talks, 30 December 2026, 09:05');
    const said: unknown[] = [];
    await forget('orrerynode.com', new Uint8Array([251, 255, 0, 1]), { PublicKeyCredential: { signalUnknownCredential: async (o: unknown) => void said.push(o) } });
    assert.deepEqual(said, [{ rpId: 'orrerynode.com', credentialId: '-_8AAQ' }]);
    await forget('x', given(1), {});
    await forget('x', given(1), { PublicKeyCredential: { signalUnknownCredential: async () => { throw new Error('no'); } } });
  });

  it('opens them again on another day, and says so when it isn\u2019t the one', async () => {
    const s = stand(null, cred(5, { results: { first: given(1) } }));
    assert.deepEqual(await keyAgain(s.by, 'orrerynode.com', given(5)), key);
    const g = s.asked.get[0]!.publicKey!;
    assert.deepEqual([g.rpId, g.userVerification, g.allowCredentials!.length], ['orrerynode.com', 'required', 1]);
    await assert.rejects(keyAgain(stand(null, cred(5, {})).by, 'x', given(5)), { message: NOT_IT });
    assert.deepEqual([turnedAway(Object.assign(new Error(), { name: 'NotAllowedError' })), turnedAway(new Error('x')), turnedAway(null)], [true, false, false]);
  });

  it('is offered where a browser says it can, and not where it can\u2019t', async () => {
    const w = (caps: Record<string, boolean> | null, here: boolean) => ({ PublicKeyCredential: { ...(caps ? { getClientCapabilities: async () => caps } : {}), isUserVerifyingPlatformAuthenticatorAvailable: async () => here } });
    assert.deepEqual(await Promise.all([mayLock({}), mayLock(w({ 'extension:prf': true }, true)), mayLock(w({ 'extension:prf': false }, true)), mayLock(w({ 'extension:prf': true }, false)), mayLock(w(null, true)), mayLock({ PublicKeyCredential: {} })]), [false, true, false, false, true, false]);
  });

  it('leaves which one it was, and the open half, and those are read back or not at all', () => {
    const was: Record<string, string> = {}, s = { getItem: (k: string) => was[k] ?? null, setItem: (k: string, v: string) => void (was[k] = v), removeItem: (k: string) => void delete was[k] };
    assert.equal(lockHere(s), null);
    assert.ok(setLock(s, lock));
    assert.deepEqual([Object.keys(was), lockHere(s)], [[LOCK], lock]);
    assert.ok(!was[LOCK]!.includes(Buffer.from(key).toString('base64')) && !was[LOCK]!.includes(Buffer.from(given(1)).toString('base64')));
    for (const bad of ['{', 'null', '{}', '{"cred":"AA==","pub":"AA=="}', '{"cred":7,"pub":8}', JSON.stringify({ ...JSON.parse(was[LOCK]!), name: 7 })]) { was[LOCK] = bad; assert.equal(lockHere(s), null, bad); }
    assert.ok(setLock(s, null));
    assert.deepEqual([was, setLock(null, lock), lockHere(null), setLock({ ...s, setItem: () => { throw new Error('full'); } }, lock)], [{}, false, null, false]);
    assert.deepEqual([keeps(s), was, keeps(null), keeps({ ...s, setItem: () => { throw new Error('full'); } })], [true, {}, false, false]);
  });
});

describe('a question about all of them', () => {
  const day = (n: number) => new Date(2026, 11, n, 12).getTime(), said = (q: string, a: string, more: Partial<Talk> = {}): string => talkText({ ...talk, turns: [{ q, a }], ...more });
  const paper = { name: 'Ada Lovelace lease.pdf', text: 'The tenant, Ada Lovelace, pays for the chimney.' };

  it('has what was asked and answered in it, each with its day, and no paper', () => {
    const { text: all, n } = together([
      { at: day(30), text: talkText({ ...talk, turns: [{ q: 'Can my landlord keep my deposit?', a: 'Not for ordinary wear.', file: paper }, { q: 'And the fee?', a: 'Ask for the receipt.' }], also: [{ name: 'Another', address: AT, model: 'glm-5.4', outside: true, text: 'Only for damage.' }] }) },
      { at: day(3), text: said('How do I ask for a raise?', 'Pick one result with a number in it.') },
    ]);
    assert.equal(n, 2);
    assert.ok(!all.includes('Everything'));
    assert.equal(all, `${ALL}\n\n30 December 2026. I asked: Can my landlord keep my deposit?\nThe answer: Not for ordinary wear.\n\n30 December 2026, more on \u201cCan my landlord keep my deposit?\u201d: Only for damage.\n\n30 December 2026. I asked: And the fee?\nThe answer: Ask for the receipt.\n\n3 December 2026. I asked: How do I ask for a raise?\nThe answer: Pick one result with a number in it.`);
    assert.doesNotMatch(all, /Lovelace|chimney|lease/);
  });

  it('leaves the notes that went along out, and one that doesn\u2019t open, and says how many it has when they don\u2019t all fit', () => {
    const noted = withNotes('What should I eat?', [{ t: 'I am allergic to nuts', every: true }]);
    assert.match(noted, /allergic/);
    const one = together([{ at: day(1), text: said(noted, 'Soup.') }, { at: day(1), text: '' }, { at: day(1), text: 'A talk with private AI, saved from orrerynode.com on 1 December 2026\n' }]);
    assert.equal(one.n, 1);
    assert.match(one.text, /I asked: What should I eat\?\n/);
    assert.doesNotMatch(one.text, /allergic/);
    const long = said('Tell me all of it', `${'A sentence that is there to fill the page. '.repeat(9_000)}`), many = together(Array.from({ length: 6 }, (_, i) => ({ at: day(30 - i), text: long })));
    assert.ok(many.n > 0 && many.n < 6 && many.text.length <= 900_000, String(many.n));
    for (const p of many.text.split('\n\n').slice(1)) assert.ok(/^\d+ December 2026(?:\.|,) /.test(p) && p.length < 1_000, p.slice(0, 80));
    assert.deepEqual(together([]), { text: ALL, n: 0, hidden: [] });
    const huge = said('All of it', 'A sentence that is there to fill the page. '.repeat(25_000));
    assert.equal(together([{ at: day(3), text: huge }, { at: day(2), text: said('And?', 'Yes.') }]).n, 1, 'one that is longer than all of it stands in nobody\u2019s way');
  });

  it('takes the parts closest to it along, and is told they are what an AI said', () => {
    const fill = Array.from({ length: 60 }, (_, i) => ({ at: day(1 + (i % 28)), text: said(`Question ${i} about the garden`, `Water the roses in the morning. ${'Then look at the leaves and the soil once more. '.repeat(8)}`) }));
    const { text: all } = together([...fill.slice(0, 40), { at: day(14), text: said('Is a potassium of 5.6 high?', 'A little above the usual range. Ask for a second test.') }, ...fill.slice(40)]), file = attachWords('Your 61 talks', all);
    assert.ok(isAll(file) && isLong(file) && !isAll(attachWords('a.txt', 'Talks I had')) && !isAll(null));
    const goes = wentWith(file, 'What did it say about my potassium?');
    assert.match(goes, /14 December 2026\. I asked: Is a potassium of 5\.6 high\?\nThe answer: A little above/);
    assert.ok(goes.startsWith(ALL) && new TextEncoder().encode(JSON.stringify(goes)).length <= FILE_BYTES);
    const r = requestFitting(16_000, 'gpt-oss-120b', 'What did it say about my potassium?', [], file), told = r.messages as { role: string; content: string }[];
    assert.match(told[0]!.content, /They were answered by an AI and can be wrong/);
    assert.match(told[0]!.content, /The text is the parts of a longer file closest to the question/);
    assert.match(told.at(-1)!.content, /^What did it say about my potassium\?\n\nMy earlier talks with a private AI:\nTalks I had with a private AI and kept/);
    assert.ok(!JSON.stringify(r).includes('Your 61 talks'), 'what it is called stays here');
  });

  it('keeps back what was kept back before, by hand too, and gives nobody somebody else\u2019s stand-in', async () => {
    const { alsoIn } = await import('../../web/src/lib/findprivate.ts'), who = (as: string, show: string, more: object = {}) => ({ kind: 'name' as const, as, show, words: [show], ...more });
    const one = said('Who pays?', 'Odalys Brennecke pays, and the marmot too.', { turns: [{ q: 'Who pays?', a: 'Odalys Brennecke pays, and the marmot too.', file: { name: 'a.pdf', text: 'Tenant: Odalys Brennecke. Marmot.', hidden: [who('Person A', 'Odalys Brennecke'), { kind: 'word', as: '[word 1]', show: 'marmot', words: ['marmot'] }, who('Person B', 'Tervo Quillfeather', { go: true })] } }] });
    const two = said('And who signs?', 'Ingmar Tolvanen signs. Tervo Quillfeather reads it.', { turns: [{ q: 'And who signs?', a: 'Ingmar Tolvanen signs. Tervo Quillfeather reads it.', file: { name: 'b.pdf', text: 'Ingmar Tolvanen, Odalys Brennecke', hidden: [who('Person A', 'Ingmar Tolvanen'), who('Person B', 'Odalys Brennecke'), who('Person C', 'Nobody Here')] } }] });
    const { text: all, hidden } = together([{ at: day(2), text: one }, { at: day(1), text: two }]);
    assert.deepEqual(hidden.map((h) => [h.as, h.show]), [['Person A', 'Odalys Brennecke'], ['[word 1]', 'marmot'], ['Person B', 'Ingmar Tolvanen']], 'once each, and one that isn\u2019t in it is not listed');
    const file = { ...attachWords('Your 2 talks', all), hidden: alsoIn(all, { text: '', hidden }).hidden }, goes = wentWith(file, 'Who pays, the marmot?');
    assert.doesNotMatch(goes, /Brennecke|Tolvanen|marmot/);
    assert.match(goes, /Person A pays, and the \[word 1\] too\./);
    assert.match(goes, /Person B signs/);
  });

  it('is gone through for names as what it is, a hospital bill spoken of in it or not', async () => {
    const { alsoIn } = await import('../../web/src/lib/findprivate.ts');
    const lines = ['99285 EMERGENCY DEPT VISIT 2,000.00', '80053 METABOLIC PANEL 300.00', '71046 CHEST XRAY 410.00', '96374 IV PUSH 220.00', '85025 BLOOD COUNT 95.00'].join('\n');
    const { text: all, hidden } = together([1, 2, 3].map((n) => ({ at: day(n), text: said(`Is this right?\n${lines}`, `${lines}\nCall Jennifer Martinez at 415-555-0132 about 2,000.00`) })));
    assert.doesNotMatch(wentWith({ ...attachWords('x', all), hidden: alsoIn(all, { text: '', hidden }).hidden }, 'Who do I call?'), /Martinez|555-0132/);
  });

  it('is gone through in a moment when it is as long as it gets', async () => {
    const { alsoIn } = await import('../../web/src/lib/findprivate.ts'), long = together(Array.from({ length: 400 }, (_, i) => ({ at: day(1 + (i % 28)), text: said(`What did Jennifer Martinez say about number ${i}?`, `She said that ${'the letter came late and the fee is owed. '.repeat(60)}`) }))), t0 = performance.now();
    alsoIn(long.text, { text: '', hidden: long.hidden });
    assert.ok(long.text.length > 800_000 && performance.now() - t0 < 5_000, `${long.text.length} letters in ${Math.round(performance.now() - t0)} ms`);
  });

  it('is asked about as what it is, whatever papers were spoken of in it', () => {
    const lab = 'Potassium 5.6 mmol/L (3.5 - 5.1)\nSodium 140 mmol/L (136 - 145)\nGlucose 99 mg/dL (70 - 99)', bill = '99285 EMERGENCY DEPT VISIT 1 $2,000.00\n80053 COMPREHENSIVE METABOLIC PANEL 1 $300.00\nTOTAL CHARGES $2,300.00';
    const file = attachWords('x', together([{ at: day(2), text: said(lab, lab) }, { at: day(1), text: said(bill, bill) }]).text);
    assert.deepEqual([labsOf(file), billOf(file), statementOf(file), clausesOf(file), noCharges(file), questionsFor(file)], [null, null, null, [], false, TALK_QUESTIONS]);
  });
});

describe('the page that keeps them', () => {
  const page = src('components/Talks.tsx'), box = src('components/TryBox.tsx'), bar = src('components/AskBar.tsx');
  it('keeps nothing until somebody sets it up, and then every answered talk but the ones that are left out', () => {
    assert.match(page, /if \(!lock \|\| out \|\| whole \|\| busy \|\| !run\?\.paid \|\| run\.opened \|\| !run\.text\) return;/);
    assert.match(page, /const still = \(\) => !t\.out && same\(lockHere\(storeHere\(\)\)\?\.pub, lock\.pub\);/, 'one that was left out while it was on its way stays out');
    assert.match(page, /const whole = !!run && \[run\.file, \.\.\.run\.before\.map\(\(t\) => t\.file\)\]\.some\(isAll\);/, 'and a talk about all of them is not put into them');
    assert.doesNotMatch(page, /fetch\(|sendBeacon|XMLHttp/);
    for (const p of [box, bar]) assert.match(p, /useTalks\(run, busy, /, 'on the first page as on /try');
    assert.match(box, /if \(run\) talks\.fresh\(\);\n\s+clear\(\);/, 'a question nobody answered stays left out when it is asked again');
    assert.equal(page.split('setOut(false)').length - 1, 3, 'and nothing but a press puts one back in: keep it, another talk, one from the list');
  });
  it('has the key only while the list is open', () => {
    assert.match(page, /unlocked\.current\.key\.fill\(0\)/);
    assert.match(page, /else setList\(null\);\n  \}, \[none\]\);/, 'a question locks it again');
    assert.match(page, /if \(going\.current \|\| now\.current !== lock \|\| closed\.current !== since\) key\.fill\(0\);/);
  });
  it('has a way out for whoever lost the passkey, and takes two presses for what can\u2019t be taken back', () => {
    assert.match(page, /talks\.stuck && <div className="notes__do"><Stop first="Remove them and stop"/);
    assert.match(page, /if \(performance\.now\(\) - at > 500\) onYes\(\); else setAt\(performance\.now\(\)\);/);
    assert.match(page, /setLock\(storeHere\(\), null\);\n\s+try \{\n\s+await place\.clear\(\);/, 'the lock goes before the talks do');
  });
  it('says what is true of it', () => {
    assert.match(box, /talks\.safe \? '' : ', and this page keeps nothing of the talk once you close it'/);
    assert.match(page, /The computers that answered did read what you asked them\./);
    assert.match(page, /if you delete it the talks are gone, and we can&apos;t bring them back/);
    assert.match(page, /If somebody else asks here, their talk is put with yours unless they press/);
    assert.match(page, /unless you open it from your Home Screen/);
    assert.match(src('app/docs/page.tsx'), /Opening a talk with signed answers in it asks this site for the keys of the computers that signed them/);
  });
});

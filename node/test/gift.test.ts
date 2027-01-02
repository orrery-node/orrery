// Answers of a key as a link for somebody else (web/src/lib/gift.ts): what is in the link, what the giver has left, and what
// it is worth to whoever opens it, against the real desk.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { keepList, keepSigned, keyAtHand, listOfKey, spendOne } from '../../web/src/lib/allowance.ts';
import { askSealed } from '../../web/src/lib/asksealed.ts';
import { forgetMade, isGift, MADE, madeHere, makeGift, nameOfGift, takeGift } from '../../web/src/lib/gift.ts';
import { GIFT, GIFTS, giftIn, linkOf } from '../src/giftlink.ts';
import { GIFT_GONE, KeyBook } from '../../web/src/lib/keyask.ts';
import { buy, newKey, type OnSale } from '../../web/src/lib/keybuy.ts';
import { appSite } from './appsite.ts';

const shelf = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const pass = (n: number) => ({ i: Buffer.alloc(32, n).toString('base64'), o: Buffer.alloc(64, 200 - n).toString('base64') });
const some = (n: number, from = 1) => Array.from({ length: n }, (_, k) => pass(from + k));
const O = 'https://orrerynode.com', hashOf = (link: string) => new URL(link).hash;
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');

describe('the link of a gift', () => {
  it('has every number whole, after the # and nowhere else', () => {
    for (const n of GIFTS) {
      const link = linkOf(some(n), O), u = new URL(link);
      assert.deepEqual(giftIn(u.hash), some(n));
      assert.deepEqual([u.origin + u.pathname, u.search, /^#gift=[A-Za-z0-9_-]+$/.test(u.hash)], [`${O}/gift`, '', true]);
      assert.ok(link.length < 2_000, `${n} answers are ${link.length} characters`);
    }
  });
  it('is nothing when a piece is missing, doubled or something else', () => {
    const h = hashOf(linkOf(some(5), O));
    for (const odd of [h.slice(0, -1), `${h}A`, h.replace(/.$/, '!'), GIFT, '#go=AAAAAAAAAAAAAAAAAAAAAA', '', h.slice(1), hashOf(linkOf([pass(1), pass(1)], O)), hashOf(linkOf(some(16), O))]) assert.equal(giftIn(odd), null, odd.slice(0, 24));
  });
});

describe('making one', () => {
  const key = newKey('orrerynode.com', 50).line;
  it('takes the numbers off the key first, and remembers the link', () => {
    const store = shelf();
    keepList(store, key, some(50));
    const m = makeGift(store, key, 5, O, new Date('2027-01-01T00:00:00Z'), () => 0)!, inside = giftIn(hashOf(m.link))!;
    assert.deepEqual([m.answers, m.when, inside.length, listOfKey(store, key)!.length], [5, '2027-01-01T00:00:00.000Z', 5, 45]);
    assert.ok(!listOfKey(store, key)!.some((p) => inside.some((g) => g.i === p.i)));
    assert.ok(!m.link.includes(key.split('-')[2]), 'the key is not in it');
    assert.deepEqual(madeHere(store), [m]);
    // The key pasted here again gets its whole list signed, and what was given away stays given away.
    keepSigned(store, key, some(50));
    assert.equal(listOfKey(store, key)!.length, 45);
    forgetMade(store, m.link);
    assert.deepEqual([madeHere(store), store.m.has(MADE)], [[], false]);
  });
  it('keeps every link that was made here until its owner puts it away', () => {
    const store = shelf();
    keepList(store, key, Array.from({ length: 250 }, (_, k) => ({ i: Buffer.from(String(k).padStart(32, '0')).toString('base64'), o: Buffer.alloc(64, 7).toString('base64') })));
    const all = Array.from({ length: 50 }, () => makeGift(store, key, 5, O)!);
    assert.deepEqual([madeHere(store).length, listOfKey(store, key)!.length, new Set(madeHere(store).map((m) => m.link)).size], [50, 0, 50]);
    assert.ok(madeHere(store).some((m) => m.link === all[0].link), 'the first one too: its answers are on no key any more');
  });
  it('makes none out of a key with fewer left, and reads nothing out of a spoiled list', () => {
    const store = shelf();
    keepList(store, key, some(4));
    assert.equal(makeGift(store, key, 5, O), null);
    assert.deepEqual([listOfKey(store, key)!.length, madeHere(store)], [4, []]);
    for (const bad of ['oops', '{}', '[{"link":1}]', 'null']) { store.m.set(MADE, bad); assert.deepEqual(madeHere(store), []); }
  });
});

describe('opening one', () => {
  it('brings back nothing that was used from here, however often it is opened', () => {
    const store = shelf(), five = some(5), line = nameOfGift(five);
    assert.equal(takeGift(store, five), 5);
    assert.deepEqual([keyAtHand(store), isGift(line)], [{ line, left: 5, total: 5 }, true]);
    spendOne(store, line, five[0]);
    spendOne(store, line, five[1]);
    assert.equal(takeGift(store, five), 3);
    assert.equal(takeGift(null, five), null, 'a browser that writes nothing down');
  });
  it('is no key to make another gift from', () => {
    const store = shelf(), key = newKey('orrerynode.com', 50).line;
    takeGift(store, some(5));
    assert.equal(keyAtHand(store, 'ork'), null);
    keepList(store, key, some(40, 20));
    assert.deepEqual([keyAtHand(store, 'ork')!.line, isGift(keyAtHand(store)!.line)], [key, true]);
  });

  /** A key that was paid for, on the shelf of whoever bought it, and a way to ask for somebody whose free questions are over. */
  const bought = async () => {
    const site = await appSite(), giver = shelf(), key = newKey('orrerynode.com', 50);
    const got = await buy(key, (await (await site.keys()).json()) as OnSale, (_, i) => site.sell(i.body, i.headers['payment-signature'] ?? null), site.wallet(), undefined, site.mint);
    keepSigned(giver, key.line, got.passes);
    const sent: string[] = [];
    const plain = async (_: string, i: { method: string; headers: Record<string, string>; body: string }) => {
      sent.push(i.body);
      const b = JSON.parse(i.body) as { sealed?: unknown; pass?: { paid?: boolean } };
      return !b.sealed ? site.list() : b.pass?.paid ? site.take(b as never) : Response.json({ error: 'Five questions in ten minutes.' }, { status: 429 });
    };
    const ask = async (store: ReturnType<typeof shelf>) => {
      const book = new KeyBook(store, () => 0), words: string[] = [];
      await askSealed('What is a payment channel?', null, (e) => { if (e.t === 'text') words.push(e.d); }, book.through(plain));
      return { said: words.join(''), key: book.answered() };
    };
    return { giver, key, sent, ask, gift: () => giftIn(hashOf(makeGift(giver, key.line, 5, O)!.link))! };
  };

  it('is five answers for a friend who has no key, and the desk that sold them takes each once', async () => {
    const b = await bought(), five = b.gift(), friend = shelf(), other = shelf();
    takeGift(friend, five);
    takeGift(other, five);
    for (let left = 4; left >= 0; left--) assert.deepEqual(await b.ask(friend), { said: 'A payment channel.', key: { line: nameOfGift(five), left, total: 5 } });
    // Somebody else with the same link comes too late, and hears why.
    await assert.rejects(b.ask(other), (e: Error) => e.message === GIFT_GONE);
    assert.equal(keyAtHand(other), null);
    assert.equal(listOfKey(b.giver, b.key.line)!.length, 45);
    assert.ok(!b.sent.some((s) => s.includes(b.key.line.split('-')[2])), 'the site hears nothing of the key');
    assert.deepEqual((await b.ask(b.giver)).key!.left, 44, 'and the key goes on');
  });
  it('can\u2019t stand in the way of somebody\u2019s own key when nothing in it was ever signed', async () => {
    const b = await bought();
    takeGift(b.giver, some(15));
    assert.deepEqual((await b.ask(b.giver)).key, { line: b.key.line, left: 49, total: 50 });
    assert.equal(keyAtHand(b.giver, 'gift'), null);
  });
});

describe('where a gift is met', () => {
  it('is made next to a key, and named for what it is where it is used', () => {
    assert.match(src('components/KeyShop.tsx'), /href="\/gift"/);
    assert.match(src('components/KeyAsk.tsx'), /isGift\(mine\.line\)/);
    assert.match(src('components/TryBox.tsx'), /isGift\(run\.key\.line\)/);
  });
  it('shows a picture and a line of its own in a chat, and so does the page that sells a key', () => {
    for (const f of ['gift', 'key', 'compare', 'agents', 'bill', 'onchain', 'history', 'chat', 'resume', 'burn', 'signed', 'uses', 'secrets', 'heard', 'vpn', 'at-work', 'label', 'leak', 'fingerprint']) {
      const page = src(`app/${f}/page.tsx`), jpg = readFileSync(new URL(`../../web/public/og-${f}.jpg`, import.meta.url)), at = jpg.findIndex((x, i) => x === 0xff && (jpg[i + 1] === 0xc0 || jpg[i + 1] === 0xc2));
      assert.deepEqual([jpg.readUInt16BE(at + 7), jpg.readUInt16BE(at + 5)], [1_280, 670], f);
      assert.ok(page.includes(`openGraph: { title: TITLE, description: ABOUT, images: [{ url: '/og-${f}.jpg', width: 1280, height: 670`) && page.includes(`images: ['/og-${f}.jpg']`), f);
    }
  });
  it('leaves the numbers in the address until they are taken', () => {
    assert.doesNotMatch(src('components/Gift.tsx'), /replaceState/);
    assert.match(src('components/Gift.tsx'), /hashchange/);
  });
});

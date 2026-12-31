// A key on this site's own question pages (web/src/lib/keyask.ts): the free questions go first, then the same sealed box goes
// once more with one number of the key, and a number is only gone when its answer has come. The desk behind it is the real one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { keepList, keepSigned, keyAtHand, LISTS, listOfKey, takeFrom } from '../../web/src/lib/allowance.ts';
import { askSealed, Said } from '../../web/src/lib/asksealed.ts';
import { KeyBook, LARGEST_BOX, MOSTLY_USED, PASSED_OVER } from '../../web/src/lib/keyask.ts';
import { buy, keepKey, newKey, type OnSale } from '../../web/src/lib/keybuy.ts';
import type { LiveEvent } from '../../web/src/lib/live.ts';
import { charsOf, LONG_BYTES, PHOTO_BYTES } from '../../web/src/lib/sealbox.ts';
import { appSite } from './appsite.ts';

const shelf = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const pass = (n: number) => ({ i: Buffer.alloc(32, n).toString('base64'), o: Buffer.alloc(64, n).toString('base64') });
type Init = { method: string; headers: Record<string, string>; body: string };
type Body = { to?: unknown; sealed?: { box: string }; pass?: { i: string; o: string; paid?: boolean } };

/** The site as somebody meets it whose free questions are used up, with the desk that sells its keys behind it. */
async function spent(o: { free?: number; store?: ReturnType<typeof shelf>; key?: boolean; says?: Parameters<typeof appSite>[0] } = {}) {
  const site = await appSite(o.says), store = o.store ?? shelf(), sent: Body[] = [];
  let free = o.free ?? 0;
  const key = newKey('orrerynode.com', 50);
  if (o.key !== false) {
    const got = await buy(key, (await (await site.keys()).json()) as OnSale, (_, i) => site.sell(i.body, i.headers['payment-signature'] ?? null), site.wallet(), undefined, site.mint);
    keepSigned(store, key.line, got.passes);
    keepKey(store, { ...key, paid: true });
  }
  const plain = async (_: string, i: Init) => {
    const b = JSON.parse(i.body) as Body;
    sent.push(b);
    if (!b.sealed) return site.list();
    if (b.pass?.paid) return site.take(b as never);
    if (free-- > 0) return new Response(`${JSON.stringify({ t: 'paid', model: 'x', cost: '0' })}\n`);
    return Response.json({ error: 'Five questions in ten minutes. Try again in 4 minutes.' }, { status: 429 });
  };
  const book = new KeyBook(store, () => 0), events: LiveEvent[] = [];
  return { site, store, sent, key, book, events, plain, ask: (q = 'What is a payment channel?') => askSealed(q, null, (e) => void events.push(e), book.through(plain)), left: () => listOfKey(store, key.line)!.length };
}

describe('a key on the question page', () => {
  it('goes on where the free questions stop, with the very same box, and one answer is off it', async () => {
    const s = await spent();
    await s.ask();
    const [turned, paid] = s.sent.filter((b) => b.sealed);
    assert.equal(turned.pass, undefined);
    assert.deepEqual([paid.sealed, paid.pass!.paid], [turned.sealed, true], 'nothing is sealed again');
    assert.equal(s.events.filter((e) => e.t === 'text').map((e) => (e as { d: string }).d).join(''), 'A payment channel.');
    // The desk says less about an answer than this site's own router, and the page shows either.
    const said = s.events.find((e) => e.t === 'paid') as Record<string, unknown>, node = s.events.find((e) => e.t === 'node') as Record<string, unknown>;
    assert.deepEqual([said.provider, said.sealed, said.channel, said.cost, node.sealed], [{ address: node.address, name: 'Orrery One' }, 'browser', null, '0.0002', 'browser']);
    assert.equal(s.book.using, true);
    assert.equal(s.left(), 50, 'nobody has said yet that the answer came');
    assert.deepEqual(s.book.answered(), { line: s.key.line, left: 49, total: 50 });
    assert.deepEqual([s.left(), s.book.using, s.book.answered()], [49, false, null]);
    // The site got one number and never the key.
    assert.ok(!JSON.stringify(s.sent).includes(s.key.line.split('-')[2]));
  });

  it('leaves the key alone while there are free ones, and does nothing without one', async () => {
    const s = await spent({ free: 1 });
    await s.ask().catch(() => undefined);
    assert.deepEqual([s.sent.filter((b) => b.pass).length, s.book.using, s.left()], [0, false, 50]);
    const none = await spent({ key: false });
    await assert.rejects(none.ask(), (e: Error) => e instanceof Said && e.status === 429 && /Five questions/.test(e.message));
    assert.deepEqual([none.book.held(), none.sent.filter((b) => b.sealed).length], [null, 1]);
    assert.equal(new KeyBook(null).held(), null, 'a box on another website uses nobody\u2019s key');
  });

  it('keeps the number when no answer came', async () => {
    const s = await spent({ says: () => null });
    await assert.rejects(s.ask(), /No computer answered in time/);
    assert.equal(s.left(), 50);
    assert.equal(s.book.using, true);
    await assert.rejects(s.ask());
    assert.deepEqual(s.sent.filter((b) => b.pass).map((b) => b.pass!.i).length, 2);
    assert.equal(new Set(s.sent.filter((b) => b.pass).map((b) => b.pass!.i)).size, 1, 'it was given back, so the same one is good again');
  });

  it('passes over the ones a terminal used, and stops after a few', async () => {
    const s = await spent(), used = listOfKey(s.store, s.key.line)!.slice(0, 3);
    for (const p of used) { assert.equal(await s.site.desk.take(p), true); s.site.desk.answered(p); }
    await s.ask();
    assert.equal(s.sent.filter((b) => b.pass).length, 4);
    assert.equal(s.book.answered()!.left, 46);
    // All of them were used somewhere else: it stops long before the site would think somebody is guessing.
    for (const p of listOfKey(s.store, s.key.line)!) if (await s.site.desk.take(p)) s.site.desk.answered(p);
    s.sent.length = 0;
    await assert.rejects(s.ask(), new RegExp(MOSTLY_USED.slice(0, 30)));
    assert.deepEqual([s.sent.filter((b) => b.pass).length, s.left(), s.book.using], [PASSED_OVER, 46 - PASSED_OVER, false]);
  });

  it('never hands an app a number that a question here used', async () => {
    const s = await spent(), first = listOfKey(s.store, s.key.line)![0];
    await s.ask();
    s.book.answered();
    // The key was forgotten here and pasted again, so its whole list is signed once more.
    const again = await buy(s.key, (await (await s.site.keys()).json()) as OnSale, (_, i) => s.site.sell(i.body, null), null, undefined, s.site.mint);
    keepSigned(s.store, s.key.line, again.passes);
    assert.equal(s.left(), 49);
    const all = takeFrom(s.store, s.key.line, 49);
    assert.ok(all.length === 49 && !all.some((p) => p.i === first.i));
  });

  it('doesn\u2019t put one answer on a photo or a recording, which cost more than that', async () => {
    const s = await spent(), body = JSON.stringify({ sealed: { box: 'A'.repeat(charsOf(PHOTO_BYTES)) } });
    const r = await s.book.through(s.plain)('/api/try', { method: 'POST', headers: {}, body });
    assert.deepEqual([r.status, s.sent.length, s.book.using], [429, 1, false]);
    assert.equal(LARGEST_BOX, charsOf(LONG_BYTES), 'and does on one with a file in it');
  });

  it('finishes one key before the next, and shows none that is empty', () => {
    const store = shelf(), [a, b, c] = [50, 250, 50].map((n) => newKey('orrerynode.com', n).line);
    keepList(store, a, [1, 2, 3].map(pass));
    keepList(store, b, [4, 5].map(pass));
    keepList(store, c, []);
    assert.deepEqual(keyAtHand(store), { line: b, left: 2, total: 250 });
    store.m.set(LISTS, '{"sk-x":[{}],"ork-50-x":"no"}');
    assert.equal(keyAtHand(store), null);
    store.m.set(LISTS, 'oops');
    assert.equal(keyAtHand(store), null);
  });

  it('is offered under a question that was turned away, and stays out of boxes on other websites', () => {
    const at = (f: string) => readFileSync(new URL(`../../web/src/components/${f}`, import.meta.url), 'utf8'), ask = at('useAsk.ts'), box = at('TryBox.tsx');
    assert.match(ask, /if \(!onPage\) store = window\.localStorage;/);
    assert.match(ask, /new KeyBook\(store\)/);
    assert.match(ask, /e\.status === 429 && !onPage && !keys\.current\?\.using\) setDry\(/);
    assert.match(box, /\{dry && keyAsk\}/);
  });
});

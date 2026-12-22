import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { draftConfig } from '../src/provider/init.ts';
import { GONE_LOOKS, Mover, type MoveDeps } from '../src/provider/move.ts';

const NEXT = { name: 'Harbor', url: 'https://harbor.example.org', ms: 40, room: 9 };

/** A node whose way in is `up`, and everything that is done about it. */
const stage = (o: Partial<MoveDeps> = {}) => {
  const did: string[] = [], said: string[] = [];
  const s = { up: true, host: 'first.example.org', did, said };
  const m = new Mover({
    reached: () => s.up,
    host: () => s.host,
    find: async () => (did.push('find'), NEXT),
    moveTo: async (url) => (did.push(`to ${url}`), (s.host = new URL(url).host), (s.up = true)),
    save: (url) => void did.push(`save ${url}`),
    list: async () => (did.push('list'), 'TX'),
    log: (l) => void said.push(l),
    ...o,
  });
  return { ...s, set: (up: boolean) => { s.up = up; }, m, looks: async (n: number) => { for (let i = 0; i < n; i++) await m.look(); } };
};

describe('a node reached through another finds a new one when that one stays away', () => {
  it('leaves a carrier that is back within ten minutes alone, however often it goes', async () => {
    const s = stage();
    for (let i = 0; i < 3; i++) {
      s.set(false);
      await s.looks(GONE_LOOKS - 1);
      s.set(true);
      await s.looks(1);
    }
    assert.deepEqual([s.did, s.said], [[], []]);
  });

  it('after ten minutes looks for another, dials it, remembers it, and then puts the new address in the listing', async () => {
    const s = stage();
    s.set(false);
    await s.looks(GONE_LOOKS);
    assert.deepEqual(s.did, ['find', 'to https://harbor.example.org', 'save https://harbor.example.org', 'list']);
    assert.equal(s.said[0], 'first.example.org has not carried this node for 10 minutes, so no router reaches it. Looking on Solana for another way in');
    assert.equal(s.said[1], 'Harbor carries this node now, in place of first.example.org');
    assert.match(s.said[2], /^its new address is in its listing on Solana: tx TX\. /);
    await s.looks(100);
    assert.equal(s.did.length, 4, 'nothing more is done once it is reached there');
  });

  it('asks again later when nobody takes it, a little less often each time, and says so once a search', async () => {
    let asked = 0;
    const s = stage({ find: async () => (asked++, null) });
    s.set(false);
    await s.looks(GONE_LOOKS);
    assert.equal(asked, 1);
    assert.equal(s.said.at(-1), 'no other node on Solana takes one more right now. Still trying first.example.org, and looking for another again in 10 minutes');
    await s.looks(GONE_LOOKS - 1);
    assert.equal(asked, 1);
    await s.looks(1);
    assert.equal(asked, 2);
    assert.match(s.said.at(-1)!, /again in 20 minutes$/);
    await s.looks(2_000);
    assert.ok(asked >= 9 && asked <= 14, `${asked} searches in about seventeen hours`);
    assert.equal(s.did.length, 0);
    assert.equal(s.said.length, asked + 1);
  });

  it('keeps trying the one it had when the other does not take it, or when the list cannot be read', async () => {
    const no = stage({ moveTo: async () => false });
    no.set(false);
    await no.looks(GONE_LOOKS);
    assert.deepEqual(no.did, ['find']);
    assert.match(no.said.at(-1)!, /^Harbor did not take this node after all\. Still trying first\.example\.org/);
    const dark = stage({ find: async () => { throw new Error('fetch failed\nat somewhere'); } });
    dark.set(false);
    await dark.looks(GONE_LOOKS);
    assert.match(dark.said.at(-1)!, /^the list of nodes could not be read \(fetch failed\)\. Still trying/);
  });

  it('stays where it is when the carrier comes back while the others are asked', async () => {
    const s = stage({ find: async () => (s.set(true), NEXT) });
    s.set(false);
    await s.looks(GONE_LOOKS + 5);
    assert.deepEqual(s.did, []);
  });

  it('tries the listing again until the new address is in it, not at every look', async () => {
    let fails = 2, sent = 0;
    const s = stage({ list: async () => { sent++; if (fails-- > 0) throw new Error('no answer from the RPC'); return 'TX2'; } });
    s.set(false);
    await s.looks(GONE_LOOKS);
    assert.equal(sent, 1);
    assert.equal(s.said.at(-1), 'the new address is not in the listing yet: no answer from the RPC. Trying again in 2 minutes');
    await s.looks(3);
    assert.equal(sent, 1);
    await s.looks(1);
    assert.equal(sent, 2);
    await s.looks(8);
    assert.equal(sent, 3);
    assert.match(s.said.at(-1)!, /tx TX2/);
    await s.looks(200);
    assert.equal(sent, 3);
  });

  it('writes no listing for a node that has none yet: the first one is written with the address of that moment', async () => {
    const s = stage();
    s.m.listed = false;
    s.set(false);
    await s.looks(GONE_LOOKS);
    assert.deepEqual(s.did, ['find', 'to https://harbor.example.org', 'save https://harbor.example.org']);
  });

  it('does not leave a carrier the operator named, says why once, and the settings remember who named it', async () => {
    const s = stage({ fixed: true });
    s.set(false);
    await s.looks(GONE_LOOKS * 4);
    assert.deepEqual(s.did, []);
    assert.equal(s.said.length, 1);
    assert.match(s.said[0], /You named that one, so it is not changed: take "throughFixed" out of provider\.json/);
    const found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:9/v1', models: ['qwen3:8b'] } as Parameters<typeof draftConfig>[0];
    assert.equal(draftConfig(found, { through: 'https://a.example.org', throughFixed: true }).throughFixed, true);
    assert.ok(!('throughFixed' in draftConfig(found, { through: 'https://a.example.org', throughFixed: false })));
    assert.ok(!('throughFixed' in draftConfig(found, { publicUrl: 'https://b.example.org', throughFixed: true })));
  });
});

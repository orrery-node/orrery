import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { faceFacts, faceName, faceWords, isListing, lights, LIGHTS_MOST, LOWEST, nameSize, placeOf, RINGS, shareNode, sharePaid, type Face } from '../../web/src/lib/node-face.ts';
import { genesisRows } from '../../web/src/lib/genesis-rows.ts';
import { ACCOUNT } from '../src/chain/program.ts';

const at = 1_796_300_000;
const face = (more: Partial<Face> = {}): Face => ({ address: '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg', name: 'Porch Node', models: ['qwen3-8b'], redeems: 4, registeredAt: at, place: 3, listed: 3, ...more });
const read = (link: string) => { const u = new URL(link); return { site: u.origin + u.pathname, text: u.searchParams.get('text'), url: u.searchParams.get('url') }; };

describe('a node\u2019s place on Solana\u2019s list', () => {
  it('is the same place the list on /run gives it', () => {
    const seats = [{ address: 'C', registeredAt: 30 }, { address: 'A', registeredAt: 10 }, { address: 'D', registeredAt: 30 }, { address: 'B', registeredAt: 20 }];
    const rows = genesisRows(seats.map((s) => ({ address: s.address, manifest: null, account: { registeredAt: BigInt(s.registeredAt), settled: 0n, active: true } })), null, 0);
    for (const s of seats) assert.deepEqual(placeOf(seats, s), { place: rows.find((r) => r.address === s.address)!.n, listed: 4 });
  });

  it('counts a node that was listed after the list was read', () => {
    assert.deepEqual(placeOf([{ address: 'A', registeredAt: 10 }, { address: 'B', registeredAt: 20 }], { address: 'New', registeredAt: 25 }), { place: 3, listed: 3 });
    assert.deepEqual(placeOf([], { address: 'New', registeredAt: 25 }), { place: 1, listed: 1 });
  });

  it('knows a listing by the program that holds it and by its type, and nothing else by either', () => {
    const data = (b: Uint8Array): [string, string] => [Buffer.concat([b, Buffer.alloc(40, 7)]).toString('base64'), 'base64'];
    assert.equal(isListing({ owner: 'program', data: data(ACCOUNT.Provider) }, 'program', ACCOUNT.Provider), true);
    assert.equal(isListing({ owner: 'program', data: data(ACCOUNT.Channel) }, 'program', ACCOUNT.Provider), false);
    assert.equal(isListing({ owner: 'someone', data: data(ACCOUNT.Provider) }, 'program', ACCOUNT.Provider), false);
    assert.equal(isListing({ owner: 'program', data: ['', 'base64'] }, 'program', ACCOUNT.Provider), false);
    assert.equal(isListing(null, 'program', ACCOUNT.Provider), false);
  });
});

describe('what a link to a node\u2019s page shows', () => {
  it('names the node, its place and what it serves', () => {
    assert.deepEqual(faceWords(face()), {
      title: 'Porch Node: node no. 3 on Orrery',
      description: 'An AI node serving qwen3-8b. It is paid for every answer in USDC on Solana, and the program takes 0%.',
    });
    assert.match(faceWords(face({ models: ['a', 'b', 'c'] })).description, /serving a and 2 more\./);
    assert.match(faceWords(face({ models: [] })).description, /^An AI node anyone can use\./);
    assert.equal(faceName(face({ name: null })), 'Node 8rti\u2026xLpg');
    assert.equal(faceName(face({ name: '  ' })), 'Node 8rti\u2026xLpg');
  });

  it('says how often it was paid, and never shows a node that is new a zero', () => {
    assert.deepEqual(faceFacts(face()), [['Serves', 'qwen3-8b'], ['Paid on Solana', '4 times'], ['Listed', 'Dec 3, 2026'], ['Program fee', '0%']]);
    assert.deepEqual(faceFacts(face({ models: ['qwen3-32b-instruct', 'llama', 'gemma'] }))[0], ['Serves', 'qwen3-32b-instr\u2026 +2']);
    assert.deepEqual(faceFacts(face({ redeems: 1 }))[1], ['Paid on Solana', 'once']);
    assert.deepEqual(faceFacts(face({ redeems: 1234 }))[1], ['Paid on Solana', '1,234 times']);
    const fresh = faceFacts(face({ redeems: 0, models: [] }));
    assert.deepEqual(fresh.map((f) => f[0]), ['Paid in', 'Listed', 'Program fee']);
    assert.ok(fresh.every((f) => f[0] === 'Program fee' || !/^\$?0/.test(f[1])));
  });

  it('keeps every name inside the picture', () => {
    for (let n = 1; n <= 60; n++) {
      const size = nameSize('M'.repeat(n));
      assert.ok(Math.ceil((n * size * 0.86) / 1056) * size * 1.05 <= 160, `${n} letters at ${size}`);
    }
  });

  it('lights one light for each node, this one always in its own seat, none outside the picture or on top of another', () => {
    for (const listed of [1, 2, 3, 12, LIGHTS_MOST, 500]) {
      const all = lights(listed);
      assert.equal(all.length, Math.min(listed, LIGHTS_MOST));
      assert.deepEqual(all.filter((l) => l.me), [lights(1)[0]]);
      for (const [i, l] of all.entries()) {
        assert.ok(Math.hypot(l.x, l.y) <= RINGS[3].rx + 1 && l.y <= LOWEST);
        for (const o of all.slice(i + 1)) assert.ok(Math.hypot(l.x - o.x, l.y - o.y) > l.r + o.r);
      }
    }
  });
});

describe('posting a node', () => {
  it('opens a post with the node\u2019s place, its name and its page', () => {
    assert.deepEqual(read(shareNode(face({ name: 'Bob & Sons #1' }))), {
      site: 'https://x.com/intent/post', text: 'Node no. 3 on @OrreryNode: Bob & Sons #1, serving qwen3-8b.', url: `https://orrerynode.com/address/${face().address}`,
    });
    assert.equal(read(shareNode(face({ models: [] }))).text, 'Node no. 3 on @OrreryNode: Porch Node.');
  });

  it('says what the node has just been paid, and fits in a post', () => {
    const p = read(sharePaid(face().address, '0.000041'));
    assert.equal(p.text, 'My computer answers AI questions on @OrreryNode now. It just earned $0.000041 for one, in USDC on Solana.');
    assert.equal(p.url, `https://orrerynode.com/address/${face().address}`);
    assert.ok(read(shareNode(face({ name: 'N'.repeat(60), models: ['m'.repeat(60), 'x'] }))).text!.length < 250);
  });
});

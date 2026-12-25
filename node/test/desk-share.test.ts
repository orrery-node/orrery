// `orrery desk --charge 0.01 --burn 50`: a share of what answers are paid buys $OREY on the market and burns it.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Keypair, type PublicKey } from '@solana/web3.js';
import { burnOnce, fateOn, loadBook, type Fate } from '../src/burn.ts';
import { startDesk } from '../src/desk/desk.ts';
import { BurnShare, shareOf, SMALLEST_BUY, type Market } from '../src/desk/share.ts';

const room = () => mkdtempSync(join(tmpdir(), 'orrery-share-'));
/** A market that can lose the word of what it sent: `buyLost` and `burnLost` send and then throw, `burnFails` never sends. */
const market = (o: { burnFails?: () => boolean; swapFails?: () => boolean; buyLost?: () => boolean; burnLost?: () => boolean; fate?: Fate } = {}) => {
  const did: string[] = [];
  let n = 0, b = 0;
  const m: Market = {
    swap: async (u, sending) => {
      if (o.swapFails?.()) throw new Error('no route to buy the network token: 503');
      did.push(`buy ${u}`);
      sending?.(`BUY${++n}`, 500 + n);
      if (o.buyLost?.()) throw new Error('fetch failed');
      return { tx: `BUY${n}`, tokens: u * 40n };
    },
    burn: async (t, sending) => {
      if (o.burnFails?.()) throw new Error('fetch failed');
      did.push(`burn ${t}`);
      sending?.(`BURN${++b}`, 900 + b);
      if (o.burnLost?.()) throw new Error('fetch failed');
      return `BURN${b}`;
    },
    ...(o.fate ? { fate: o.fate } : {}),
  };
  return { m, did };
};

describe('the share of a desk that buys $OREY and burns it', () => {
  it('reads a percent as people type it, and refuses what is not one', () => {
    assert.deepEqual([50, 2.5, 0.01, 100].map(shareOf), [5_000, 250, 1, 10_000]);
    for (const wrong of [0, -5, 101, 0.001, 33.333, Number.NaN]) assert.throws(() => shareOf(wrong), /--burn is a percent of what each answer is paid/);
  });

  it('waits until the share is worth its fees, then buys and burns all of it', async () => {
    const { m, did } = market(), said: string[] = [], s = new BurnShare({ dir: room(), bps: 5_000, market: m, log: (l) => said.push(l), now: () => Date.parse('2026-12-25T07:00:00Z') });
    for (let i = 0; i < 19; i++) { s.took(10_000n); await s.work(); }
    assert.deepEqual(did, [], 'nineteen answers of a cent leave nine and a half cents');
    assert.equal(s.state().waiting, '0.095');
    s.took(10_000n);
    await s.work();
    assert.equal(SMALLEST_BUY, 100_000n);
    assert.deepEqual(did, ['buy 100000', 'burn 4000000']);
    assert.deepEqual(s.state(), {
      percent: 50, since: '2026-12-25T07:00:00.000Z', paid: '0.20', spent: '0.10', waiting: '0.00', burned: '4',
      last: [{ at: '2026-12-25T07:00:00.000Z', usd: '0.10', burned: '4', buy: 'BUY1', burn: 'BURN1' }],
    });
    assert.deepEqual(said, ['bought 4 $OREY with $0.10 of what answers were paid, and burned it (buy BUY1, burn BURN1)']);
  });

  it('counts a payment that comes while it buys, and never buys twice for one', async () => {
    const { m, did } = market(), s = new BurnShare({ dir: room(), bps: 10_000, market: m, smallest: 10_000n, log: () => undefined });
    s.took(10_000n);
    s.took(10_000n);
    s.took(10_000n);
    await s.work();
    await s.work();
    assert.equal(did.filter((d) => d.startsWith('buy')).reduce((x, d) => x + Number(d.slice(4)), 0), 30_000);
    assert.equal(s.state().waiting, '0.00');
  });

  it('lets a buy that is on its way finish before the desk stops', async () => {
    const { m, did } = market(), slow: Market = { ...m, swap: async (u) => { await new Promise((go) => setTimeout(go, 30)); return m.swap(u); } }, s = new BurnShare({ dir: room(), bps: 5_000, market: slow, log: () => undefined });
    await s.idle();
    s.took(200_000n);
    await s.idle();
    assert.deepEqual(did, ['buy 100000', 'burn 4000000']);
  });

  it('goes on from its folder after the desk starts again', async () => {
    const dir = room(), { m } = market();
    new BurnShare({ dir, bps: 5_000, market: m, log: () => undefined, now: () => 1_000 }).took(150_000n);
    const { m: next, did } = market(), s = new BurnShare({ dir, bps: 5_000, market: next, log: () => undefined, now: () => 9_000 });
    assert.equal(s.state().paid, '0.15');
    assert.equal(s.state().since, new Date(1_000).toISOString());
    s.took(50_000n);
    await s.work();
    assert.deepEqual(did, ['buy 100000', 'burn 4000000']);
  });

  it('keeps the share for later when there is no way to buy, and an answer never notices', async () => {
    let shut = true;
    const { m, did } = market({ swapFails: () => shut }), said: string[] = [], s = new BurnShare({ dir: room(), bps: 5_000, market: m, log: (l) => said.push(l) });
    s.took(400_000n);
    await s.work();
    assert.deepEqual(did, []);
    assert.equal(said.at(-1), 'the share for $OREY waits for the next payment: no route to buy the network token: 503');
    shut = false;
    s.took(10_000n);
    await s.work();
    assert.deepEqual(did, ['buy 205000', 'burn 8200000']);
  });

  it('burns what it bought when the burn did not go out the first time, without buying again', async () => {
    let down = true;
    const { m, did } = market({ burnFails: () => down }), dir = room(), s = new BurnShare({ dir, bps: 5_000, market: m, log: () => undefined });
    s.took(400_000n);
    await s.work();
    assert.deepEqual(did, ['buy 200000']);
    assert.equal(loadBook(`${dir}/burns.json`).bought?.swapTx, 'BUY1');
    down = false;
    await s.work();
    assert.deepEqual(did, ['buy 200000', 'burn 8000000']);
    assert.equal(loadBook(`${dir}/burns.json`).bought, undefined);
    assert.equal(s.state().last[0].usd, '0.20');
  });

  it('asks what became of a buy it lost sight of, and does not make it again when it landed', async () => {
    const asked: [string, number][] = [], { m, did } = market({ buyLost: () => true, fate: async (tx, until) => { asked.push([tx, until]); return { bought: 7_900_000n, burned: 0n }; } });
    const dir = room(), said: string[] = [];
    new BurnShare({ dir, bps: 5_000, market: m, log: (l) => said.push(l) }).took(400_000n);
    await new Promise((go) => setTimeout(go, 5));
    assert.equal(said.at(-1), 'the share for $OREY waits for the next payment: fetch failed');
    assert.deepEqual(loadBook(`${dir}/burns.json`).buying, { usdc: '200000', tx: 'BUY1', until: 501 }, 'written down before it was sent');
    const again = new BurnShare({ dir, bps: 5_000, market: m, log: (l) => said.push(l) });
    await again.work();
    assert.deepEqual(asked, [['BUY1', 501]]);
    assert.deepEqual(did, ['buy 200000', 'burn 7900000'], 'burns what that buy brought, which only the chain knows');
    assert.deepEqual([again.state().spent, again.state().waiting, again.state().last[0].buy], ['0.20', '0.00', 'BUY1']);
  });

  it('buys again when the first buy can no longer land', async () => {
    let lost = true;
    const { m, did } = market({ buyLost: () => lost, fate: async () => null }), s = new BurnShare({ dir: room(), bps: 5_000, market: m, log: () => undefined });
    s.took(400_000n);
    await s.work();
    lost = false;
    await s.work();
    assert.deepEqual(did, ['buy 200000', 'buy 200000', 'burn 8000000']);
    assert.deepEqual([s.state().spent, s.state().last.length], ['0.20', 1]);
  });

  it('sends nothing while nobody can say what became of the last one', async () => {
    const { m, did } = market({ buyLost: () => true, fate: async (tx) => { throw new Error(`Solana does not say yet whether ${tx} landed`); } }), said: string[] = [], s = new BurnShare({ dir: room(), bps: 5_000, market: m, log: (l) => said.push(l) });
    s.took(400_000n);
    await s.work();
    s.took(400_000n);
    await s.work();
    assert.deepEqual(did, ['buy 200000']);
    assert.equal(said.at(-1), 'the share for $OREY waits for the next payment: Solana does not say yet whether BUY1 landed');
  });

  it('does not burn twice when the first burn landed and nobody heard of it', async () => {
    const asked: [string, number][] = [], { m, did } = market({ burnLost: () => true, fate: async (tx, until) => { asked.push([tx, until]); return { bought: 0n, burned: 8_000_000n }; } });
    const s = new BurnShare({ dir: room(), bps: 5_000, market: m, log: () => undefined });
    s.took(400_000n);
    await s.work();
    await s.work();
    assert.deepEqual(asked, [['BURN1', 901]]);
    assert.deepEqual(did, ['buy 200000', 'burn 8000000']);
    assert.equal(s.state().last[0].burn, 'BURN1');
    assert.equal(s.state().burned, '8');
  });

  it('burns again when the first burn can no longer land', async () => {
    let lost = true;
    const { m, did } = market({ burnLost: () => lost, fate: async () => null }), s = new BurnShare({ dir: room(), bps: 5_000, market: m, log: () => undefined });
    s.took(400_000n);
    await s.work();
    lost = false;
    await s.work();
    assert.deepEqual(did, ['buy 200000', 'burn 8000000', 'burn 8000000']);
    assert.equal(s.state().last[0].burn, 'BURN2');
  });

  it('leaves money alone that may have moved when it has no way to ask', async () => {
    const path = join(room(), 'burns.json'), { m, did } = market({ burnLost: () => true }), once = () => burnOnce({ path, redeemed: 1_000_000n, shareBps: 1_000, minUnits: 1n, ...m });
    await assert.rejects(once(), /fetch failed/);
    await assert.rejects(once(), /BURN1 was sent and is not known to have landed/);
    assert.deepEqual(did, ['buy 100000', 'burn 4000000']);
  });

  it('buys once when two copies of the desk share a folder', async () => {
    const dir = room(), { m, did } = market(), said: string[] = [];
    // Each says which buy it is about to send, and only then sends it.
    const real: Market = { ...m, swap: async (u, sending) => { await new Promise((r) => setImmediate(r)); sending?.(`SENT${did.length}`, 500); return m.swap(u); } };
    const one = new BurnShare({ dir, bps: 5_000, market: real, log: (l) => said.push(l) }), two = new BurnShare({ dir, bps: 5_000, market: real, log: (l) => said.push(l) });
    one.took(200_000n);
    two.took(20_000n);
    await Promise.all([one.idle(), two.idle()]);
    assert.deepEqual(did, ['buy 100000', 'burn 4000000']);
    assert.deepEqual([two.state().paid, two.state().waiting], ['0.22', '0.01'], 'and what both were paid adds up');
    assert.ok(said.some((l) => l.startsWith('the share for $OREY waits for the next payment: another copy of this program wrote in ')));
  });

  it('gives the answer that was paid for even when its folder cannot be written', () => {
    const said: string[] = [], { m } = market({ swapFails: () => true }), s = new BurnShare({ dir: '/dev/null/nowhere', bps: 5_000, market: m, log: (l) => said.push(l) });
    s.took(10_000n);
    assert.match(said[0], /^what answers were paid could not be written down, and is with the next one: /);
    assert.equal(s.state().paid, '0.01');
  });

  it('asks Solana for the height first, then for the transaction, and reads what it did', async () => {
    const wallet = Keypair.generate().publicKey, usdc = Keypair.generate().publicKey, mint = Keypair.generate().publicKey, other = Keypair.generate().publicKey, asked: string[] = [];
    const burned = (amount: string, who: PublicKey, err: unknown = null) => ({ meta: { err }, transaction: { message: { instructions: [{ parsed: { type: 'burnChecked', info: { mint: mint.toBase58(), authority: who.toBase58(), tokenAmount: { amount } } } }] } } });
    const own = (m: PublicKey, amount: string) => ({ mint: m.toBase58(), owner: wallet.toBase58(), uiTokenAmount: { amount } });
    const chain: Record<string, unknown> = {
      FAILED: burned('700', wallet, {}), THEIRS: burned('700', other), OURS: burned('700', wallet), EARLY: null,
      BUY: { meta: { err: null, preTokenBalances: [own(usdc, '900'), own(mint, '50')], postTokenBalances: [own(usdc, '800'), own(mint, '4050')] }, transaction: { message: { instructions: [] } } },
    };
    let height = 100;
    const fate = fateOn({
      getBlockHeight: async () => { asked.push('height'); return height; },
      getSignatureStatuses: async ([s]: string[], o: unknown) => { asked.push(`status ${JSON.stringify(o)}`); return { value: [s in chain ? { confirmationStatus: 'confirmed' } : null] }; },
      getParsedTransaction: async (s: string) => chain[s],
    } as never, wallet, usdc, mint);
    assert.deepEqual(await fate('OURS', 120), { bought: 0n, burned: 700n });
    assert.deepEqual(asked, ['height', 'status {"searchTransactionHistory":true}']);
    assert.deepEqual(await fate('BUY', 120), { bought: 4_000n, burned: 0n });
    assert.deepEqual(await fate('THEIRS', 120), { bought: 0n, burned: 0n });
    assert.equal(await fate('FAILED', 120), null);
    await assert.rejects(fate('EARLY', 90), /does not say yet whether EARLY landed/, 'seen, and not confirmed yet');
    await assert.rejects(fate('LOST', 120), /does not say yet whether LOST landed/, 'it can still land');
    height = 121;
    assert.equal(await fate('LOST', 120), null, 'too late for it now');
  });
});

describe('starting a desk with --burn', () => {
  const start = (o: Record<string, unknown>) => startDesk({ wallet: Keypair.generate(), home: room(), rpc: 'http://127.0.0.1:1', ...o } as Parameters<typeof startDesk>[0]);

  it('is refused without a price, and when too little of the price would be left for the node', async () => {
    await assert.rejects(start({ burn: 50 }), /--burn is a share of what answers are paid, so it goes with --charge/);
    await assert.rejects(start({ burn: 50, charge: 0.01 }), /with 50% burned, \$0\.005 is left of each payment, and an answer may cost this desk up to \$0\.01\. Raise --charge, or lower --burn or --per-answer/);
    await assert.rejects(start({ burn: 0, charge: 0.01 }), /--burn is a percent/);
  });

  it('is explained in the help and the README with what it does not do', () => {
    const help = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8'), readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
    assert.match(help, /--burn <percent> +that much of every payment buys \$OREY on the market and burns it/);
    assert.match(readme, /orrery desk --charge 0\.02 --burn 50/);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('a node caps the requests one wallet sends it a minute, higher for $OREY holders', () => {
  it('reads the two numbers from provider.json and refuses ones that make no sense', async () => {
    const { checkWalletCap } = await import('../src/provider/wallet-cap.ts');
    assert.equal(checkWalletCap(undefined, undefined, true), null);
    assert.deepEqual(checkWalletCap(60, undefined, false), { perMinute: 60, holders: 60 });
    assert.deepEqual(checkWalletCap(60, 240, true), { perMinute: 60, holders: 240 });
    assert.throws(() => checkWalletCap(undefined, 240, true), /set "perWalletPerMinute" too/);
    assert.throws(() => checkWalletCap(0, undefined, true), /whole number from 1/);
    assert.throws(() => checkWalletCap(60, 60, true), /above "perWalletPerMinute" \(60\)/);
    assert.throws(() => checkWalletCap(60, 240, false), /set "holder" tiers too/);
  });

  it('lets a holder past the number everyone else gets, turns a wallet away at its cap, and says when to ask again', async () => {
    const { WalletCap } = await import('../src/provider/wallet-cap.ts');
    const cap = new WalletCap(2, 5);
    const t = 1_000_000;
    assert.deepEqual(cap.admit('plain', 0, t), { ok: true, past: false });
    assert.deepEqual(cap.admit('plain', 0, t + 1_000), { ok: true, past: false });
    assert.deepEqual(cap.admit('plain', 0, t + 2_000), { ok: false, cap: 2, sent: 2, retryAfterS: 58 });
    assert.deepEqual(cap.admit('plain', 0, t + 60_001), { ok: true, past: false });
    for (let i = 0; i < 5; i++) assert.equal(cap.admit('holder', 3_500, t + i).ok, true);
    assert.equal(cap.admit('holder', 3_500, t + 10).ok, false);
    assert.deepEqual(cap.state, { perMinute: 2, holders: 5, turnedAway: 2, holdersPast: 3 });
  });

  it('says it in provider status, the node console and the refusal', async () => {
    const { walletCapSentence, walletCapLine, walletCapMessage } = await import('../src/provider/wallet-cap.ts');
    const { nodeOffersSentence } = await import('../src/provider/console.ts');
    assert.equal(walletCapSentence({ perMinute: 2, holders: 5, turnedAway: 1, holdersPast: 3 }), 'up to 2 requests a minute from one wallet, 5 from a wallet that gets the $OREY holder price; answered 3 from holders past the 2 everyone else gets; turned away 1 over the cap');
    assert.equal(walletCapLine({ perMinute: 60, holders: 60, turnedAway: 0, holdersPast: 0 }), '  per wallet            up to 60 requests a minute from one wallet');
    assert.equal(walletCapMessage(2, false, 2, 5), 'this wallet sent 2 requests to this node in the last minute, the most it takes from one wallet (5 from a wallet that gets its $OREY holder price); ask another node');
    assert.equal(walletCapMessage(5, true, 2, 5), 'this wallet sent 5 requests to this node in the last minute, the most it takes from one wallet, even with its $OREY holder price; ask another node');
    assert.equal(walletCapMessage(60, false, 60, 60), 'this wallet sent 60 requests to this node in the last minute, the most it takes from one wallet; ask another node');
    assert.ok(nodeOffersSentence({ tiers: [{ share: 10, off: 2_000 }], perMinute: { holders: 5, others: 2 } } as Parameters<typeof nodeOffersSentence>[0]).endsWith('; up to 5 requests a minute from one wallet (2 for others)'));
  });

  it('a router says why a node turned its wallet away', async () => {
    const { nodeFullSaid, walletCapOf } = await import('../src/router/server.ts');
    assert.equal(nodeFullSaid(0, walletCapOf('2', '5')), 'provider answered 503 (busy): this wallet reached the 2 requests a minute the node takes from one wallet (5 from a wallet that gets its $OREY holder price)');
    assert.equal(nodeFullSaid(0, walletCapOf('5', null)), 'provider answered 503 (busy): this wallet reached the 5 requests a minute the node takes from one wallet');
    assert.equal(walletCapOf(null, '5'), null);
    assert.equal(walletCapOf('two', null), null);
    assert.equal(nodeFullSaid(0), 'provider answered 503 (busy): every slot was answering');
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { signBeacon, LAN_FRESH_MS } from '../src/lan.ts';
import { lanShareSigned, signLanShare } from '../src/router/lanshare.ts';
import { lanHolderLine, lanKeptFromLine, lanReport, lanShareRefusedLine, peerLine } from '../src/doctor.ts';

const router = Keypair.generate();
const node = Keypair.generate();
const listing = Keypair.generate().publicKey.toBase58();

describe('a share of what a router heard on its network, signed with its key', () => {
  it('is taken only from the key the reader is pinned to, recent and unchanged', () => {
    const now = Date.now();
    const beacons = [signBeacon(listing, 'http://192.168.1.20:7070', now, signerOf(node))];
    const share = signLanShare(beacons, now, router.publicKey.toBase58(), signerOf(router));
    assert.equal(lanShareSigned(JSON.parse(JSON.stringify(share)), router.publicKey.toBase58(), now), true);
    assert.equal(lanShareSigned(share, Keypair.generate().publicKey.toBase58(), now), false);
    assert.equal(lanShareSigned({ ...share, beacons: [{ ...beacons[0], url: 'http://192.168.1.66:7070' }] }, router.publicKey.toBase58(), now), false);
    assert.equal(lanShareSigned(share, router.publicKey.toBase58(), now + LAN_FRESH_MS + 1_000), false);
    const other = Keypair.generate();
    const forged = { ...signLanShare(beacons, now, other.publicKey.toBase58(), signerOf(other)), by: router.publicKey.toBase58() };
    assert.equal(lanShareSigned(forged, router.publicKey.toBase58(), now), false);
    assert.equal(lanShareSigned({ lan: 1, beacons }, router.publicKey.toBase58(), now), false);
    assert.equal(lanShareSigned(null, router.publicKey.toBase58(), now), false);
  });
});

describe('doctor saying what it did not take from routers on this network', () => {
  it('names refused lists and listings not on chain, and nothing when everything was taken', () => {
    assert.equal(lanShareRefusedLine({ sharedRefused: 1 }), 'at the last read: 1 list passed on by a router here refused, not signed by the key it is pinned to');
    assert.equal(lanShareRefusedLine({ sharedUnlisted: 2 }), 'at the last read: 2 beacons passed on for listings not on chain not taken');
    assert.equal(lanShareRefusedLine({ sharedRefused: 2, sharedUnlisted: 1 }), 'at the last read: 2 lists passed on by routers here refused, not signed by the key they are pinned to; 1 beacon passed on for listings not on chain not taken');
    assert.equal(lanShareRefusedLine({}), null);
    assert.equal(lanShareRefusedLine(null), null);
  });
});

describe('the router console saying what it did not take from routers here', () => {
  it('names refused lists and listings not on chain, and nothing when everything was taken', async () => {
    const { shareBit } = await import('../src/router/console.ts');
    assert.equal(shareBit({ lan: { sharedRefused: 1 } }), 'not taken from routers here at the last read: 1 list not signed by the key its router is pinned to');
    assert.equal(shareBit({ lan: { sharedRefused: 2, sharedUnlisted: 1 } }), 'not taken from routers here at the last read: 2 lists not signed by the key their routers are pinned to, 1 beacon for listings not on chain');
    assert.equal(shareBit({ lan: {} }), '');
    assert.equal(shareBit({ lan: null }), '');
  });
});

describe('a peer row saying its last list was refused', () => {
  it('names it on that router\u2019s line, and nothing otherwise', () => {
    const now = Date.now();
    const peer = { url: 'http://192.168.1.30:17171', pinned: true, by: 'K'.repeat(44), signed: true, nodes: 0, refused: null, at: now, via: 'this network', lanShared: 0 };
    assert.match(peerLine({ ...peer, lanShareRefused: true }, now), /passed on 0 nodes it heard on this network; its last list was not signed by the key it is pinned to, so nothing from it was taken/);
    assert.doesNotMatch(peerLine(peer, now), /not signed by the key it is pinned to/);
  });
});

describe('orrery lan', () => {
  it('prints only what the router says of its own network, or how to start listening there', () => {
    const lines = lanReport({ peers: [], relay: null, providers: [], lan: { listening: '0.0.0.0:7373', heard: 0 } } as Parameters<typeof lanReport>[0]);
    assert.ok(lines.length >= 1 && lines[0].startsWith('listening on 0.0.0.0:7373 (UDP)'), lines.join('\n'));
    assert.ok(lines.every((l) => !l.startsWith('this network: ')));
    assert.deepEqual(lanReport({ peers: [], relay: null, providers: [] } as Parameters<typeof lanReport>[0]), ['this router does not listen on its own network: start it with --lan-listen (and --lan-announce, --lan-peers to meet the routers there)']);
  });
});

describe('doctor saying what $OREY gets you on this network', () => {
  it('names the nodes here that give this wallet the holder price, largest first, and nothing without one', () => {
    assert.equal(lanHolderLine([{ name: 'Halo Compute', off: 3500 }]), 'your $OREY gets the holder price here at Halo Compute (\u221235%)');
    assert.equal(lanHolderLine([{ name: 'Halo Compute', off: 3500 }, { name: 'Vault Nine', off: 1000 }]), 'your $OREY gets the holder price here at Halo Compute (\u221235%), Vault Nine (\u221210%)');
    assert.equal(lanHolderLine([]), null);
    assert.equal(lanHolderLine(undefined), null);
  });
});

describe('the router console saying what $OREY gets you on this network', () => {
  it('names the nodes here that give this wallet the holder price, with the discount, and nothing without one', async () => {
    const { holderBit } = await import('../src/router/console.ts');
    assert.equal(holderBit({ lan: { holderHere: [{ name: 'Halo Compute', off: 3500 }] } }), 'your $OREY gets the holder price here at Halo Compute (\u221235%)');
    assert.equal(holderBit({ lan: { holderHere: [{ name: 'Halo Compute', off: 3500 }, { name: 'Vault Nine', off: 1000 }] } }), 'your $OREY gets the holder price here at Halo Compute (\u221235%), Vault Nine (\u221210%)');
    assert.equal(holderBit({ lan: {} }), '');
    assert.equal(holderBit({ lan: null }), '');
    assert.equal(holderBit({}), '');
  });
});

describe('a share kept for $OREY holders', () => {
  it('asks for a proof made for this router and this purpose only', async () => {
    const { lanHolderProofMessage, LAN_HOLDERS_ONLY } = await import('../src/router/lanshare.ts');
    const { holderProofMessage } = await import('../src/router/relay.ts');
    const a = Buffer.from(lanHolderProofMessage('RouterKeyA', 1_700_000_000_000));
    assert.equal(a.toString(), 'orrery-lan-holder|RouterKeyA|1700000000000');
    assert.notDeepEqual(a, Buffer.from(lanHolderProofMessage('RouterKeyB', 1_700_000_000_000)));
    assert.notDeepEqual(a, Buffer.from(holderProofMessage('RouterKeyA', 1_700_000_000_000)));
    assert.match(LAN_HOLDERS_ONLY, /hold \$OREY only/);
  });
});

describe('a peer line for a router that keeps its list for $OREY holders', () => {
  it('says so instead of saying the router did not answer', () => {
    const base = { url: 'http://192.168.1.30:8787', pinned: true, by: 'Abcd1234Wxyz', signed: true, nodes: 0, refused: null, at: Date.now(), via: 'this network' };
    assert.match(peerLine({ ...base, lanShared: null, lanHoldersOnly: true }), /; keeps the nodes it heard on this network for \$OREY holders only \(0\.01% of the supply\), and this router\u2019s wallet did not show that much/);
    assert.doesNotMatch(peerLine({ ...base, lanShared: null, lanHoldersOnly: true }), /did not answer \/orrery\/lan/);
    assert.match(peerLine({ ...base, lanShared: null }), /did not answer \/orrery\/lan/);
  });
});

describe('the console beside a node that keeps models for $OREY holders', () => {
  it('names them and says whether this wallet gets in, escaped', async () => {
    const { holderModelsCap } = await import('../src/router/console.ts');
    assert.equal(holderModelsCap({ holdersOnly: { models: ['gemma-3-27b-early'], youGetIn: true } }), ' <span class=cap>gemma-3-27b-early: $OREY holders only, your wallet gets in</span>');
    assert.equal(holderModelsCap({ holdersOnly: { models: ['a<b>'], youGetIn: false } }), ' <span class=cap>a&lt;b&gt;: $OREY holders only, not open to your wallet yet</span>');
    assert.equal(holderModelsCap({}), '');
  });
});

describe('the console peer row of a router that keeps its map for $OREY holders', () => {
  it('says so instead of calling it silent, and keeps the other notes as they were', async () => {
    const { lanShareCap } = await import('../src/router/console.ts');
    assert.equal(lanShareCap({ lanShared: null, lanHoldersOnly: true }), ' <span class=cap>keeps its map of this network for $OREY holders</span>');
    assert.equal(lanShareCap({ lanShared: null }), ' <span class=cap>did not answer /orrery/lan</span>');
    assert.equal(lanShareCap({ lanShared: 2 }), ' <span class=cap>passed on 2 heard here</span>');
    assert.equal(lanShareCap({}), '');
  });
});

describe('orrery lan and orrery peers on routers that keep their map for $OREY holders', () => {
  it('names them on one line, and says nothing when none does', () => {
    assert.equal(lanKeptFromLine([{ url: 'http://192.168.1.30:8787', lanHoldersOnly: true }, { url: 'http://192.168.1.31:8787' }]), '1 router here keeps its map for $OREY holders and did not let this wallet in: http://192.168.1.30:8787');
    assert.equal(lanKeptFromLine([{ url: 'a', lanHoldersOnly: true }, { url: 'b', lanHoldersOnly: true }]), '2 routers here keep their maps for $OREY holders and did not let this wallet in: a, b');
    assert.equal(lanKeptFromLine([{ url: 'a' }]), null);
  });
});

describe('a router on this network that keeps its map for $OREY holders and lets this wallet in', () => {
  it('is named for it in orrery lan, on its peer line in orrery doctor and on its console row', async () => {
    const { lanLetInLine, peerLine: line } = await import('../src/doctor.ts');
    const { lanShareCap } = await import('../src/router/console.ts');
    assert.equal(lanLetInLine([{ url: 'http://192.168.1.30:8787', lanHolderIn: true }, { url: 'http://192.168.1.31:8787' }]), '1 router here keeps its map for $OREY holders and let this wallet in: http://192.168.1.30:8787');
    assert.equal(lanLetInLine([{ url: 'a', lanHolderIn: true }, { url: 'b', lanHolderIn: true }]), '2 routers here keep their maps for $OREY holders and let this wallet in: a, b');
    assert.equal(lanLetInLine([{ url: 'a' }]), null);
    const base = { url: 'http://192.168.1.30:8787', pinned: true, by: 'Abcd1234Wxyz', signed: true, nodes: 0, refused: null, at: Date.now(), via: 'this network' };
    assert.match(line({ ...base, lanShared: 2, lanHolderIn: true }), /; passed on 2 nodes it heard on this network, kept for \$OREY holders and shown to this router\u2019s wallet/);
    assert.doesNotMatch(line({ ...base, lanShared: 2 }), /kept for \$OREY holders/);
    assert.equal(lanShareCap({ lanShared: 2, lanHolderIn: true }), ' <span class=cap>passed on 2 heard here, kept for $OREY holders and open to this wallet</span>');
    assert.equal(lanShareCap({ lanShared: 2 }), ' <span class=cap>passed on 2 heard here</span>');
  });
});

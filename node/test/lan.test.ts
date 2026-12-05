import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { announce, announceLine, beaconSigned, cameViaLan, lanAddress, lanListenHereLine, lanTargets, LAN_MAX_TARGETS, listensOnlyHere, listensOnlyLine, listensOnlySentence, listensOnlyStatusLine, lanAnsweredLine as nodeAnsweredLine, lanAnsweredSentence, lanFlag, LAN_FRESH_MS, LAN_MAX_HEARD, LAN_MAX_ROUTERS, LanListener, lanLastAskedLine, lanLastAskedSentence, lanLeaningLine, lanLeaningSentence, leanOn, parseBeacon, parseRouterBeacon, readLanShare, routerBeaconSigned, signBeacon, signRouterBeacon, type Beacon } from '../src/lan.ts';
import { addLanNode, onLan, relayFor, setLanNodes, setNodeRelay } from '../src/proxy.ts';
import { lanCheckLine } from '../src/provider/check.ts';
import { lanDownLine, lanLine, lanRelaysLine } from '../src/router/server.ts';
import { holderOnlyQuoteLine, holderOnlyRefusal, lanJustListening, lanOnlyGone, lanOnlyRefusal, nearFirst, parseModel, stripHolder, stripLan } from '../src/router/policy.ts';
import { couldNotConnect } from '../src/router/patience.ts';
import { peerLine, mcpNearHintLine, nearAnsweredLine, nearHintLine, lanKnownAsLine, lanAnsweredLine, lanDoctorLine, lanFirstLine, lanHintLine, lanOnlyLine, lanRefusedLine, lanRelaysPassedLine, peersReport } from '../src/doctor.ts';

const node = Keypair.generate();
const listing = Keypair.generate().publicKey.toBase58();
const sign = signerOf(node);

describe('a node saying where it is on its own network', () => {
  it('is believed only with the signature of the node key on its listing, and only while recent', () => {
    const now = Date.now();
    const b = signBeacon(listing, 'http://192.168.1.20:7070', now, sign);
    assert.ok(beaconSigned(b, node.publicKey, now));
    assert.ok(!beaconSigned(b, Keypair.generate().publicKey, now), 'another node key');
    assert.ok(!beaconSigned({ ...b, url: 'http://192.168.1.66:7070' }, node.publicKey, now), 'the URL changed on the way');
    assert.ok(!beaconSigned({ ...b, listing: Keypair.generate().publicKey.toBase58() }, node.publicKey, now), 'another listing');
    assert.ok(!beaconSigned(b, node.publicKey, now + LAN_FRESH_MS + 1), 'sent again too late');
  });

  it('reads only well-formed beacons off the port', () => {
    const b = signBeacon(listing, 'http://192.168.1.20:7070/', Date.now(), sign);
    assert.equal(parseBeacon(JSON.stringify(b))?.url, 'http://192.168.1.20:7070');
    assert.equal(parseBeacon('not json'), null);
    assert.equal(parseBeacon(JSON.stringify({ ...b, lan: 2 })), null);
    assert.equal(parseBeacon(JSON.stringify({ ...b, url: 'file:///etc/passwd' })), null);
    assert.equal(parseBeacon(JSON.stringify({ ...b, listing: 'x' })), null);
    assert.equal(parseBeacon(JSON.stringify({ ...b, pad: 'x'.repeat(1_100) })), null);
  });

  it('takes [host:]port to listen on and host:port to say it to', () => {
    assert.deepEqual(lanAddress('7373', '0.0.0.0'), { host: '0.0.0.0', port: 7373 });
    assert.deepEqual(lanAddress('127.0.0.1:7373', '0.0.0.0'), { host: '127.0.0.1', port: 7373 });
    assert.deepEqual(lanAddress('192.168.1.255:7373', null), { host: '192.168.1.255', port: 7373 });
    assert.throws(() => lanAddress('7373', null), /host:port/);
    assert.throws(() => lanAddress('127.0.0.1:99999', '0.0.0.0'));
  });

  it('reads a LAN flag that stands alone as its default, and one that needs an address says so', () => {
    assert.equal(lanFlag(['router', '--lan-listen', '--lan-peers'], 'lan-listen', '7373'), '7373');
    assert.equal(lanFlag(['router', '--lan-listen'], 'lan-listen', '7373'), '7373');
    assert.equal(lanFlag(['router', '--lan-listen', '127.0.0.1:7400', '--lan-peers'], 'lan-listen', '7373'), '127.0.0.1:7400');
    assert.equal(lanFlag(['router', '--lan-peers'], 'lan-listen', '7373'), undefined);
    assert.throws(() => lanFlag(['provider', 'start', '--lan-announce', '--lan-url', 'http://x'], 'lan-announce', null), /--lan-announce needs host:port/);
    assert.equal(lanFlag(['provider', 'start', '--lan-announce', '192.168.1.255:7373'], 'lan-announce', null), '192.168.1.255:7373');
  });

  it('a router keeps the newest beacon for each listing and is told when one is new or moved', () => {
    const lan = new LanListener();
    const told: string[] = [];
    lan.onNew = (b) => told.push(b.url);
    const now = Date.now();
    assert.ok(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.20:7070', now - 2_000, sign)), now));
    assert.equal(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.20:7070', now - 3_000, sign)), now), null, 'an older one');
    assert.ok(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.20:7070', now - 1_000, sign)), now));
    assert.ok(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.21:7070', now, sign)), now));
    assert.equal(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.20:7070', now - LAN_FRESH_MS - 1, sign)), now), null, 'too old to keep');
    assert.deepEqual(told, ['http://192.168.1.20:7070', 'http://192.168.1.21:7070']);
    assert.equal(lan.fresh(now).length, 1);
    assert.equal(lan.fresh(now + LAN_FRESH_MS + 1).length, 0);
  });

  it('a router keeps at most LAN_MAX_HEARD listings from its network at once', () => {
    const lan = new LanListener();
    const now = Date.now();
    for (let i = 0; i < LAN_MAX_HEARD + 20; i++) lan.take(JSON.stringify(signBeacon(Keypair.generate().publicKey.toBase58(), `http://10.0.0.${i % 250}:7070`, now, sign)), now);
    assert.equal(lan.fresh(now).length, LAN_MAX_HEARD);
    assert.ok(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.20:7070', now + LAN_FRESH_MS + 10, sign)), now + LAN_FRESH_MS + 10), 'room again once the others went quiet');
  });

  it('a node\'s beacon reaches a router listening on this computer', async () => {
    const lan = new LanListener();
    const at = await lan.listen('127.0.0.1:0');
    const heard = new Promise<Beacon>((done) => (lan.onNew = done));
    const stop = announce(at, () => signBeacon(listing, 'http://127.0.0.1:7070', Date.now(), sign), 60_000);
    const b = await heard;
    stop();
    lan.close();
    assert.equal(b.listing, listing);
    assert.ok(beaconSigned(b, node.publicKey));
  });

  it('a node on the network is reached directly, never through a peer relay', () => {
    setNodeRelay({ host: '10.0.0.9', port: 7272, label: 'http://10.0.0.9:7272' } as never);
    setLanNodes(['http://192.168.1.20:7070']);
    assert.ok(onLan('http://192.168.1.20:7070/v1/chat/completions'));
    assert.equal(relayFor('http://192.168.1.20:7070'), null);
    assert.equal(relayFor('https://node.example:443')?.port, 7272);
    addLanNode('http://192.168.1.21:7070');
    assert.equal(relayFor('http://192.168.1.21:7070/v1/manifest'), null, 'marked direct before its price list is read');
    setLanNodes([]);
    setNodeRelay(null);
    assert.ok(!onLan('http://192.168.1.20:7070'));
  });

  it('orrery provider status says where the node says it is, to whom, and how many beacons went out', () => {
    assert.equal(announceLine({ to: '192.168.1.255:7373', url: 'http://192.168.1.20:7070', sent: 0, at: null }), '  on this network       saying where it is to 192.168.1.255:7373 every 15 s, signed with the node key: routers there reach it at http://192.168.1.20:7070 (none sent yet)');
    assert.equal(announceLine({ to: '192.168.1.255:7373', url: 'http://192.168.1.20:7070', sent: 4, at: 1_000 }, 13_400), '  on this network       saying where it is to 192.168.1.255:7373 every 15 s, signed with the node key: routers there reach it at http://192.168.1.20:7070 (4 sent, the last 12 s ago)');
  });

  it('a node counts the beacons it sent', async () => {
    const lan = new LanListener();
    const at = await lan.listen('127.0.0.1:0');
    let sent = 0;
    const heard = new Promise<Beacon>((done) => (lan.onNew = done));
    const stop = announce(at, () => signBeacon(listing, 'http://127.0.0.1:7070', Date.now(), sign), 60_000, () => sent++);
    await heard;
    stop();
    lan.close();
    assert.equal(sent, 1);
  });

  it('a router on the network says where its notes are, believed only with the signature of the key it names', () => {
    const router = Keypair.generate();
    const key = router.publicKey.toBase58();
    const now = Date.now();
    const b = signRouterBeacon(key, 'http://192.168.1.30:7171', now, signerOf(router));
    assert.ok(routerBeaconSigned(b, now));
    assert.ok(!routerBeaconSigned({ ...b, url: 'http://192.168.1.66:7171' }, now), 'the URL changed on the way');
    assert.ok(!routerBeaconSigned(signRouterBeacon(key, 'http://192.168.1.30:7171', now, sign), now), 'signed with another key');
    assert.ok(!routerBeaconSigned(b, now + LAN_FRESH_MS + 1), 'too old');
    assert.equal(parseRouterBeacon(JSON.stringify(b))?.router, key);
    assert.equal(parseBeacon(JSON.stringify(b)), null, 'not a node beacon');
    assert.equal(parseRouterBeacon(JSON.stringify({ ...b, url: 'ftp://x' })), null);
  });

  it('a router keeps the routers it heard on its network, newest beacon each, forged ones dropped, at most LAN_MAX_ROUTERS', () => {
    const lan = new LanListener();
    const now = Date.now();
    const r = Keypair.generate();
    lan.take(JSON.stringify(signRouterBeacon(r.publicKey.toBase58(), 'http://192.168.1.30:7171', now - 2_000, signerOf(r))), now);
    lan.take(JSON.stringify(signRouterBeacon(r.publicKey.toBase58(), 'http://192.168.1.31:7171', now - 1_000, signerOf(r))), now);
    lan.take(JSON.stringify(signRouterBeacon(Keypair.generate().publicKey.toBase58(), 'http://192.168.1.40:7171', now, sign)), now);
    assert.deepEqual(lan.routersHeard(now).map((x) => x.url), ['http://192.168.1.31:7171']);
    assert.equal(lan.fresh(now).length, 0, 'a router is not a listing');
    for (let i = 0; i < LAN_MAX_ROUTERS + 5; i++) { const k = Keypair.generate(); lan.take(JSON.stringify(signRouterBeacon(k.publicKey.toBase58(), `http://10.0.1.${i}:7171`, now, signerOf(k))), now); }
    assert.equal(lan.routersHeard(now).length, LAN_MAX_ROUTERS);
  });

  it('a router is told when another router is heard on its network for the first time or at a new address', () => {
    const lan = new LanListener();
    const told: string[] = [];
    lan.onRouter = (b) => told.push(b.url);
    const r = Keypair.generate();
    const now = Date.now();
    lan.take(JSON.stringify(signRouterBeacon(r.publicKey.toBase58(), 'http://192.168.1.30:7171', now - 2_000, signerOf(r))), now);
    lan.take(JSON.stringify(signRouterBeacon(r.publicKey.toBase58(), 'http://192.168.1.30:7171', now - 1_000, signerOf(r))), now);
    lan.take(JSON.stringify(signRouterBeacon(r.publicKey.toBase58(), 'http://192.168.1.31:7171', now, signerOf(r))), now);
    assert.deepEqual(told, ['http://192.168.1.30:7171', 'http://192.168.1.31:7171']);
  });

  it('orrery provider check reads the address a node gives routers on its network, as they would', () => {
    const want = Buffer.alloc(32, 7);
    assert.deepEqual(lanCheckLine({ to: '192.168.1.255:7373', url: 'http://192.168.1.20:7070', served: Buffer.alloc(32, 7), want }), { ok: true, what: 'this network', detail: "says where it is to 192.168.1.255:7373; routers there reach it at http://192.168.1.20:7070, which serves this node's price list" });
    assert.equal(lanCheckLine({ to: '192.168.1.255:7373', url: 'http://192.168.1.20:7070', served: null, want }).ok, false);
    assert.match(lanCheckLine({ to: '192.168.1.255:7373', url: 'http://192.168.1.20:7070', served: Buffer.alloc(32, 8), want }).detail, /another price list/);
  });

  it('the router says when a node stops answering on its network, and that it is reached as listed meanwhile', () => {
    assert.equal(lanDownLine('Kestrel GPU Co-op', 'http://192.168.1.20:7070', 'https://kestrel.example'), 'Kestrel GPU Co-op stopped answering on this network at http://192.168.1.20:7070: reached as listed (https://kestrel.example) for the next 5 min, then tried on this network again');
  });

  it('the router says once where a node on its network is reached', () => {
    assert.equal(lanLine('Kestrel GPU Co-op', 'http://192.168.1.20:7070', 'https://kestrel.example'), 'Kestrel GPU Co-op is on this network: its requests go to http://192.168.1.20:7070 directly (listed on chain at https://kestrel.example), checked by the node key on its listing');
  });

  it('--lan-first puts the nodes reached on this network first, each group in the route\'s order', () => {
    const c = [{ entry: { address: 'a', lan: null } }, { entry: { address: 'b', lan: { url: 'http://192.168.1.20:7070', listed: 'https://b.example' } } }, { entry: { address: 'c' } }, { entry: { address: 'd', lan: { url: 'http://192.168.1.21:7070', listed: 'https://d.example' } } }];
    assert.deepEqual(nearFirst(c).map((x) => x.entry.address), ['b', 'd', 'a', 'c']);
    assert.deepEqual(nearFirst([]), []);
    assert.deepEqual(nearFirst(c.filter((x) => !x.entry.lan)).map((x) => x.entry.address), ['a', 'c']);
  });

  it('orrery doctor says how many nodes --lan-first asks first', () => {
    assert.equal(lanFirstLine(0), "--lan-first is on, but no node is reached on this network yet: requests follow the route's order");
    assert.equal(lanFirstLine(1), "--lan-first: the node reached on this network is asked first for every model it serves, then the route's order (the privacy and burn routes still ask only the nodes that qualify)");
    assert.equal(lanFirstLine(3), "--lan-first: the 3 nodes reached on this network are asked first for every model they serve, then the route's order (the privacy and burn routes still ask only the nodes that qualify)");
  });

  it('orrery doctor says how many requests nodes answered on this network, and nothing when none did', () => {
    assert.equal(lanAnsweredLine(0), null);
    assert.equal(lanAnsweredLine(undefined), null);
    assert.equal(lanAnsweredLine(1), '1 request answered by nodes at their address on this network since the router started');
    assert.equal(lanAnsweredLine(12), '12 requests answered by nodes at their address on this network since the router started');
  });

  it('orrery doctor and orrery lan say how many of the requests answered on this network came at your $OREY holder price', () => {
    const at = ' answered by nodes at their address on this network since the router started';
    assert.equal(lanAnsweredLine(12, 3), '12 requests' + at + '; 3 of them at your $OREY holder price');
    assert.equal(lanAnsweredLine(2, 2), '2 requests' + at + '; all 2 at your $OREY holder price');
    assert.equal(lanAnsweredLine(1, 1), '1 request' + at + '; that one at your $OREY holder price');
    assert.equal(lanAnsweredLine(4, 0), '4 requests' + at);
  });

  it('a node knows a request came in through its address on this network by the host it was sent to', () => {
    const a = { url: 'http://192.168.1.20:7070' };
    assert.equal(cameViaLan('192.168.1.20:7070', a), true);
    assert.equal(cameViaLan('192.168.1.20:7071', a), false);
    assert.equal(cameViaLan('node.example', a), false);
    assert.equal(cameViaLan(undefined, a), false);
    assert.equal(cameViaLan('192.168.1.20:7070', null), false);
    assert.equal(cameViaLan('LAN.HOME:80', { url: 'http://lan.home:80' }), false);
    assert.equal(cameViaLan('lan.home', { url: 'http://LAN.home:80' }), true);
  });

  it('orrery provider status and the node console say how many requests came in on this network, and nothing when none', () => {
    assert.equal(nodeAnsweredLine({ url: 'http://192.168.1.20:7070', answered: 0 }), null);
    assert.equal(nodeAnsweredLine(null), null);
    assert.equal(nodeAnsweredLine({ url: 'http://192.168.1.20:7070', answered: 3 }), '  on this network       3 requests answered at http://192.168.1.20:7070 since the node started');
    assert.equal(lanAnsweredSentence({ url: 'http://192.168.1.20:7070', answered: 1 }), '1 request answered at http://192.168.1.20:7070 since the node started.');
    assert.equal(lanAnsweredSentence(undefined), '');
  });

  it('--lan-only refuses a model no node on this network serves, saying how many elsewhere were not asked', () => {
    assert.equal(lanOnlyRefusal('qwen3-32b', 2), 'no node reached on this network serves qwen3-32b: --lan-only keeps every request on this network, so the 2 nodes serving it elsewhere are not asked');
    assert.equal(lanOnlyRefusal('qwen3-32b', 1), 'no node reached on this network serves qwen3-32b: --lan-only keeps every request on this network, so the node serving it elsewhere is not asked');
    assert.equal(lanOnlyRefusal('qwen3-32b', 0), 'no node reached on this network serves qwen3-32b: --lan-only keeps every request on this network');
  });

  it('orrery doctor says --lan-only keeps requests on this network and how many nodes there can take them', () => {
    assert.equal(lanOnlyLine(1), '--lan-only: requests go only to nodes on this network (the node reached here); a model none of them serves is refused, never sent elsewhere. The router still reads the chain and checks the nodes it lists');
    assert.equal(lanOnlyLine(3), '--lan-only: requests go only to nodes on this network (the 3 nodes reached here); a model none of them serves is refused, never sent elsewhere. The router still reads the chain and checks the nodes it lists');
    assert.ok(lanOnlyLine(0).includes('no node reached here yet, so every request is refused until one says where it is'));
  });

  it('--lan-announce takes several addresses, comma separated, each named once, for a network that drops broadcasts', () => {
    assert.deepEqual(lanTargets('192.168.1.30:7373, 192.168.1.31:7373,192.168.1.30:7373'), [{ host: '192.168.1.30', port: 7373 }, { host: '192.168.1.31', port: 7373 }]);
    assert.deepEqual(lanTargets('192.168.1.255:7373'), [{ host: '192.168.1.255', port: 7373 }]);
    assert.throws(() => lanTargets(' , '), /names no address/);
    assert.throws(() => lanTargets('192.168.1.30:7373,nope'), /is not host:port/);
    assert.throws(() => lanTargets(Array.from({ length: LAN_MAX_TARGETS + 1 }, (_, i) => `10.0.0.${i + 1}:7373`).join(',')), /at most 16/);
  });

  it('a node saying where it is to two routers is heard by both, and status names both', async () => {
    const one = new LanListener();
    const two = new LanListener();
    const a = await one.listen('127.0.0.1:0');
    const b = await two.listen('127.0.0.1:0');
    let sent = 0;
    const stop = announce(`${a},${b}`, () => signBeacon(listing, 'http://192.168.1.20:7070', Date.now(), sign), 60_000, () => sent++);
    for (let i = 0; i < 40 && (one.fresh().length === 0 || two.fresh().length === 0); i++) await new Promise((r) => setTimeout(r, 25));
    stop();
    one.close();
    two.close();
    assert.equal(one.fresh()[0]?.listing, listing);
    assert.equal(two.fresh()[0]?.listing, listing);
    assert.equal(sent, 2);
    assert.equal(announceLine({ to: `${a},${b}`, url: 'http://192.168.1.20:7070', sent: 2, at: null }), `  on this network       saying where it is to ${a}, ${b} every 15 s, signed with the node key: routers there reach it at http://192.168.1.20:7070 (none sent yet)`);
  });

  it('--proxy-via-peers passes over the relays of routers met on this network, and the log and orrery doctor say why', () => {
    assert.equal(lanRelaysLine(1), "nodes: passed over the relay of a router met on this network: it shares this network's public address, so the nodes would see it anyway");
    assert.equal(lanRelaysLine(2), "nodes: passed over 2 relays of routers met on this network: they share this network's public address, so the nodes would see it anyway");
    assert.equal(lanRelaysPassedLine(1), "the relay of a router met on this network is passed over: it shares this network's public address, so the nodes would see it anyway; a peer elsewhere hides it");
    assert.equal(lanRelaysPassedLine(3), "3 relays of routers met on this network are passed over: they share this network's public address, so the nodes would see it anyway; a peer elsewhere hides it");
  });

  it('orrery peers (and the peers tool in orrery mcp) says when relays on this network are passed over, and not when a proxy stands aside', () => {
    const want = "your requests to nodes: the relay of a router met on this network is passed over: it shares this network's public address, so the nodes would see it anyway; a peer elsewhere hides it";
    assert.ok(peersReport({ proxyViaPeers: true, lanRelaysPassed: 1, peers: [] }).includes(want));
    assert.ok(!peersReport({ proxyViaPeers: true, peerRelaysAside: true, lanRelaysPassed: 1, peers: [] }).includes(want));
    assert.ok(!peersReport({ proxyViaPeers: true, lanRelaysPassed: 0, peers: [] }).some((l) => l.includes('met on this network')));
  });

  it('a node that listens on this computer only, while it tells its network an address elsewhere, is told no router there can reach it', () => {
    assert.equal(listensOnlyHere('127.0.0.1', 'http://192.168.1.20:7070'), true);
    assert.equal(listensOnlyHere('::1', 'http://192.168.1.20:7070'), true);
    assert.equal(listensOnlyHere('0.0.0.0', 'http://192.168.1.20:7070'), false);
    assert.equal(listensOnlyHere('192.168.1.20', 'http://192.168.1.20:7070'), false);
    assert.equal(listensOnlyHere('127.0.0.1', 'http://127.0.0.1:7070'), false);
    assert.equal(listensOnlyHere('127.0.0.1', 'http://localhost:7070'), false);
    assert.equal(listensOnlyHere('127.0.0.1', 'not a url'), false);
    assert.equal(listensOnlyLine('127.0.0.1', 'http://192.168.1.20:7070'), 'this node listens on 127.0.0.1 only, so routers on this network cannot reach it at http://192.168.1.20:7070: set "host": "0.0.0.0" in its config (or its address on this network) and start it again');
    assert.equal(listensOnlyStatusLine({ url: 'http://192.168.1.20:7070', listensOnly: '127.0.0.1' }), '  on this network       but it listens on 127.0.0.1 only: routers there cannot reach http://192.168.1.20:7070 (set "host": "0.0.0.0" in its config)');
    assert.equal(listensOnlyStatusLine({ url: 'http://192.168.1.20:7070', listensOnly: null }), null);
    assert.equal(listensOnlySentence({ url: 'http://192.168.1.20:7070', listensOnly: '127.0.0.1' }), 'But this node listens on 127.0.0.1 only, so routers there cannot reach http://192.168.1.20:7070: set "host": "0.0.0.0" in its config.');
    assert.equal(listensOnlySentence(null), '');
  });

  it('a router listening on this computer only is told nothing elsewhere on the network can be heard there', () => {
    assert.equal(lanListenHereLine('127.0.0.1:7373'), "listening on 127.0.0.1:7373 only: no node or router on another computer can be heard there; give --lan-listen a port alone (every interface) or this computer's address on the network");
    assert.ok(lanListenHereLine('localhost:7373'));
    assert.equal(lanListenHereLine('0.0.0.0:7373'), null);
    assert.equal(lanListenHereLine('192.168.1.30:7373'), null);
    assert.equal(lanListenHereLine(null), null);
  });

  it(':lan on a model name keeps that one request on this network, last or just before a route, and the rest is read as before', () => {
    assert.deepEqual(stripLan('llama-3.3-70b:lan'), { raw: 'llama-3.3-70b', lan: true });
    assert.deepEqual(stripLan('llama-3.3-70b:LAN'), { raw: 'llama-3.3-70b', lan: true });
    assert.deepEqual(stripLan('llama-3.3-70b:cheap:lan'), { raw: 'llama-3.3-70b:cheap', lan: true });
    assert.deepEqual(stripLan('llama-3.3-70b:lan:cheap'), { raw: 'llama-3.3-70b:cheap', lan: true });
    assert.deepEqual(stripLan('llama-3.3-70b:lan:private'), { raw: 'llama-3.3-70b:private', lan: true });
    assert.deepEqual(stripLan('llama-3.3-70b:cheap'), { raw: 'llama-3.3-70b:cheap', lan: false });
    assert.deepEqual(stripLan('llama-3.3-70b'), { raw: 'llama-3.3-70b', lan: false });
    assert.deepEqual(stripLan(':lan'), { raw: ':lan', lan: false });
    assert.deepEqual(stripLan('m:lan:unknown'), { raw: 'm:lan:unknown', lan: false });
    assert.deepEqual(parseModel(stripLan('qwen3-32b:lan:private').raw, 'auto'), { model: 'qwen3-32b', route: 'privacy' });
  });

  it('orrery doctor says how many requests kept to this network were refused, and nothing when none were', () => {
    assert.equal(lanRefusedLine(0), null);
    assert.equal(lanRefusedLine(undefined), null);
    assert.equal(lanRefusedLine(1), '1 request kept to this network refused since the router started: no node here served the model, and it went nowhere else');
    assert.equal(lanRefusedLine(6), '6 requests kept to this network refused since the router started: no node here served the model, and they went nowhere else');
  });

  it('a node that cannot be connected to at its address on this network is told apart from one that answers with an error', () => {
    assert.equal(couldNotConnect(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } })), true);
    assert.equal(couldNotConnect(new Error('socket hang up')), true);
    assert.equal(couldNotConnect({ message: 'x', cause: { code: 'EHOSTUNREACH' } }), true);
    assert.equal(couldNotConnect(new Error('provider answered 502')), false);
    assert.equal(couldNotConnect(new Error('the node refused the voucher')), false);
  });

  it('a request kept on this network whose node there stopped answering says it was not sent to the listed address', () => {
    assert.equal(lanOnlyGone('llama-3.3-70b'), 'the node on this network serving llama-3.3-70b stopped answering there; a request kept on this network is not sent to its listed address');
  });

  it('orrery doctor names a listing whose beacon on this network was not signed by its node key, apart from one not on chain', () => {
    const near = [{ name: 'Ironbridge Compute', url: 'http://192.168.1.20:7070' }];
    assert.equal(lanDoctorLine({ listening: '0.0.0.0:7373', heard: 3, unsigned: ['Halo Compute'], unlisted: 1 }, near), 'listening on 0.0.0.0:7373 (UDP): 3 listings heard on this network, 1 reached there directly: Ironbridge Compute at http://192.168.1.20:7070; the other 2 not used: Halo Compute: the beacon was not signed by the node key on its listing, so it is not followed; 1 not a listing on chain');
    assert.equal(lanDoctorLine({ listening: '0.0.0.0:7373', heard: 2, unsigned: [], unlisted: 1 }, near), 'listening on 0.0.0.0:7373 (UDP): 2 listings heard on this network, 1 reached there directly: Ironbridge Compute at http://192.168.1.20:7070; the other 1 not used: 1 not a listing on chain');
    assert.equal(lanDoctorLine({ listening: '0.0.0.0:7373', heard: 2 }, near), 'listening on 0.0.0.0:7373 (UDP): 2 listings heard on this network, 1 reached there directly: Ironbridge Compute at http://192.168.1.20:7070; the other 1 not used (no such listing on chain, or not signed by the node key on it)');
  });

  it('a refusal just after the router starts listening on its network says to try again in a moment, and nothing later on', () => {
    assert.deepEqual(lanJustListening(4_000, 15_000), { note: '; this router started listening on its network 4 s ago and nodes there say where they are every 15 s, so try again in a moment', retryAfter: 11 });
    assert.equal(lanJustListening(14_900, 15_000)?.retryAfter, 1);
    assert.equal(lanJustListening(15_000, 15_000), null);
    assert.equal(lanJustListening(60_000, 15_000), null);
  });

  it('orrery doctor suggests --lan-first or --lan-only when nodes are reached on this network and neither is on', () => {
    assert.equal(lanHintLine(1, false, false), 'add --lan-first to ask that node first for the models it serves, or --lan-only to keep every request on this network (one request at a time: :lan on the model, or x-orrery-lan-only: 1)');
    assert.ok(lanHintLine(2, false, false)?.startsWith('add --lan-first to ask those 2 nodes first for the models they serve'));
    assert.equal(lanHintLine(0, false, false), null);
    assert.equal(lanHintLine(1, true, false), null);
    assert.equal(lanHintLine(1, false, true), null);
  });
});

describe('routers on one network sharing what they heard there', () => {
  it('passes on the nodes\' own signed beacons, which a reader still checks against the node key', () => {
    const now = Date.now();
    const b = signBeacon(listing, 'http://192.168.1.20:7070', now, sign);
    const got = readLanShare(JSON.parse(JSON.stringify({ lan: 1, beacons: [b] })));
    assert.deepEqual(got, [b]);
    assert.equal(beaconSigned(got[0], node.publicKey), true);
    const made = { ...b, url: 'http://192.168.1.66:7070' };
    const [forged] = readLanShare({ lan: 1, beacons: [made] });
    assert.equal(beaconSigned(forged, node.publicKey), false);
  });

  it('reads nothing from anything else, and at most what one router keeps', () => {
    assert.deepEqual(readLanShare(null), []);
    assert.deepEqual(readLanShare({ beacons: [] }), []);
    assert.deepEqual(readLanShare({ lan: 2, beacons: [signBeacon(listing, 'http://192.168.1.20:7070', Date.now(), sign)] }), []);
    assert.deepEqual(readLanShare({ lan: 1, beacons: 'x' }), []);
    const now = Date.now();
    const router = signRouterBeacon(node.publicKey.toBase58(), 'http://192.168.1.30:17171', now, sign);
    assert.deepEqual(readLanShare({ lan: 1, beacons: [router, { lan: 1, listing: 'nope', url: 'http://x', at: now, sig: 'a' }] }), []);
    const many = Array.from({ length: LAN_MAX_HEARD + 10 }, (_, i) => signBeacon(Keypair.generate().publicKey.toBase58(), `http://192.168.1.${(i % 250) + 1}:7070`, now, sign));
    assert.equal(readLanShare({ lan: 1, beacons: many }).length, LAN_MAX_HEARD);
  });

  it('feeds a listener the same way a datagram would, keeping only the newer word', () => {
    const lan = new LanListener();
    const now = Date.now();
    const older = signBeacon(listing, 'http://192.168.1.20:7070', now - 5_000, sign);
    const newer = signBeacon(listing, 'http://192.168.1.21:7070', now - 1_000, sign);
    assert.ok(lan.take(JSON.stringify(newer), now));
    for (const b of readLanShare({ lan: 1, beacons: [older] })) assert.equal(lan.take(JSON.stringify(b), now), null);
    assert.equal(lan.fresh(now)[0].url, 'http://192.168.1.21:7070');
  });
});

describe('saying which nodes routers on this network passed on', () => {
  it('doctor, the console and the agent tool count them, and say nothing when none were', async () => {
    const { lanBits } = await import('../src/router/console.ts');
    const { lanStatusText } = await import('../src/mcp.ts');
    const lan = { listening: '0.0.0.0:7071', heard: 3, nodes: 1, shared: 2 };
    assert.match(lanDoctorLine(lan, [{ name: 'Halo', url: 'http://192.168.1.20:7070' }]), /^listening on 0\.0\.0\.0:7071 \(UDP\): 3 listings heard on this network \(2 passed on by routers met here, each beacon checked against the node key on chain\), 1 reached there directly: Halo at /);
    assert.equal(lanBits({ lan })[0], 'listening on 0.0.0.0:7071 for nodes on this network: 3 heard (2 passed on by routers met here), 1 reached there directly');
    assert.match(lanStatusText(lan), /; 2 passed on by routers met here/);
    const none = { ...lan, shared: 0 };
    assert.doesNotMatch(lanDoctorLine(none, []), /passed on/);
    assert.doesNotMatch(lanBits({ lan: none })[0], /passed on/);
    assert.doesNotMatch(lanStatusText(none), /passed on/);
  });
});

describe('saying which router passed a node on', () => {
  it('the listener keeps the router a beacon came from until the node is heard here, and forgets it with the beacon', () => {
    const lan = new LanListener();
    const now = Date.now();
    const other = 'http://192.168.1.30:17171';
    assert.ok(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.20:7070', now - 3_000, sign)), now, other));
    assert.equal(lan.passedOnBy(listing), other);
    assert.ok(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.20:7070', now - 1_000, sign)), now));
    assert.equal(lan.passedOnBy(listing), null);
    assert.ok(lan.take(JSON.stringify(signBeacon(listing, 'http://192.168.1.20:7070', now - 500, sign)), now, other));
    lan.fresh(now + LAN_FRESH_MS + 1_000);
    assert.equal(lan.passedOnBy(listing), null);
    assert.equal(lan.passedOnBy('nope'), null);
  });

  it('doctor and the console name that router beside the node', async () => {
    const { foundCap } = await import('../src/router/console.ts');
    const line = lanDoctorLine({ listening: '0.0.0.0:7071', heard: 1, shared: 1 }, [{ name: 'Halo', url: 'http://192.168.1.20:7070', from: 'http://192.168.1.30:17171' }]);
    assert.match(line, /1 reached there directly: Halo at http:\/\/192\.168\.1\.20:7070 \(passed on by the router at http:\/\/192\.168\.1\.30:17171\)$/);
    assert.doesNotMatch(lanDoctorLine({ listening: '0.0.0.0:7071', heard: 1 }, [{ name: 'Halo', url: 'http://192.168.1.20:7070', from: null }]), /passed on/);
    const cap = foundCap({ found: 'rpc', lan: { url: 'http://192.168.1.20:7070' }, lanFrom: 'http://192.168.1.30:17171' });
    assert.ok(cap.includes('on this network \u00b7 192.168.1.20:7070 \u00b7 passed on by the router at 192.168.1.30:17171</span>'));
    assert.ok(!foundCap({ lan: { url: 'http://192.168.1.20:7070' }, lanFrom: null }).includes('passed on'));
    assert.ok(foundCap({ lan: { url: 'http://x' }, lanFrom: 'http://<b>' }).includes('&lt;b&gt;'));
  });
});

describe('saying what each router met on this network passes on', () => {
  it('doctor and peers say how many nodes a router met here passed on, or that it did not answer, and nothing for other peers', () => {
    const now = Date.now();
    const peer = { url: 'http://192.168.1.30:17171', pinned: true, by: 'K'.repeat(44), signed: true, nodes: 0, refused: null, at: now, via: 'this network' };
    assert.match(peerLine({ ...peer, lanShared: 2 }, now), /, met through this network; passed on 2 nodes it heard on this network/);
    assert.match(peerLine({ ...peer, lanShared: 1 }, now), /; passed on 1 node it heard on this network/);
    assert.match(peerLine({ ...peer, lanShared: null }, now), /; did not answer \/orrery\/lan, so the nodes it heard on this network are not passed on here/);
    assert.doesNotMatch(peerLine({ ...peer, via: null }, now), /orrery\/lan|passed on/);
  });
});

describe('a node seeing which routers on its network lean on it', () => {
  it('counts answers by the router\u2019s key, hardest-leaning first, and says so in provider status and the console', () => {
    const a = { to: '192.168.1.255:7071', url: 'http://192.168.1.20:7070', sent: 0, at: null } as Parameters<typeof leanOn>[0];
    assert.equal(lanLeaningLine(a), null);
    assert.equal(lanLeaningSentence(a), '');
    const r1 = 'A'.repeat(40) + 'wxyz';
    const r2 = 'B'.repeat(40) + 'ijkl';
    leanOn(a, r2, 1_000);
    leanOn(a, r1, 2_000);
    leanOn(a, r1, 3_000);
    leanOn(a, r1, 4_000);
    assert.deepEqual(a.leaning, [{ router: r1, answered: 3, at: 4_000 }, { router: r2, answered: 1, at: 1_000 }]);
    assert.equal(lanLeaningLine(a), '  on this network       2 routers here lean on it: AAAA\u2026wxyz (3 answers), BBBB\u2026ijkl (1 answer)');
    assert.equal(lanLeaningSentence(a), '2 routers on this network lean on this node: AAAA\u2026wxyz (3 answers), BBBB\u2026ijkl (1 answer).');
    for (let i = 0; i < 5; i++) leanOn(a, `${i}`.repeat(44), 5_000 + i);
    assert.match(lanLeaningLine(a)!, /^  on this network {7}7 routers here lean on it: AAAA\u2026wxyz \(3 answers\), 4444\u20264444 \(1 answer\), 3333\u20263333 \(1 answer\), and 4 more$/);
    assert.equal(a.leaning!.at(-1)!.router, r2);
    assert.ok(lanLeaningSentence(a).endsWith(', and 4 more.'));
    for (let i = 0; i < LAN_MAX_ROUTERS + 10; i++) leanOn(a, `k${i}`.padEnd(44, 'x'), 10_000 + i);
    assert.equal(a.leaning!.length, LAN_MAX_ROUTERS);
    assert.equal(a.leaning![0].router, r1);
  });
});

describe('a node seeing which routers leaning on it hold $OREY', () => {
  it('counts the answers each got at a holder price, and says which routers hold $OREY in provider status and the console', async () => {
    const { leaningHeldBit } = await import('../src/lan.ts');
    const a = { to: '192.168.1.255:7071', url: 'http://192.168.1.20:7070', sent: 0, at: null } as Parameters<typeof leanOn>[0];
    const r1 = 'A'.repeat(40) + 'wxyz';
    const r2 = 'B'.repeat(40) + 'ijkl';
    leanOn(a, r1, 1_000, 3_500);
    leanOn(a, r1, 2_000);
    leanOn(a, r1, 3_000, 3_500);
    assert.deepEqual(a.leaning, [{ router: r1, answered: 3, at: 3_000, held: 2 }]);
    assert.equal(lanLeaningLine(a), '  on this network       1 router here leans on it, holding $OREY: AAAA\u2026wxyz (3 answers, 2 at the $OREY holder price)');
    assert.equal(lanLeaningSentence(a), '1 router on this network leans on this node, holding $OREY: AAAA\u2026wxyz (3 answers, 2 at the $OREY holder price).');
    leanOn(a, r2, 4_000);
    assert.equal(lanLeaningLine(a), '  on this network       2 routers here lean on it, 1 of them holding $OREY: AAAA\u2026wxyz (3 answers, 2 at the $OREY holder price), BBBB\u2026ijkl (1 answer)');
    leanOn(a, r2, 5_000, 1_000);
    assert.equal(lanLeaningSentence(a), '2 routers on this network lean on this node, all 2 holding $OREY: AAAA\u2026wxyz (3 answers, 2 at the $OREY holder price), BBBB\u2026ijkl (2 answers, 1 at the $OREY holder price).');
    assert.equal(leaningHeldBit([{}, {}]), '');
  });
});

describe('a router saying the key nodes on its network know it by', () => {
  it('names its session key, the one a node lists among the routers leaning on it, and nothing without one', () => {
    assert.equal(lanKnownAsLine('9cqq' + 'x'.repeat(36) + 'RHHn'), 'nodes here know this router by its session key 9cqq\u2026RHHn: orrery provider status on a node lists the routers leaning on it by that key');
    assert.equal(lanKnownAsLine(undefined), null);
    assert.equal(lanKnownAsLine(''), null);
  });
});

describe('doctor pointing at the near route', () => {
  it('says :near asks the nodes here first one request at a time, only while neither --lan-first nor --lan-only is on', () => {
    assert.equal(nearHintLine(1, false, false), ':near on a model asks that node first for one request and still lets the rest answer a model it does not serve (x-orrery-route: near; agents use it in orrery mcp)');
    assert.equal(nearHintLine(2, false, false), ':near on a model asks those 2 nodes first for one request and still lets the rest answer a model they do not serve (x-orrery-route: near; agents use it in orrery mcp)');
    assert.equal(nearHintLine(0, false, false), null);
    assert.equal(nearHintLine(1, true, false), null);
    assert.equal(nearHintLine(1, false, true), null);
  });
});

describe('a node saying which router on its network asked it last', () => {
  it('names the router that asked most recently, not the one that asked most, and how long ago', () => {
    const a = { to: '192.168.1.255:7071', url: 'http://192.168.1.20:7070', sent: 0, at: null } as Parameters<typeof leanOn>[0];
    assert.equal(lanLastAskedLine(a), null);
    assert.equal(lanLastAskedSentence(a, 0), '');
    const busy = 'A'.repeat(40) + 'wxyz';
    const recent = 'B'.repeat(40) + 'ijkl';
    leanOn(a, busy, 1_000);
    leanOn(a, busy, 2_000);
    leanOn(a, recent, 3_000);
    assert.equal(lanLastAskedLine(a, 3_000 + 30_000), '  on this network       last asked by BBBB\u2026ijkl under a minute ago');
    assert.equal(lanLastAskedLine(a, 3_000 + 7 * 60_000 + 5_000), '  on this network       last asked by BBBB\u2026ijkl 7 min ago');
    assert.equal(lanLastAskedSentence(a, 3_000 + 2 * 60_000), 'Last asked on this network by BBBB\u2026ijkl, 2 min ago.');
  });
});

describe('doctor counting the near route', () => {
  it('says how many requests asked :near and how many a node here answered, and nothing before the first', () => {
    assert.equal(nearAnsweredLine({ asked: 2, here: 1 }), '2 requests asked with :near since the router started, 1 answered by a node on this network and 1 by the rest');
    assert.equal(nearAnsweredLine({ asked: 1, here: 1 }), '1 request asked with :near since the router started, 1 answered by a node on this network');
    assert.equal(nearAnsweredLine({ asked: 0, here: 0 }), null);
    assert.equal(nearAnsweredLine(undefined), null);
  });
});

describe('the router console counting the near route', () => {
  it('says how many requests asked :near and how many a node here answered', async () => {
    const { nearBit } = await import('../src/router/console.ts');
    assert.equal(nearBit({ lan: { near: { asked: 2, here: 1 } } }), ':near: 2 requests asked, 1 answered on this network, 1 by the rest');
    assert.equal(nearBit({ lan: { near: { asked: 1, here: 1 } } }), ':near: 1 request asked, 1 answered on this network');
    assert.equal(nearBit({ lan: { near: { asked: 0, here: 0 } } }), '');
    assert.equal(nearBit({ lan: null }), '');
    assert.equal(nearBit({}), '');
  });
});

describe('doctor pointing agents at orrery mcp --near', () => {
  it('names the flag while a node is reached here and neither --lan-first nor --lan-only is on', () => {
    assert.equal(mcpNearHintLine(1, false, false), 'for agents: start orrery mcp with --near and every call they make goes by the near route, without their naming it');
    assert.equal(mcpNearHintLine(0, false, false), null);
    assert.equal(mcpNearHintLine(1, true, false), null);
    assert.equal(mcpNearHintLine(1, false, true), null);
  });
});

describe('orrery lan --watch and orrery peers --watch timing', () => {
  it('draws every 5 s by default, keeps --every between 1 s and 5 min, and heads each frame with the UTC time', async () => {
    const { watchEvery, watchHead } = await import('../src/doctor.ts');
    assert.equal(watchEvery(undefined), 5);
    assert.equal(watchEvery('1'), 1);
    assert.equal(watchEvery('0.5'), 1);
    assert.equal(watchEvery('30'), 30);
    assert.equal(watchEvery('999'), 300);
    assert.equal(watchEvery('soon'), 5);
    assert.equal(watchHead(1, new Date('2026-12-04T08:10:05.250Z')), '08:10:05 UTC, every 1 s (Ctrl-C to stop)');
    assert.equal(watchHead(5, new Date('2026-12-04T23:59:59Z')), '23:59:59 UTC, every 5 s (Ctrl-C to stop)');
  });
});

describe('what your $OREY holder price took off the answers on your own network since the router started', () => {
  it('puts the saving beside the holder count in orrery lan and orrery doctor, the console and the mcp status tool', async () => {
    const { lanAnsweredLine: answered } = await import('../src/doctor.ts');
    const { lanBits } = await import('../src/router/console.ts');
    const { holderStatusText } = await import('../src/mcp.ts');
    const at = ' answered by nodes at their address on this network since the router started';
    assert.equal(answered(12, 3, '0.000018'), '12 requests' + at + '; 3 of them at your $OREY holder price, $0.000018 off');
    assert.equal(answered(1, 1, '0.000004'), '1 request' + at + '; that one at your $OREY holder price, $0.000004 off');
    assert.equal(answered(4, 0, '0.000018'), '4 requests' + at);
    assert.equal(answered(2, 2), '2 requests' + at + '; all 2 at your $OREY holder price');
    const bits = lanBits({ lan: { listening: '0.0.0.0:7400', heard: 1, nodes: 1, answered: 2, held: 1, saved: '0.000004' } } as Parameters<typeof lanBits>[0]);
    assert.ok(bits[0].endsWith(', 2 requests answered there (1 at your $OREY holder price, $0.000004 off)'), bits[0]);
    assert.equal(holderStatusText({ holderHere: [{ name: 'Halo Compute', off: 3500 }], held: 1, saved: '0.000004' }), 'this network: your $OREY gets the holder price here at Halo Compute (\u221235%); :near asks it first; 1 answer here came at it since the router started, $0.000004 off');
  });
});

describe('orrery lan --json', () => {
  it('gives the router\u2019s lan block, the holder maps here by whether they let this wallet in, and the lines orrery lan prints', async () => {
    const { lanJson, lanReport } = await import('../src/doctor.ts');
    const peer = (url: string, more: Record<string, unknown>) => ({ url, pinned: true, by: null, signed: true, nodes: 1, refused: null, ...more });
    const status = {
      lan: { listening: '0.0.0.0:7400', heard: 2, answered: 3, held: 1, saved: '0.000004', refused: 0 },
      peers: [peer('http://192.168.1.30:8787', { lanHolderIn: true }), peer('http://192.168.1.31:8787', { lanHoldersOnly: true }), peer('http://192.168.1.32:8787', {})],
    } as unknown as Parameters<typeof lanJson>[0];
    const j = lanJson(status, 1_800_000_000_000);
    assert.deepEqual(j.lan, status.lan);
    assert.deepEqual(j.holderMaps, { letIn: ['http://192.168.1.30:8787'], keptOut: ['http://192.168.1.31:8787'] });
    assert.deepEqual(j.lines, lanReport(status, 1_800_000_000_000));
    assert.ok(j.lines.some((l) => l.includes('$0.000004 off')), j.lines.join(' | '));
    assert.deepEqual(lanJson({} as Parameters<typeof lanJson>[0]).holderMaps, { letIn: [], keptOut: [] });
    assert.equal(lanJson({} as Parameters<typeof lanJson>[0]).lan, null);
  });
});

describe('a node on your network, on what its holder price took off for each router', () => {
  it('keeps the sum on the router leaning on it and says it in provider status and the console', async () => {
    const { leanOn, lanLeaningLine, lanLeaningSentence } = await import('../src/lan.ts');
    const a = { to: '255.255.255.255:7400', url: 'http://192.168.1.20:7070', sent: 1, at: null } as Parameters<typeof leanOn>[0];
    const key = 'Rout3rKey1111111111111111111111111111111111';
    leanOn(a, key, 1_000, 3500, 4n);
    leanOn(a, key, 2_000, 0, 0n);
    leanOn(a, key, 3_000, 3500, 3n);
    assert.equal(a.leaning?.[0].saved, '0.000007');
    assert.equal(a.leaning?.[0].held, 2);
    assert.equal(lanLeaningLine(a), '  on this network       1 router here leans on it, holding $OREY: Rout\u20261111 (3 answers, 2 at the $OREY holder price, $0.000007 off)');
    assert.equal(lanLeaningSentence(a), '1 router on this network leans on this node, holding $OREY: Rout\u20261111 (3 answers, 2 at the $OREY holder price, $0.000007 off).');
    const b = { to: '255.255.255.255:7400', url: 'http://192.168.1.20:7070', sent: 1, at: null } as Parameters<typeof leanOn>[0];
    leanOn(b, key, 1_000, 3500, 0n);
    assert.equal(b.leaning?.[0].saved, undefined);
    assert.equal(lanLeaningLine(b), '  on this network       1 router here leans on it, holding $OREY: Rout\u20261111 (1 answer, 1 at the $OREY holder price)');
    assert.equal(lanLeaningSentence({ leaning: [{ router: key, answered: 1, held: 1, saved: '<b>1</b>' }] }), '1 router on this network leans on this node, holding $OREY: Rout\u20261111 (1 answer, 1 at the $OREY holder price).');
  });
});

describe('x-orrery-holder-only, when no node serving the model gives the wallet its holder price', () => {
  it('says so and how many nodes serve it at the list price', () => {
    assert.equal(holderOnlyRefusal('llama-3.3-70b', 'OREY', 2), "no node serving llama-3.3-70b gives this router's wallet its $OREY holder price, and a holder-only request asks only nodes that do: the 2 nodes serving it at the list price were not asked");
    assert.equal(holderOnlyRefusal('qwen3-32b', 'OREY', 1), "no node serving qwen3-32b gives this router's wallet its $OREY holder price, and a holder-only request asks only nodes that do: the node serving it at the list price was not asked");
  });
});

describe(':holder on the model name', () => {
  it('asks for holder-price nodes only, beside the other suffixes, and leaves a model\'s own name alone', () => {
    assert.deepEqual(stripHolder('gemma-3-27b:holder'), { raw: 'gemma-3-27b', holder: true });
    assert.deepEqual(stripHolder('gemma-3-27b:HOLDER:cheap'), { raw: 'gemma-3-27b:cheap', holder: true });
    assert.deepEqual(stripHolder('qwen3-32b:lan:holder'), { raw: 'qwen3-32b:lan', holder: true });
    assert.deepEqual(stripHolder('qwen3-32b:holder:lan:fast'), { raw: 'qwen3-32b:lan:fast', holder: true });
    assert.deepEqual(stripHolder('qwen2.5:7b'), { raw: 'qwen2.5:7b', holder: false });
    assert.deepEqual(stripHolder('acme:holder:v2'), { raw: 'acme:holder:v2', holder: false });
    assert.deepEqual(stripHolder('holder'), { raw: 'holder', holder: false });
  });
});

describe('a quote asked with :holder', () => {
  it('names the nodes a holder-only request would ask, at the holder price beside the list price', () => {
    assert.equal(holderOnlyQuoteLine('gemma-3-27b', 'OREY', [{ name: 'Lantern', off: 3500, full: 640n, paid: 416n }], 2),
      'with :holder: only the node giving this wallet its $OREY holder price is asked: Lantern \u221235%, $0.000416 instead of $0.000640; the 2 nodes serving it at the list price are not asked');
    assert.equal(holderOnlyQuoteLine('gemma-3-27b', 'OREY', [{ name: 'A', off: 2000, full: 1000n, paid: 800n }, { name: 'B', off: 3500, full: 1000n, paid: 650n }], 0),
      'with :holder: only the 2 nodes giving this wallet its $OREY holder price are asked: A \u221220%, $0.000800 instead of $0.001000; B \u221235%, $0.000650 instead of $0.001000');
    assert.equal(holderOnlyQuoteLine('llama-3.3-70b', 'OREY', [], 1),
      'with :holder: no node serving llama-3.3-70b gives this wallet its $OREY holder price, so a holder-only request is refused; the node serving it at the list price is not asked');
  });
});

describe('a holder-only refusal, naming where the wallet does get its holder price', () => {
  it('lists up to five models of the same kind, then how many more', () => {
    const head = "no node serving llama-3.3-70b gives this router's wallet its $OREY holder price, and a holder-only request asks only nodes that do: the 2 nodes serving it at the list price were not asked";
    assert.equal(holderOnlyRefusal('llama-3.3-70b', 'OREY', 2, ['gemma-3-27b']), `${head}; this wallet gets its holder price on gemma-3-27b`);
    assert.equal(holderOnlyRefusal('llama-3.3-70b', 'OREY', 2, ['a', 'b', 'c']), `${head}; this wallet gets its holder price on a, b and c`);
    assert.equal(holderOnlyRefusal('llama-3.3-70b', 'OREY', 2, ['a', 'b', 'c', 'd', 'e', 'f', 'g']), `${head}; this wallet gets its holder price on a, b, c, d, e and 2 more`);
    assert.equal(holderOnlyRefusal('llama-3.3-70b', 'OREY', 2, []), head);
  });
});

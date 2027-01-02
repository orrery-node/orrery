// orrerynode.com/vpn: a question drawn as a postcard, what a VPN changes on it and what locking it does.
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { signerOf } from '../src/keys.ts';
import { newEnclaveKey, wireMessage } from '../src/seal.ts';
import { cityOf, LEARNS, lockedFor, onOneLine, SAMPLE, told } from '../../web/src/lib/postcard.ts';
import { BOX_CHARS } from '../../web/src/lib/sealbox.ts';
import { visitorOf } from '../../web/src/lib/visitor.ts';

const src = (f: string) => readFileSync(new URL(`../../web/src/${f}`, import.meta.url), 'utf8');

describe('a question on a postcard', () => {
  it('says what each switch changes, and never that a VPN hides the words', () => {
    const all = [false, true].flatMap((vpn) => [false, true].map((locked) => told({ vpn, locked }, 'Lisbon', 'Node A')));
    assert.equal(new Set(all.map((t) => t.lead)).size, 4);
    const on = told({ vpn: true, locked: false }, 'Lisbon', null);
    assert.match(`${on.lead} ${on.is} ${on.why}`, /One line changed\..*postmark still says Lisbon.*words and the account/);
    assert.doesNotMatch(told({ vpn: true, locked: false }, null, null).why, /postmark/);
    // This site sees the address unless a VPN is on, and says so.
    assert.match(told({ vpn: false, locked: true }, null, 'Node A').why, /This site sees the address and a box/);
    for (const t of all) assert.doesNotMatch(`${t.lead} ${t.is} ${t.why}`, /anonymous|untraceable|nobody can read/i);
  });
  it('says who still reads every word: ChatGPT with a VPN on, and the computer that answers here', () => {
    assert.deepEqual(LEARNS.filter((l) => l.cells[2] === 'Every word').map((l) => l.who), ['ChatGPT', 'ChatGPT, with a VPN on', 'The computer that answers']);
  });
  it('puts the town of the time zone on the postmark, and nothing where there is none', () => {
    assert.deepEqual(['Asia/Seoul', 'America/Argentina/Buenos_Aires', 'America/Port-au-Prince', 'UTC', 'Etc/GMT+3', undefined, ''].map(cityOf), ['Seoul', 'Buenos Aires', 'Port-au-Prince', 'UTC', null, null, null]);
  });
  it('shows the address this site counts a visitor by, a long one by its first half', () => {
    const at = (ip: string) => onOneLine(visitorOf(new Headers({ 'cf-connecting-ip': ip })));
    assert.equal(at('203.0.113.24'), '203.0.113.24');
    assert.equal(at('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2:\u2026');
  });
});

describe('the lock on it', () => {
  const nodeKey = Keypair.generate(), { publicKey } = newEnclaveKey(), hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
  const node = { name: 'Node A', model: 'qwen3-14b', node: hex(nodeKey.publicKey.toBytes()), key: hex(publicKey), sig: hex(signerOf(nodeKey)(wireMessage(publicKey))) };
  const site = (nodes: unknown[], sent: string[] = []) => async (_: string, init: { body: string }) => { sent.push(init.body); return Response.json({ nodes }); };

  it('is the real one, as long for one word as for the whole card, and the site is asked for a key alone', async () => {
    const sent: string[] = [], a = await lockedFor('Hi', site([node], sent)), b = await lockedFor(SAMPLE.repeat(8), site([node], sent));
    assert.deepEqual([a.name, a.box.length, b.box.length], ['Node A', BOX_CHARS, BOX_CHARS]);
    assert.deepEqual(sent, ['{"to":null}', '{"to":null}']);
  });
  it('is not drawn with a key its computer did not sign, nor when nobody is up', async () => {
    await assert.rejects(lockedFor('Hi', site([{ ...node, sig: '00'.repeat(64) }])), /not signed by the node/);
    await assert.rejects(lockedFor('Hi', site([])), /No computer that takes a locked question is up/);
  });
});

describe('what the page asks this site for', () => {
  it('is the address alone, kept nowhere, and for nobody else\u2019s page', () => {
    const route = src('app/api/here/route.ts');
    assert.match(route, /fromElsewhere\(req\) \? notFromThere\(\) : Response\.json\(\{ from: visitorOf\(req\.headers\) \}, \{ headers: \{ 'cache-control': 'no-store' \} \}\)/);
    assert.doesNotMatch(route, /console|write|Map|Set\b/);
  });
  it('and the clock of the browser goes into none of it', () => {
    const card = src('components/Postcard.tsx');
    assert.equal(card.match(/resolvedOptions\(\)\.timeZone/g)?.length, 1);
    assert.deepEqual([...card.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]), ["'/api/here'", 'url']);
    assert.match(src('app/vpn/page.tsx'), /This page sent that nowhere/);
  });
  it('tells people that this site sees their address and how long the host keeps it', () => {
    assert.match(src('app/vpn/page.tsx'), /This site sees your address too\.[\s\S]*keeps it for 14 days/);
    assert.match(src('app/heard/page.tsx'), /href="\/vpn"/);
  });
});

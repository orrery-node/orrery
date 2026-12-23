import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { carrierLine, mayCarry, pickCarrier, joinAsk, joinedLines, joinListing, joinName, joinNeed, joinShort, joinWay, payAddress } from '../src/provider/join.ts';
import { draftConfig } from '../src/provider/init.ts';
import { qr, qrText } from '../src/qr.ts';
import { COMMANDS } from '../src/suggest.ts';

const WALLET = '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg', KEY = 'DFEz1111111111111111111111111111111111111111';
const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

describe('one command makes this computer a node', () => {
  it('takes the address the computer has, or the node it is reached through, and looks for one itself when neither is given', () => {
    assert.deepEqual(joinWay({}), {});
    assert.deepEqual(joinWay({ through: 'https://carrier.example.org' }), { through: 'https://carrier.example.org' });
    assert.deepEqual(joinWay({ publicUrl: 'https://gpu.example.org' }), { publicUrl: 'https://gpu.example.org' });
    assert.throws(() => joinWay({ publicUrl: 'https://a.example.org', through: 'https://b.example.org' }), /give one of the two/);
  });

  it('is reached through the nearest listed node with room, and never through one that has no address of its own', () => {
    const far = { name: 'Far', url: 'https://far.example.org', ms: 210, room: 9 }, near = { name: 'Near', url: 'https://near.example.org', ms: 34, room: 3 }, full = { name: 'Full', url: 'https://full.example.org', ms: 5, room: 0 };
    assert.equal(pickCarrier([far, null, full, near]), near);
    assert.equal(pickCarrier([full, null]), null);
    assert.equal(pickCarrier([]), null);
    assert.ok(mayCarry('https://near.example.org') && mayCarry('https://near.example.org/n'));
    assert.ok(!mayCarry(`https://near.example.org/n/${KEY}`) && !mayCarry(`https://near.example.org/n/${KEY}/`));
    assert.match(carrierLine(near, 12), /^asked 12 nodes on Solana for a way in: Near is 34 ms away and carries 3 more, so this one is reached through it\. It passes on sealed bytes and reads none of them$/);
  });

  it('names a node after its wallet when nobody named it', () => {
    assert.equal(joinName(undefined, WALLET), 'Node 8rti');
    assert.equal(joinName('  ', WALLET), 'Node 8rti');
    assert.equal(joinName(' Attic ', WALLET), 'Attic');
  });

  it('asks once, for what the listing and the payouts cost, less what is there already', () => {
    const need = joinNeed({ rent: 3_807_120, fund: 10_000_000, keep: 890_880 });
    assert.equal(need, 14_708_000);
    const ask = joinAsk({ wallet: WALLET, need, have: 0, fund: 10_000_000, keep: 890_880 });
    assert.match(ask, /^\nSend 0\.0148 SOL to this node\u2019s wallet and it goes live by itself:\n\n {2}8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg\n/);
    assert.match(ask, /0\.0039 SOL is the rent of its listing on Solana, paid once; 0\.0100 SOL goes to the node\u2019s key for the fees of its payouts; 0\.0009 SOL stays in the wallet, the least Solana lets one hold\. No USDC, nothing to stake\./);
    assert.match(joinAsk({ wallet: WALLET, need, have: 5_000_000, fund: 10_000_000, keep: 890_880 }), /Send 0\.0098 SOL .*\n[\s\S]*It has 0\.0050 SOL already\. /);
    assert.equal(joinShort(5_000_000, need), '0.0050 SOL is there; 0.0098 SOL more and it goes live');
    assert.equal(joinShort(need, need), '0.0148 SOL is there. Listing the node');
    // On Solana since December 9, 2026, at 2,575 lamports a byte: what the site and the guides tell people to send.
    const now = joinNeed({ rent: 547 * 2_575, fund: 10_000_000, keep: 128 * 2_575 });
    const said = joinShort(now, now);
    assert.equal(said, '0.0118 SOL is there. Listing the node');
    const at = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
    assert.ok(at('web/src/app/run/page.tsx').includes(`says: '${said}'`));
    for (const p of ['README.md', 'node/README.md', 'node/src/cli.ts', 'web/src/app/docs/page.tsx', 'web/src/app/run/page.tsx']) assert.match(at(p), /about 0\.012 SOL/, p);
    // Where people send an amount nobody worked out for them that day, it is one that was enough at the dearest rent too.
    for (const p of ['node/src/wallet.ts', 'web/src/lib/node-md.ts']) assert.match(at(p), /about 0\.015 SOL/, p);
    assert.ok(need <= 15_000_000);
    // What it asks for is never less than it needs: the amount is rounded up.
    assert.ok(Number(/amount=([\d.]+)$/.exec(payAddress(WALLET, need))![1]) * 1e9 >= need);
  });

  it('lists a new wallet, brings its own listing up to date, and leaves another node\u2019s alone', () => {
    const me = { nodeKey: KEY, wallet: WALLET };
    assert.deepEqual(joinListing(null, 'missing', me), { act: 'list' });
    assert.deepEqual(joinListing({ nodeKey: KEY }, 'listed', me), { act: 'none' });
    for (const state of ['closed', 'prices_changed', 'prices_pending', 'address_changed'] as const) assert.deepEqual(joinListing({ nodeKey: KEY }, state, me), { act: 'update' });
    const other = joinListing({ nodeKey: WALLET }, 'address_changed', me);
    assert.ok('problem' in other && other.problem.includes('already lists another node'));
  });

  it('writes the port it was given into the settings, so the next start is on the same one', () => {
    const found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['qwen3:8b'] } as unknown as Parameters<typeof draftConfig>[0];
    assert.equal(draftConfig(found, { listen: 9191 }).listen, 9191);
    assert.equal(draftConfig(found, {}).listen, 7272);
  });

  it('gives the node\u2019s own page to look at from a phone, and none on a network only this computer has', () => {
    const on = joinedLines({ listing: 'L1st', tx: 't', config: 'c', page: true });
    assert.equal(on[1], 'whether the network reaches it, from your phone too: orrerynode.com/address/L1st');
    assert.ok(!joinedLines({ listing: 'L1st', tx: 't', config: 'c' }).join('\n').includes('orrerynode.com'));
  });

  it('says the node is on Solana, and how to start it again', () => {
    const on = joinedLines({ listing: WALLET, tx: 'abc', config: '~/.orrery/provider.json' });
    assert.equal(on[0], `listed on Solana: ${WALLET}  tx abc`);
    assert.equal(on[1], 'its settings and prices are in ~/.orrery/provider.json. To start it again: orrery join');
    assert.equal(joinedLines({ listing: WALLET, config: 'x' }).length, 1);
  });

  it('makes nothing when there is no model server to serve', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'join-'));
    const env = { ...process.env, HOME: dir, ORRERY_HOME: join(dir, '.orrery') };
    const r = await new Promise<{ code: number; text: string }>((done) => execFile(process.execPath, ['--import', 'tsx', CLI, 'join', '--upstream', 'http://127.0.0.1:9/v1', '--rpc', 'http://127.0.0.1:9'], { env, cwd: fileURLToPath(new URL('..', import.meta.url)) }, (e, out, err) => done({ code: e ? Number(e.code) : 0, text: out + err })));
    assert.equal(r.code, 1);
    assert.ok(!existsSync(join(dir, '.orrery', 'wallet.json')) && !existsSync(join(dir, '.orrery', 'provider.json')), r.text);
    rmSync(dir, { recursive: true });
  });

  it('is in the help and among the commands', () => {
    assert.ok(COMMANDS.includes('join'));
    assert.match(readFileSync(CLI, 'utf8'), /\$\{CLI\} join {21}your computer becomes a node/);
  });
});

describe('the QR code a phone wallet reads', () => {
  // Read back by a scanner once, at every size from 5 to 230 bytes; these are the same squares.
  const sha = (t: string) => createHash('sha256').update(qr(t).map((row) => row.map((on) => (on ? '1' : '0')).join('')).join('\n')).digest('hex').slice(0, 16);

  it('draws the squares a scanner read back', () => {
    const size = (n: number) => 'solana:'.padEnd(n, 'aB3$xYz9').slice(0, n);
    assert.deepEqual([17, 53, 106, 134, 230].map((n) => [qr(size(n)).length, sha(size(n))]), [
      [21, '882d7840209c4c3c'], [29, '2c36d42df9334dbd'], [37, 'd864eaf58f6fc054'], [41, '0b1f125dc9c9c27e'], [53, '51507e048621a346'],
    ]);
    assert.equal(sha(`solana:${WALLET}?amount=0.0138`), '0b676ec6b3bb6f1f');
    assert.throws(() => qr('x'.repeat(231)), /more than this QR code holds/);
  });

  it('is black on white with a border, whatever the terminal\u2019s colours', () => {
    const lines = qrText(`solana:${WALLET}?amount=0.0138`).split('\n');
    const n = qr(`solana:${WALLET}?amount=0.0138`).length;
    assert.equal(lines.length, Math.ceil((n + 4) / 2));
    for (const l of lines) assert.match(l, new RegExp(`^\\x1b\\[38;5;16;48;5;231m[ \u2580\u2584\u2588]{${n + 4}}\\x1b\\[0m$`));
    assert.match(lines[0], /m +\x1b/);
  });
});

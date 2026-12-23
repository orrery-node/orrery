import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { ins, pda } from '../src/chain/program.ts';
import { cannotClose, closing, hasLeft, leaveLines, leftLines, STOP_IT } from '../src/leave.ts';
import { onLines } from '../src/provider/always.ts';
import { COMMANDS } from '../src/suggest.ts';
import { newWallet } from '../src/wallet.ts';

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const KEEP = 890_880;
const key = () => Keypair.generate().publicKey;

describe('orrery leave: what it does', () => {
  it('says only the steps that are left, in the order that loses nothing', () => {
    const at = key().toBase58();
    assert.deepEqual(leaveLines('Attic', at, { listing: 'open', runs: 'kept', waiting: 12_300n }), [
      `"Attic" leaves the network, listed as ${at}:`,
      '  1. its listing on Solana closes, so routers send it nothing new',
      '  2. it finishes the answers it is giving and stops, and no longer starts with this computer',
      '  3. what routers have signed to it is paid out to its wallet',
    ]);
    // A node somewhere else on this computer is stopped by whoever started it.
    assert.match(leaveLines('Attic', at, { listing: 'open', runs: 'elsewhere', waiting: 0n })[2], /once you stop it where it runs/);
    // Begun before and ended half way: what was done is not said again, and the amount is known once nothing runs.
    assert.deepEqual(leaveLines('Attic', at, { listing: 'closed', runs: 'no', waiting: 12_300n }).slice(1), ['  1. $0.012300 signed to it is paid out to its wallet']);
    // Set up and never listed: there is nothing on Solana to name.
    assert.deepEqual(leaveLines('Attic', at, { listing: 'none', runs: 'kept', waiting: 0n })[0], '"Attic" leaves the network:');
    assert.match(STOP_IT, /Ctrl-C in its window/);
  });

  it('knows a node that has left from one that has something left to do', () => {
    assert.equal(hasLeft({ listing: 'closed', runs: 'no', waiting: 0n }), true);
    assert.equal(hasLeft({ listing: 'none', runs: 'no', waiting: 0n }), true);
    assert.equal(hasLeft({ listing: 'open', runs: 'no', waiting: 0n }), false);
    assert.equal(hasLeft({ listing: 'closed', runs: 'kept', waiting: 0n }), false);
    assert.equal(hasLeft({ listing: 'closed', runs: 'elsewhere', waiting: 0n }), false);
    assert.equal(hasLeft({ listing: 'closed', runs: 'no', waiting: 1n }), false);
  });

  it('closes the listing with one instruction, paid by the wallet or, when that is empty, by the node\u2019s own key', () => {
    const wallet = key(), nodeKey = key();
    const byWallet = closing({ wallet, nodeKey, inWallet: 10_000_000, onKey: 0, keep: KEEP })!, byKey = closing({ wallet, nodeKey, inWallet: 0, onKey: 1_400_000, keep: KEEP })!;
    assert.equal(byWallet.by, 'wallet');
    assert.equal(byWallet.tx.feePayer!.toBase58(), wallet.toBase58());
    assert.equal(byKey.by, 'key');
    assert.equal(byKey.tx.feePayer!.toBase58(), nodeKey.toBase58());
    for (const { tx } of [byWallet, byKey]) {
      assert.equal(tx.instructions.length, 1);
      const [ix] = tx.instructions;
      assert.deepEqual(ix.data, ins.updateProvider(wallet, { active: false }).data);
      assert.ok(ix.keys.some((k) => k.pubkey.equals(pda.provider(wallet))) && ix.keys.some((k) => k.pubkey.equals(wallet) && k.isSigner), 'the wallet signs for its own listing');
    }
    // The address, the prices and the key in the listing stay: only whether it is open is written.
    assert.notDeepEqual(ins.updateProvider(wallet, { active: false }).data, ins.updateProvider(wallet, { active: true }).data);
  });

  it('asks for no more SOL than it takes when nobody can pay', () => {
    const wallet = key(), nodeKey = key();
    assert.equal(closing({ wallet, nodeKey, inWallet: 0, onKey: KEEP, keep: KEEP }), null);
    assert.equal(closing({ wallet, nodeKey, inWallet: 400_000, onKey: 0, keep: KEEP }), null);
    const line = cannotClose(wallet.toBase58(), 400_000, KEEP), send = Number(/Send (0\.\d+) SOL/.exec(line)![1]) * 1e9;
    assert.ok(line.includes(wallet.toBase58()) && line.endsWith('Nothing was changed'));
    // What it asks for is enough, and not a thousandth of a SOL more.
    assert.equal(closing({ wallet, nodeKey, inWallet: 400_000 + Math.round(send), onKey: 0, keep: KEEP })!.by, 'wallet');
    assert.ok(send < KEEP - 400_000 + 5_000 + 1_000, line);
  });

  it('ends with where the money is and the way back', () => {
    const o = { wallet: key().toBase58(), dir: '/home/a/.orrery', typed: 'npx -y orrery-node' };
    const paid = leftLines({ ...o, earned: 1_230_000n, held: 1_200_000n });
    assert.match(paid[0], /^left\. This node earned \$1\.23\d* while it was listed$/);
    assert.ok(paid[1].includes(o.wallet) && paid[1].endsWith('npx -y orrery-node withdraw --to <its Solana address>'));
    assert.match(paid[2], /nothing on this computer was deleted: .* are in \/home\/a\/\.orrery\. To come back: npx -y orrery-node join/);
    // One that earned nothing, or whose money was sent on already, is told neither.
    assert.deepEqual(leftLines({ ...o, earned: 0n, held: 0n }).map((l) => l.split(' ')[0]), ['left.', 'nothing']);
  });
});

describe('orrery leave: on a computer', () => {
  const run = (home: string, ...args: string[]) => new Promise<{ code: number; said: string }>((done) => {
    execFile(process.execPath, ['--import', 'tsx', CLI, 'leave', '--rpc', 'http://127.0.0.1:9/?api-key=secret', ...args], { env: { ...process.env, ORRERY_HOME: home, ORRERY_WALLET: '', HOME: home } }, (err, out, bad) => done({ code: err ? 1 : 0, said: `${out}${bad}` }));
  });
  const settings = (home: string, wallet: string) => {
    const at = join(home, 'provider.json');
    writeFileSync(at, JSON.stringify({ name: 'Attic', publicUrl: 'https://attic.example.com', settleMint: key().toBase58(), wallet: join(home, wallet), listen: 9, dataDir: join(home, 'provider'), upstream: { baseUrl: 'http://127.0.0.1:9/v1', apiKeyEnv: 'NOT_SET_HERE' }, models: [{ id: 'llama-3.1-8b', price: { input: 100_000, output: 200_000 }, context: 8192, maxOutput: 1024 }] }));
    return at;
  };
  const fresh = () => mkdtempSync(join(tmpdir(), 'orrery-leave-'));

  it('says what is missing before anything is asked of Solana, and changes nothing when Solana cannot be read', async () => {
    const [empty, other, set] = [fresh(), fresh(), fresh()];
    newWallet(join(other, 'w.json'));
    newWallet(join(other, 'another.json'));
    newWallet(join(set, 'w.json'));
    const at = settings(set, 'w.json');
    const [none, wrong, unread] = await Promise.all([run(empty), run(other, '--config', settings(other, 'w.json'), '--wallet', join(other, 'another.json')), run(set, '--config', at, '--yes')]);
    assert.match(none.said, /no node is set up here: there is no .*provider\.json\. --config <provider\.json> names another/);
    assert.match(wrong.said, /another\.json is not the one this node is listed under/);
    // The model server's key may be set in another terminal only, and the RPC is named without its path.
    assert.match(unread.said, /Solana could not be read through 127\.0\.0\.1:9 \(.+\)\. Nothing was changed/);
    assert.doesNotMatch(unread.said, /secret|NOT_SET_HERE/);
    assert.deepEqual([none, wrong, unread].map((r) => r.code), [1, 1, 1]);
  });

  it('is a command, and is named to everyone whose node the computer keeps on', () => {
    assert.ok(COMMANDS.includes('leave'));
    const on = onLines({ manager: 'systemd', typed: 'orrery', config: 'c', log: 'l', missing: [], user: 'a' });
    assert.ok(on.some((l) => /leave the network\s+orrery leave$/.test(l)));
  });
});

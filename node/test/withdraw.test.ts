import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { Keypair, SystemProgram, Transaction } from '@solana/web3.js';
import { ATA_PROGRAM, pda, TOKEN_PROGRAM } from '../src/chain/program.ts';
import { joinedLines } from '../src/provider/join.ts';
import { COMMANDS } from '../src/suggest.ts';
import { newWallet } from '../src/wallet.ts';
import { amountText, badDestination, howMuch, nobodyPays, tokenAccount, whereTo, whoPays, withdrawal } from '../src/withdraw.ts';

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const key = () => Keypair.generate().publicKey;
const wallet = key(), nodeKey = key(), mint = key();
const USDC = { mint, program: TOKEN_PROGRAM, symbol: 'USDC', decimals: 6 };
const plain = { owner: SystemProgram.programId, executable: false };

describe('orrery withdraw: where the money goes', () => {
  it('takes a Solana address and says what else was typed', () => {
    const at = key().toBase58();
    assert.equal(whereTo(` ${at} `).toBase58(), at);
    for (const none of [undefined, '', '--yes']) assert.throws(() => whereTo(none), /takes the address to send to: --to/);
    assert.throws(() => whereTo('0x52908400098527886E0F7030069857D2E4169EE7'), /another chain, such as Ethereum or Base/);
    // Too short, a letter Solana's alphabet leaves out, and one letter lost in the copying.
    for (const bad of ['orrery.sol', 'abc', `${at.slice(0, -1)}0`, at.slice(0, 20)]) assert.throws(() => whereTo(bad), /is not a Solana address/, bad);
  });

  it('refuses an address no wallet stands behind', () => {
    const no = (to = key(), on: Parameters<typeof badDestination>[1]['on'] = null) => badDestination(to, { wallet, nodeKey, on });
    assert.equal(no(), null, 'a wallet that never held anything');
    assert.equal(no(key(), plain), null);
    assert.match(no(wallet, plain)!, /is the wallet the money is in already/);
    assert.match(no(nodeKey, plain)!, /this node\u2019s own key, which only pays fees/);
    assert.match(no(mint, { owner: TOKEN_PROGRAM, executable: false })!, /a token or a token account, not a wallet/);
    assert.match(no(key(), { owner: TOKEN_2022_PROGRAM_ID, executable: false })!, /a token or a token account/);
    assert.match(no(ATA_PROGRAM, { owner: key(), executable: true })!, /belongs to a program/);
    assert.match(no(pda.config(), { owner: key(), executable: false })!, /belongs to a program/);
    // The address of an account that is not open yet has no key: what is sent there stays there.
    const account = getAssociatedTokenAddressSync(mint, key());
    assert.match(no(account)!, /no key belongs to, and nothing is there/);
    assert.equal(no(account, plain), null, 'a shared vault in use has no key either, and is a wallet');
  });

  it('sends everything, or the amount that was typed, to the last unit', () => {
    assert.equal(howMuch(undefined, 12_345_678n, USDC), 12_345_678n);
    assert.equal(howMuch('all', 5n, USDC), 5n);
    assert.equal(howMuch('12.345678', 12_345_678n, USDC), 12_345_678n);
    assert.equal(howMuch('$2', 12_345_678n, USDC), 2_000_000n);
    assert.equal(howMuch('0.5000000', 12_345_678n, USDC), 500_000n, 'zeros at the end are no decimals');
    assert.throws(() => howMuch('0.0000001', 5n, USDC), /has 6 decimals/);
    assert.throws(() => howMuch('13', 12_345_678n, USDC), /the wallet has 12\.345678 USDC, less than 13 USDC/);
    assert.throws(() => howMuch('0.0', 5n, USDC), /more than nothing/);
    for (const bad of ['-1', '1,5', '1e3', 'half', '.5', '']) assert.throws(() => howMuch(bad, 5_000_000n, USDC), /takes a number of USDC/, bad);
  });

  it('writes amounts the way people read them', () => {
    assert.deepEqual([4n, 0n, 1_000_000n, 1_234_500_000n].map((u) => amountText(u, USDC)), ['0.000004 USDC', '0 USDC', '1 USDC', '1,234.5 USDC']);
    assert.equal(amountText(3_000_000n, { symbol: 'X', decimals: 0 }), '3,000,000 X');
  });
});

describe('orrery withdraw: who pays for the transfer', () => {
  const keep = 128 * 2_575, opens = (165 + 128) * 2_575;
  it('the wallet when it can, else the node\u2019s key, and never one Solana would refuse', () => {
    assert.deepEqual(whoPays({ wallet: 5_000 + keep, key: 3_000_000, opens: 0, keep }), { by: 'wallet', cost: 5_000 });
    // Left with something, but less than the least an account may hold: refused by Solana. Left with nothing is fine.
    assert.equal(whoPays({ wallet: 5_001, key: null, opens: 0, keep }).by, null);
    assert.equal(whoPays({ wallet: 5_000, key: null, opens: 0, keep }).by, 'wallet');
    // A listing somebody else paid for leaves the wallet with nothing, and the key with 0.003 SOL.
    assert.deepEqual(whoPays({ wallet: 0, key: 3_000_000, opens, keep }), { by: 'key', cost: 10_000 + opens });
    assert.equal(whoPays({ wallet: 0, key: 10_000 + opens + keep - 1, opens, keep }).by, null);
    assert.equal(whoPays({ wallet: 0, key: null, opens: 0, keep }).by, null, 'no node on this computer');
  });

  it('says what is missing, and the way around it when an account has to be opened', () => {
    const first = nobodyPays({ wallet: 'W', have: 0, cost: 5_000 + opens, opens, keep, symbol: 'USDC' });
    assert.match(first, /has never held USDC on Solana, and opening its account costs 0\.000755 SOL/);
    assert.match(first, /Send 0\.001090 SOL to the node\u2019s wallet W and try again, or give an address that has held USDC before$/);
    assert.match(nobodyPays({ wallet: 'W', have: 2_000, cost: 5_000, opens: 0, keep, symbol: 'USDC' }), /^sending costs 0\.000005 SOL.* Send 0\.000333 SOL to/);
  });

  it('is one transaction: the account is opened if there is none, the amount moves, and both sign when the key pays', () => {
    const w = Keypair.generate(), k = Keypair.generate(), to = key();
    const tx = withdrawal({ wallet: w.publicKey, payer: k.publicKey, to, token: USDC, units: 7n });
    tx.recentBlockhash = key().toBase58();
    tx.sign(k, w);
    const read = Transaction.from(tx.serialize());
    assert.equal(read.feePayer!.toBase58(), k.publicKey.toBase58());
    assert.deepEqual(read.instructions.map((i) => i.programId.toBase58()), [ATA_PROGRAM.toBase58(), TOKEN_PROGRAM.toBase58()]);
    const [open, move] = read.instructions;
    assert.equal(open.data[0], 1, 'opened only when it is not there');
    assert.deepEqual(open.keys.slice(0, 4).map((a) => a.pubkey.toBase58()), [k.publicKey, tokenAccount(to, USDC), to, mint].map((a) => a.toBase58()));
    // TransferChecked names the mint and its decimals, so the chain refuses a wrong token or a wrong unit.
    assert.deepEqual([...move.data], [12, 7, 0, 0, 0, 0, 0, 0, 0, 6]);
    assert.deepEqual(move.keys.map((a) => a.pubkey.toBase58()), [tokenAccount(w.publicKey, USDC), mint, tokenAccount(to, USDC), w.publicKey].map((a) => a.toBase58()));
    // The same for a token of the newer program, whose accounts are at other addresses.
    const orey = { mint, program: TOKEN_2022_PROGRAM_ID, symbol: '$OREY', decimals: 6 };
    assert.notEqual(tokenAccount(to, orey).toBase58(), tokenAccount(to, USDC).toBase58());
    assert.equal(withdrawal({ wallet: w.publicKey, payer: w.publicKey, to, token: orey, units: 7n }).instructions[1].programId.toBase58(), TOKEN_2022_PROGRAM_ID.toBase58());
  });
});

describe('orrery withdraw: on a computer', () => {
  const run = (...args: string[]) => new Promise<{ code: number; said: string }>((done) => {
    const home = mkdtempSync(join(tmpdir(), 'orrery-withdraw-'));
    execFile(process.execPath, ['--import', 'tsx', CLI, 'withdraw', '--rpc', 'http://127.0.0.1:9/?api-key=secret', ...args], { env: { ...process.env, ORRERY_HOME: home, ORRERY_WALLET: '', HOME: home } }, (err, out, bad) => done({ code: err ? 1 : 0, said: `${out}${bad}` }));
  });

  it('checks what was typed before anything is asked of Solana, and says where it looked for the wallet', async () => {
    const at = key().toBase58();
    const [none, chain, token, noWallet, noConfig] = await Promise.all([run(), run('--to', '0x52908400098527886E0F7030069857D2E4169EE7'), run('--to', at, '--token', 'sol'), run('--to', at), run('--to', at, '--config', 'nowhere.json')]);
    assert.match(none.said, /withdraw takes the address to send to/);
    assert.match(chain.said, /another chain/);
    assert.match(token.said, /--token takes usdc or orey/);
    assert.match(noWallet.said, /there is no wallet at .*wallet\.json\. --wallet <file> names the one to send from/);
    assert.match(noConfig.said, /there is no node config at nowhere\.json/);
    assert.deepEqual([none, chain, token, noWallet, noConfig].map((r) => r.code), [1, 1, 1, 1, 1]);
  });

  it('needs nothing of the model server, whose key may be set in another terminal only', async () => {
    const home = mkdtempSync(join(tmpdir(), 'orrery-withdraw-')), at = join(home, 'provider.json');
    newWallet(join(home, 'w.json'));
    writeFileSync(at, JSON.stringify({ name: 'Attic', publicUrl: 'https://attic.example.com', settleMint: mint.toBase58(), wallet: join(home, 'w.json'), dataDir: join(home, 'provider'), upstream: { baseUrl: 'http://127.0.0.1:9/v1', apiKeyEnv: 'NOT_SET_HERE' }, models: [{ id: 'm', price: { input: 1, output: 1 } }] }));
    const asked = await run('--to', key().toBase58(), '--config', at, '--yes');
    assert.equal(asked.code, 1);
    assert.doesNotMatch(asked.said, /NOT_SET_HERE|upstream/);
    // As far as asking Solana. The RPC is named without its path, where its key usually is.
    assert.match(asked.said, /^Solana could not be read through 127\.0\.0\.1:9 \(.+\)\. Nothing was sent$/m);
    assert.doesNotMatch(asked.said, /secret/);
  });

  it('is told to everyone whose node just joined, with the file their money is in', () => {
    assert.ok(COMMANDS.includes('withdraw'));
    const on = joinedLines({ listing: 'L', tx: 't', config: 'c', wallet: '/home/a/.orrery/wallet.json', typed: 'npx -y orrery-node' });
    assert.ok(on.includes('what it earns is paid in USDC to /home/a/.orrery/wallet.json. To send it on to a wallet of yours: npx -y orrery-node withdraw --to <its Solana address>'));
  });
});

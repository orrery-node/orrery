import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { BillBook, billLines, billsIn, checkBill, parseBillFile, readBill, totalOf, type BillAnswer, type BillLine } from '../src/bill.ts';
import { ACCOUNT, programId } from '../src/chain/program.ts';
import { decodeVoucher } from '../src/chain/voucher.ts';
import { Channels } from '../src/router/channels.ts';
import { nextUsageHash, ZERO_HASH, type UsageRecord } from '../src/usage.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'orrery-bill-'));
const NODE = Keypair.generate().publicKey.toBase58(), CHANNEL = Keypair.generate().publicKey.toBase58();
const answer = (i: number, cost = 100n + BigInt(i)): UsageRecord => ({ requestId: `r-${i}`, model: 'llama3.2:3b', inputTokens: 20 + i, outputTokens: 5 * i, cost });

/** A channel somebody pays answers through, and what its total and its hash were after each. */
function paid(book: BillBook, n: number, o: { from?: number; head?: Buffer; total?: bigint } = {}) {
  let head: Buffer = o.head ?? ZERO_HASH, total = o.total ?? 0n;
  const after = [{ head, total }];
  for (let i = o.from ?? 1; i < (o.from ?? 1) + n; i++) {
    const r = answer(i), next = nextUsageHash(head, r);
    book.write(CHANNEL, NODE, head, total, r, next, 1_000 + i);
    head = next; total += r.cost;
    after.push({ head, total });
  }
  return after;
}
const onSolana = (a: { head: Buffer; total: bigint }, deposit = 1_000_000n) => ({ redeemed: a.total < deposit ? a.total : deposit, deposit, usageHash: a.head });

describe('the bill behind a payment channel', () => {
  it('is the same as the hash on Solana, and says how much came after what was cashed', () => {
    const dir = folder(), after = paid(new BillBook(dir), 9), lines = readBill(dir, CHANNEL);
    assert.deepEqual(billsIn(dir), [CHANNEL]);
    const check = checkBill(lines, onSolana(after[6]));
    assert.equal(check.state, 'same');
    assert.deepEqual(check, { state: 'same', answers: 6, units: after[6].total, from: 0n, head: after[6].head.toString('hex'), later: { answers: 3, units: after[9].total - after[6].total } });
    assert.deepEqual(totalOf(lines), { answers: 9, units: after[9].total });
    assert.equal(statSync(join(dir, `${CHANNEL}.jsonl`)).mode & 0o777, 0o600, 'only the owner of the computer can read it');
  });

  it('waits for the first cash-out instead of calling it wrong', () => {
    const dir = folder(), after = paid(new BillBook(dir), 3);
    assert.deepEqual(checkBill(readBill(dir, CHANNEL), onSolana(after[0])), { state: 'uncashed', later: { answers: 3, units: after[3].total } });
  });

  it('is still the same when the total went past the deposit and the program paid the deposit', () => {
    const dir = folder(), after = paid(new BillBook(dir), 5), check = checkBill(readBill(dir, CHANNEL), onSolana(after[5], after[5].total - 7n));
    assert.equal(check.state, 'same');
  });

  it('finds the line that was changed, taken out or put in', () => {
    const dir = folder(), after = paid(new BillBook(dir), 6), lines = readBill(dir, CHANNEL) as BillLine[], chain = onSolana(after[6]);
    const edit = (i: number, v: Partial<BillAnswer>) => lines.map((l, k) => (k === i ? { ...l, ...v } as BillLine : l));
    for (const v of [{ cost: '1' }, { model: 'gpt' }, { in: 1 }, { out: 9_999 }, { id: 'r-x' }, { head: '0'.repeat(16) }, { head: '' }]) assert.deepEqual(checkBill(edit(3, v), chain), { state: 'changed', line: 4 }, JSON.stringify(v));
    assert.deepEqual(checkBill(lines.filter((_, i) => i !== 2), chain), { state: 'changed', line: 3 });
    assert.deepEqual(checkBill([...lines.slice(0, 3), lines[2], ...lines.slice(3)], chain), { state: 'changed', line: 4 });
    assert.deepEqual(checkBill(lines.slice(1), chain), { state: 'changed', line: 1 }, 'a bill says where it starts');
  });

  it('and a bill written all over again does not make the hash either', () => {
    const real = folder(), fake = folder(), after = paid(new BillBook(real), 6);
    let head: Buffer = ZERO_HASH, total = 0n;
    const book = new BillBook(fake);
    for (let i = 1; i <= 6; i++) { const r = { ...answer(i), model: 'something cheaper' }, next = nextUsageHash(head, r); book.write(CHANNEL, NODE, head, total, r, next); head = next; total += r.cost; }
    const check = checkBill(readBill(fake, CHANNEL), onSolana(after[6]));
    assert.deepEqual(check, { state: 'different', head: head.toString('hex') });
    const said = billLines({ name: 'n', channel: CHANNEL, chain: onSolana(after[6]), check, total: totalOf(readBill(fake, CHANNEL)) });
    assert.equal(said.ok, false);
    assert.match(said.lines.join('\n'), /NOT THE SAME/);
  });

  it('begins again where another router with the same wallet left off, and proves its own part', () => {
    const dir = folder(), first = paid(new BillBook(dir), 3), elsewhere = nextUsageHash(first[3].head, answer(50));
    const second = paid(new BillBook(dir), 4, { from: 60, head: elsewhere, total: first[3].total + answer(50).cost }), lines = readBill(dir, CHANNEL);
    assert.equal(lines.filter((l) => l && 'start' in l).length, 2);
    const check = checkBill(lines, onSolana(second[4]));
    assert.deepEqual([check.state, check.state === 'same' && [check.answers, check.from]], ['same', [4, second[0].total]]);
    assert.deepEqual(checkBill(lines, onSolana(second[0])), { state: 'elsewhere', later: { answers: 4, units: second[4].total - second[0].total } }, 'cashed at a total none of these lines ends on');
  });

  it('goes on from its last line after a restart, and starts a new run after a line it could not write', () => {
    const dir = folder(), a = paid(new BillBook(dir), 2), b = paid(new BillBook(dir), 2, { from: 3, head: a[2].head, total: a[2].total });
    assert.equal(readBill(dir, CHANNEL).filter((l) => l && 'start' in l).length, 1, 'a restart is not a new run');
    const path = join(dir, `${CHANNEL}.jsonl`);
    writeFileSync(path, readFileSync(path, 'utf8').slice(0, -30));
    const c = paid(new BillBook(dir), 2, { from: 5, head: b[2].head, total: b[2].total }), check = checkBill(readBill(dir, CHANNEL), onSolana(c[2]));
    assert.deepEqual([check.state, check.state === 'same' && check.answers], ['same', 2], 'the half a line a crash left is not taken for a changed one');
  });

  it('stays whole when a new router takes over while the old one is still finishing', () => {
    const dir = folder(), old = new BillBook(dir), young = new BillBook(dir), a = paid(old, 2);
    const b = paid(young, 2, { from: 3, head: a[2].head, total: a[2].total }), late = nextUsageHash(a[2].head, answer(9));
    old.write(CHANNEL, NODE, a[2].head, a[2].total, answer(9), late);
    const c = paid(young, 2, { from: 5, head: b[2].head, total: b[2].total }), check = checkBill(readBill(dir, CHANNEL), onSolana(c[2]));
    assert.deepEqual([check.state, check.state === 'same' && [check.answers, check.from]], ['same', [2, b[2].total]]);
  });

  it('rolls over without losing its place', () => {
    const dir = folder(), book = new BillBook(dir, 900), after = paid(book, 12);
    assert.ok(existsSync(join(dir, `${CHANNEL}.jsonl.1`)));
    const lines = readBill(dir, CHANNEL), check = checkBill(lines, onSolana(after[12]));
    assert.equal(check.state, 'same');
    assert.ok(check.state === 'same' && check.answers >= 6 && check.units === after[12].total - check.from);
    assert.deepEqual(billsIn(dir), [CHANNEL]);
  });
});

const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const PAYER = Keypair.generate().publicKey;
const account = (a: { head: Buffer; total: bigint }, node = NODE) => Buffer.concat([Buffer.from(ACCOUNT.Channel), PAYER.toBuffer(), new PublicKey(node).toBuffer(), Buffer.alloc(32, 3), Buffer.alloc(32, 4), u64(7n), u64(1_000_000n), u64(a.total), a.head, u64(1_796_000_000n), u64(0n), Buffer.from([255])]);

/** A stand-in for Solana that holds these channels. */
async function chainOf(held: Map<string, Buffer>, use: (url: string) => Promise<void>) {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d)).on('end', () => {
      const q = JSON.parse(body) as { id: unknown; method: string; params: [string[]] };
      const value = q.method === 'getMultipleAccounts' ? q.params[0].map((k) => (held.has(k) ? { data: [held.get(k)!.toString('base64'), 'base64'], executable: false, lamports: 1, owner: programId().toBase58(), rentEpoch: 0 } : null)) : null;
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { context: { slot: 1 }, value } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  try { await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
}
const cwd = fileURLToPath(new URL('..', import.meta.url));
const orrery = (home: string, rpc: string, ...args: string[]) => new Promise<{ code: number | null; out: string; err: string }>((done) => {
  const p = spawn(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'bill', ...args, '--rpc', rpc], { cwd, env: { ...process.env, ORRERY_HOME: home } });
  let out = '', err = '';
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
  p.on('close', (code) => done({ code, out, err }));
});

describe('orrery bill', () => {
  it('compares, writes a file, and somebody with neither the wallet nor the router checks that file', async () => {
    const home = folder(), other = folder(), dir = join(home, 'router', 'bills');
    const after = paid(new BillBook(dir), 5), file = join(home, 'bill.json');
    await chainOf(new Map([[CHANNEL, account(after[4])]]), async (rpc) => {
      const mine = await orrery(home, rpc, '--out', file);
      assert.equal(mine.code, 0, mine.err);
      assert.match(mine.out, /the same\s+no line was added and none left out/);
      assert.match(mine.out, /since then\s+1 answer signed for and not cashed yet, \$0\.000105/);
      assert.ok(mine.out.includes(NODE) && mine.out.includes(CHANNEL));
      const theirs = await orrery(other, rpc, '--check', file);
      assert.equal(theirs.code, 0, theirs.err);
      assert.match(theirs.out, /this bill\s+[0-9a-f]{4} [0-9a-f]{4} … [0-9a-f]{4}\s+4 answers, \$0\.000410/);
      assert.ok(theirs.out.includes(`Paid from ${PAYER.toBase58()}`));
      assert.equal((await orrery(home, rpc, '--out', file)).code, 1, 'it does not write over a file');
      const told = JSON.parse((await orrery(home, rpc, '--json')).out) as { state: string; proved: unknown }[];
      assert.deepEqual([told[0].state, told[0].proved], ['same', { answers: 4, paid: '0.000410' }]);

      const changed = join(home, 'changed.json');
      writeFileSync(changed, readFileSync(file, 'utf8').replace('"cost":"102"', '"cost":"1"'));
      const caught = await orrery(other, rpc, '--check', changed);
      assert.equal(caught.code, 1);
      assert.match(caught.out, /NOT THE SAME\s+line 3 is not what was written after that answer/);
      writeFileSync(changed, readFileSync(file, 'utf8').replace(NODE, Keypair.generate().publicKey.toBase58()));
      assert.equal((await orrery(other, rpc, '--check', changed)).code, 1, 'a bill for another node is not this channel\u2019s');
    });
  });

  it('says so when a channel is closed, when nothing is written down yet, and when a word is not its own', async () => {
    const home = folder(), other = folder(), file = join(home, 'bill.json');
    paid(new BillBook(join(home, 'router', 'bills')), 2);
    await chainOf(new Map(), async (rpc) => {
      const closed = await orrery(home, rpc, '--out', file);
      assert.equal(closed.code, 0, closed.err);
      assert.match(closed.out, /on Solana\s+closed\./);
      assert.equal((await orrery(other, rpc, '--check', file)).code, 1, 'a file nothing on Solana answers for is not proved');
      const none = await orrery(other, rpc);
      assert.deepEqual([none.code, /^No bill yet\./.test(none.out)], [0, true]);
      for (const bad of [['--ouch', 'x'], ['bill.json'], ['--check'], ['--check', join(home, 'nothing.json')], ['--out', '--json']]) {
        const r = await orrery(home, rpc, ...bad);
        assert.equal(r.code, 1, bad.join(' '));
        assert.ok(r.err.trim() && !r.err.includes('    at '), `${bad.join(' ')}: ${r.err}`);
      }
    });
  });

  it('says in the docs what it prints', () => {
    const dir = folder(), after = paid(new BillBook(dir), 214), lines = readBill(dir, CHANNEL), chain = onSolana(after[212]), check = checkBill(lines, chain);
    const said = billLines({ name: 'Attic Mac', channel: '5HURjz…', chain, check, total: totalOf(lines) });
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    assert.ok(docs.includes(`const BILL = \`$ orrery bill\n${said.lines.join('\n')}`), said.lines.join('\n'));
  });

  it('refuses a file that is not a bill', () => {
    const line = { at: 1, id: 'a', model: 'm', in: 1, out: 1, cost: '1', head: '0'.repeat(16) }, file = (channels: unknown) => JSON.stringify({ orrery: 'bill/1', made: 'x', program: 'p', channels });
    for (const bad of ['', '[]', 'null', '{}', file([]), file([null]), file([{ channel: CHANNEL, lines: [] }]), file([{ channel: '../../etc', lines: [line] }]), file([{ channel: CHANNEL, lines: [{ ...line, cost: '-1' }] }]), file([{ channel: CHANNEL, lines: [{ ...line, in: 1.5 }] }]), file([{ channel: CHANNEL, lines: [{ at: 1, start: 'zz', paid: '0', node: NODE }] }])])
      assert.throws(() => parseBillFile(bad), /is not a bill/, bad.slice(0, 80));
  });
});

describe('a router that pays', () => {
  const router = (home: string, wallet = Keypair.generate(), session = Keypair.generate()) => new Channels(new Connection('http://127.0.0.1:1'), wallet, session, Keypair.generate().publicKey, join(home, 'channels.json'), { deposit: 500_000n, topUpBelow: 0n, dailyCap: 1_000_000n });
  const known = (home: string) => writeFileSync(join(home, 'channels.json'), JSON.stringify({ channels: [{ provider: NODE, channel: CHANNEL, id: '1', deposit: '500000', cumulative: '0', usageHash: '0'.repeat(64), voucher: null, openedAt: 1, checkedAt: 1 }] }));

  it('writes the line it signs for, so every voucher it hands over can be proved', () => {
    const home = folder();
    known(home);
    const c = router(home), vouchers = [1, 2, 3].map((i) => decodeVoucher(c.settle(NODE, answer(i)))), lines = readBill(join(home, 'bills'), CHANNEL);
    for (const [i, v] of vouchers.entries()) {
      const check = checkBill(lines, { redeemed: v.cumulative, deposit: 500_000n, usageHash: v.usageHash });
      assert.deepEqual([check.state, check.state === 'same' && check.answers], ['same', i + 1]);
    }
    assert.ok(!JSON.stringify(lines).includes('prompt'));
  });

  it('pays all the same when the line cannot be written', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
    const home = folder();
    known(home);
    mkdirSync(join(home, 'bills'));
    chmodSync(join(home, 'bills'), 0o500);
    const c = router(home), first = decodeVoucher(c.settle(NODE, answer(1)));
    assert.equal(first.cumulative, answer(1).cost);
    chmodSync(join(home, 'bills'), 0o700);
    const v = decodeVoucher(c.settle(NODE, answer(2))), check = checkBill(readBill(join(home, 'bills'), CHANNEL), { redeemed: v.cumulative, deposit: 500_000n, usageHash: v.usageHash });
    assert.deepEqual([check.state, check.state === 'same' && [check.answers, check.from]], ['same', [1, first.cumulative]], 'the next line says from where it goes on');
  });
});

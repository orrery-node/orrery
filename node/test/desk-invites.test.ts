import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { Keypair } from '@solana/web3.js';
import { slipIn } from '../src/desk/desk.ts';
import { inviteFor, inviteFrom, keepInvite, keptInvite, memberBy, membersFrom } from '../src/desk/invites.ts';

// `orrery desk --members ana,bo`: a wallet that pays for these people and for nobody else who finds the address.
const folder = () => mkdtempSync(join(tmpdir(), 'orrery-invites-')), WALLET = Keypair.fromSeed(new Uint8Array(32).fill(7));

describe('an invite to a desk', () => {
  it('is worked out of the wallet and the name, so a server with an empty disk knows it again', () => {
    assert.equal(inviteFor(WALLET, 'ana'), 'ana.8XcjRrKQ1FzjTJ8NA4J1tn', 'the same in every release: an invite that was sent keeps working');
    const by = memberBy(WALLET, ['ana', 'bo']);
    assert.deepEqual([by(inviteFor(WALLET, 'ana')), by(inviteFor(WALLET, 'bo'))], ['ana', 'bo']);
  });

  it('opens nothing for anybody else', () => {
    const by = memberBy(WALLET, ['ana', 'bo']), ana = inviteFor(WALLET, 'ana'), code = ana.split('.')[1];
    const others = [null, '', 'ana', 'ana.', `bo.${code}`, `ANA.${code}`, `${ana}x`, ana.slice(0, -1), ` ${ana}`, `${ana}.${code}`, inviteFor(WALLET, 'cy'), inviteFor(Keypair.generate(), 'ana'), `__proto__.${code}`, `constructor.${code}`];
    for (const other of others) assert.equal(by(other), null, String(other));
    assert.equal(memberBy(WALLET, ['bo'])(ana), null, 'a name taken out closes its invite');
  });

  it('takes names people can type, and never none', () => {
    assert.deepEqual(membersFrom([' Ana', 'bo', 'ana', '', 'cy-2']), ['ana', 'bo', 'cy-2']);
    for (const none of [[], [''], [' ', '']]) assert.throws(() => membersFrom(none), /--members names the people who may ask/);
    for (const odd of ['a.b', '-ana', '--port', 'a b', 'jos\u00e9', 'x'.repeat(33)]) assert.throws(() => membersFrom(['ana', odd]), /does not work as a name here/, odd);
  });

  it('is kept by the computer it was typed on, for that site only and for its owner\u2019s eyes only', () => {
    const at = join(folder(), 'deep', 'invites.json'), ana = inviteFor(WALLET, 'ana'), bo = inviteFor(WALLET, 'bo');
    assert.equal(keptInvite(at, 'desk.example.com'), undefined);
    keepInvite(at, 'desk.example.com', ana);
    keepInvite(at, 'other.example', bo);
    assert.deepEqual([keptInvite(at, 'desk.example.com'), keptInvite(at, 'other.example'), keptInvite(at, 'third.example')], [ana, bo, undefined]);
    if (process.platform !== 'win32') assert.equal(statSync(at).mode & 0o777, 0o600);
    for (const broken of ['', 'x', '[]', 'null', JSON.stringify({ 'desk.example.com': 5 }), JSON.stringify({ 'desk.example.com': `${ana}\r\nx-more: 1` })]) {
      writeFileSync(at, broken);
      assert.equal(keptInvite(at, 'desk.example.com'), undefined, broken);
    }
    keepInvite(at, 'desk.example.com', bo);
    assert.equal(keptInvite(at, 'desk.example.com'), bo);
  });

  it('is told from a typing mistake before anything is sent', () => {
    const ana = inviteFor(WALLET, 'ana');
    assert.equal(inviteFrom(` ${ana} `), ana);
    for (const odd of [undefined, '', 'ana', '--model', 'ana.0OIl0OIl0OIl0OIl0OIl', `${ana}\nx`]) assert.throws(() => inviteFrom(odd), /--invite takes the invite you were given/, String(odd));
  });
});

describe('a desk started with a slip', () => {
  it('does not start at all, since it could pay for more people than its owner meant', () => {
    assert.equal(slipIn([]), null);
    assert.equal(slipIn(['--members', 'ana,bo', '--per-day', '5', '--behind-proxy', '--host', '0.0.0.0', '--wallet', '~/w.json']), null);
    assert.equal(slipIn(['--behind-proxy', 'cf-connecting-ip', '--tor']), null);
    assert.equal(slipIn(['--member', 'ana']), 'a desk has no option --member');
    assert.equal(slipIn(['--members=ana']), 'write a space between --members and its value, not =');
    assert.equal(slipIn(['--per-day=5']), 'write a space between --per-day and its value, not =');
    assert.match(slipIn(['--members', 'ana', 'bo'])!, /^bo belongs to no option\. Several values of one go together with commas/);
    assert.match(slipIn(['invites', 'ana'])!, /^invites belongs to no option/);
  });

  it('knows every option its own help names', () => {
    const help = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8').split('${CLI} desk  ')[1].split('${CLI} wallet new')[0].split('\n').filter((l) => !l.includes('--members')).join('\n');
    const named = [...new Set(help.match(/--[a-z-]+/g))].filter((o) => o !== '--paid-by');
    assert.ok(named.length >= 11, named.join(' '));
    for (const o of named) assert.equal(slipIn([o]), null, o);
  });
});

describe('orrery desk invite', () => {
  const cwd = fileURLToPath(new URL('..', import.meta.url));
  const run = (args: string[], more: Record<string, string> = {}) => {
    const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], { encoding: 'utf8', cwd, env: { ...process.env, ORRERY_HOME: folder(), ...more } });
    return { ...r, all: `${r.stdout}${r.stderr}` };
  };

  it('prints the one line to send each person, from the wallet alone', () => {
    const file = join(folder(), 'wallet.json');
    writeFileSync(file, JSON.stringify([...WALLET.secretKey]));
    const r = run(['desk', 'invite', 'Ana', 'bo', '--at', 'https://desk.acme.example', '--wallet', file]);
    assert.equal(r.status, 0, r.all);
    for (const n of ['ana', 'bo']) assert.ok(r.stdout.includes(`\n${n}\n  npx -y orrery-node router --paid-by desk.acme.example --invite ${inviteFor(WALLET, n)}\n`), r.stdout);
    assert.match(r.stdout, /while it runs with --members ana,bo\n/);
    const host = run(['desk', 'invite', 'ana'], { ORRERY_WALLET_KEY: JSON.stringify([...WALLET.secretKey]) });
    assert.ok(host.stdout.includes(inviteFor(WALLET, 'ana')) && host.stdout.includes('desk.example.com stands for'), host.all);
  });

  it('says what is missing, for the owner and for whoever was invited', () => {
    const says = (args: string[], what: RegExp) => { const r = run(args); assert.equal(r.status, 1, r.all); assert.match(r.stderr, what); };
    says(['desk', 'invite', '--at', 'desk.acme.example'], /usage: .* desk invite <name>/);
    says(['desk', 'invite', 'ana', '--at', 'http://desk.acme.example'], /--at takes an https address/);
    says(['desk', '--members=ana'], /write a space between --members and its value/);
    says(['router', '--invite', 'ana.8XcjRrKQ1FzjTJ8NA4J1tn'], /--invite goes with --paid-by/);
    says(['ask', '--invite', 'ana.8XcjRrKQ1FzjTJ8NA4J1tn', 'hello'], /--invite goes with --paid-by/);
    says(['ask', '--paid-by', 'desk.acme.example', '--invite', 'hello'], /--invite takes the invite you were given/);
  });
});

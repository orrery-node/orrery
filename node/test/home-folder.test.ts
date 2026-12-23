import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { expand, underHome } from '../src/keys.ts';
import { folderRisk, folderWarning } from '../src/provider/folder.ts';
import { draftConfig } from '../src/provider/init.ts';

const dir = mkdtempSync(join(tmpdir(), 'home-'));
const none = () => false;
const WIN = { home: 'C:\\Users\\ada', sep: '\\' };

describe('the home folder in a path', () => {
  it('is HOME where the shell sets it, as before', () => {
    assert.equal(expand('~/.orrery/provider', { HOME: '/Users/ada', there: none }), '/Users/ada/.orrery/provider');
    assert.equal(expand('~', { HOME: '/Users/ada' }), '/Users/ada');
    assert.equal(expand('/srv/orrery', { HOME: '/Users/ada' }), '/srv/orrery');
    assert.equal(expand('~ada/x', { HOME: '/Users/ada' }), '~ada/x', 'another person\u2019s home is not guessed');
    assert.equal(expand('~/a', { HOME: '/srv/$&' }), '/srv/$&/a', 'a folder name is never read as a pattern');
  });

  it('is the one the computer names where HOME is not set, as on Windows, with either slash', () => {
    assert.equal(expand('~/.orrery/provider', { ...WIN, there: none }), 'C:\\Users\\ada/.orrery/provider');
    assert.equal(expand('~\\.orrery\\wallet.json', { ...WIN, there: none }), 'C:\\Users\\ada\\.orrery\\wallet.json');
    assert.equal(expand('~\\x', { home: '/home/ada', sep: '/', there: none }), '~\\x', 'a backslash is part of a name elsewhere');
    assert.equal(expand('~/x', { HOME: '', home: '/home/ada', sep: '/', there: none }), '/home/ada/x');
  });

  it('leaves in use a folder named ~ that an older release made, until its place in the home folder is taken', () => {
    const only = (...ps: string[]) => (p: string) => ps.includes(p);
    assert.equal(expand('~/.orrery/provider', { ...WIN, there: only('~/.orrery/provider') }), '~/.orrery/provider');
    assert.equal(expand('~/.orrery/provider', { ...WIN, there: only('~/.orrery/provider', 'C:\\Users\\ada/.orrery/provider') }), 'C:\\Users\\ada/.orrery/provider');
    assert.equal(expand('~/.orrery/provider', { HOME: '/Users/ada', there: only('~/.orrery/provider') }), '/Users/ada/.orrery/provider', 'where HOME is set nothing made one');
  });

  it('holds the money records of a node with the settings join writes', () => {
    const cfg = draftConfig({ baseUrl: 'http://127.0.0.1:1', models: [] } as never, {} as never) as { dataDir: string };
    assert.equal(expand(cfg.dataDir, { ...WIN, there: none }), 'C:\\Users\\ada/.orrery/provider');
  });

  it('is said to an operator whose records are in such a folder, with where to move it', () => {
    assert.equal(folderRisk('~/.orrery/provider'), 'started-from');
    assert.equal(folderRisk(join(dir, 'provider'), { tmp: [], container: false }), null);
    const said = folderWarning('~/.orrery/provider', '0.031200')!;
    assert.ok(said.startsWith(`${resolve('~/.orrery/provider')} is inside a folder named "~"`), said);
    assert.match(said, /\(\$0\.031200 now\).*started from another folder does not find it/);
    assert.ok(said.includes(`move that folder to ${underHome('~/.orrery/provider')}, and start it again`), said);
  });

  it('is found by the command itself without HOME', () => {
    const { HOME: _, ...env } = process.env;
    const name = `.orrery-test-${process.pid}-none/wallet.json`, cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
    const ask = () => spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), cli, 'wallet', 'address', '--wallet', `~/${name}`], { cwd: dir, env: { ...env, ORRERY_HOME: join(dir, 'h') }, encoding: 'utf8', timeout: 30_000 });
    const at = ask();
    assert.notEqual(at.status, 0);
    assert.ok(`${at.stdout}${at.stderr}`.replaceAll('\\', '/').includes(join(homedir(), name).replaceAll('\\', '/')), `${at.stdout}${at.stderr}`);
    assert.ok(!readdirSync(dir).includes('~'), 'no folder named ~ is made');
    // One an older release made there is still read.
    const kept = Keypair.generate(), folder = join(dir, '~', `.orrery-test-${process.pid}-none`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'wallet.json'), JSON.stringify([...kept.secretKey]), { mode: 0o600 });
    const old = ask();
    assert.ok(old.stdout.includes(kept.publicKey.toBase58()), `${old.stdout}${old.stderr}`);
  });
});

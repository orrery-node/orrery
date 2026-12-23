import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { alreadyOn, alwaysOff, alwaysOn, bringAlong, BY_COMPUTER, configOf, LABEL, managerOf, nodeFolder, onLines, plist, putBack, readService, releaseOf, serviceCommand, serviceEnv, serviceFile, take, trimLog, turnOn, typedAs, unit } from '../src/provider/always.ts';
import { joinedLines } from '../src/provider/join.ts';

const dir = mkdtempSync(join(tmpdir(), 'always-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const NPX = '/Users/ada/.npm/_npx/1a2b3c/node_modules/.bin/orrery', INSTALLED = '/opt/homebrew/bin/orrery';
const CONFIG = '/Users/ada/.orrery/provider.json';

describe('a node that stays on after its window is closed', () => {
  it('is handed to launchd on a Mac and systemd on Linux, for this user only', () => {
    assert.equal(managerOf('darwin'), 'launchd');
    assert.equal(managerOf('linux'), 'systemd');
    assert.equal(managerOf('win32'), null);
    assert.equal(serviceFile('launchd', '/Users/ada'), `/Users/ada/Library/LaunchAgents/${LABEL}.plist`);
    assert.equal(serviceFile('systemd', '/home/ada'), '/home/ada/.config/systemd/user/orrery-node.service');
    assert.deepEqual(turnOn('launchd', '/f.plist', 501).map((s) => s.run.join(' ')), [`launchctl bootout gui/501/${LABEL}`, `launchctl enable gui/501/${LABEL}`, 'launchctl bootstrap gui/501 /f.plist']);
  });

  it('is started by the command the operator typed, by its full path, and from npm when that is where it came from', () => {
    assert.deepEqual(serviceCommand({ bin: '/opt/homebrew/bin', script: INSTALLED, version: '1.15.0', config: CONFIG, hasNpx: true }), ['/opt/homebrew/bin/node', INSTALLED, 'join', '--config', CONFIG]);
    // npx's own copy can be cleared at any time, so npx is asked for the same release again.
    assert.deepEqual(serviceCommand({ bin: '/opt/homebrew/bin', script: NPX, version: '1.15.0', config: CONFIG, hasNpx: true }), ['/opt/homebrew/bin/npx', '-y', 'orrery-node@1.15.0', 'join', '--config', CONFIG]);
    assert.deepEqual(serviceCommand({ bin: '/x', script: NPX, version: '1.15.0', config: CONFIG, hasNpx: false }), ['/x/node', NPX, 'join', '--config', CONFIG]);
    assert.equal(typedAs(NPX), 'npx -y orrery-node');
    assert.equal(typedAs(INSTALLED), 'orrery');
  });

  it('names node by the folder on the PATH that outlives an upgrade, not the versioned one behind the link', () => {
    const real = (p: string) => ({ '/opt/homebrew/bin/node': '/opt/homebrew/Cellar/node/24.1.0/bin/node', '/usr/local/bin/node': '/usr/local/n/18/node' })[p] ?? p;
    assert.equal(nodeFolder('/opt/homebrew/Cellar/node/24.1.0/bin/node', '/usr/local/bin:/opt/homebrew/bin:/usr/bin', real), '/opt/homebrew/bin');
    assert.equal(nodeFolder('/opt/other/bin/node', '/usr/local/bin:relative', real), '/opt/other/bin');
    assert.equal(nodeFolder('/opt/other/bin/node', '/usr/bin', (p) => { if (p.startsWith('/usr/bin')) throw new Error('none'); return p; }), '/opt/other/bin');
  });

  it('takes along what the node reads from this terminal, and names what is not set', () => {
    const got = serviceEnv({ bin: '/opt/homebrew/bin', env: { ORRERY_HOME: '/n', ORRERY_RPC_URL: 'https://rpc.example.org', HOME: '/Users/ada', UP_KEY: 'k1', [BY_COMPUTER]: '0' }, named: ['UP_KEY', undefined, 'HOOK_URL'] });
    assert.deepEqual(got.env, { PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin', [BY_COMPUTER]: '1', ORRERY_HOME: '/n', ORRERY_RPC_URL: 'https://rpc.example.org', UP_KEY: 'k1' });
    assert.deepEqual(got.missing, ['HOOK_URL']);
  });

  it('writes a file launchd reads as it was meant, whatever is in the names', { skip: process.platform !== 'darwin' }, () => {
    const o = { command: ['/opt/a & b/node', '/x/<cli>.js', 'join'], env: { PATH: '/bin', KEY: 'a"b&<c>' }, log: '/Users/ada/.orrery/node.log' };
    const read = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], { input: plist(o), encoding: 'utf8' }));
    assert.deepEqual(read, { Label: LABEL, ProgramArguments: o.command, EnvironmentVariables: o.env, RunAtLoad: true, KeepAlive: true, ThrottleInterval: 30, ExitTimeOut: 30, StandardOutPath: o.log, StandardErrorPath: o.log });
  });

  it('writes a file systemd reads as it was meant: % and $ are its own, and are written twice', () => {
    const u = unit({ command: ['/usr/bin/node', '/home/ada/my $5 100%/cli.js', 'join'], env: { PATH: '/bin', KEY: 'a"b\\c%d$e' }, log: '/home/ada/.orrery/node.log' });
    assert.match(u, /^ExecStart="\/usr\/bin\/node" "\/home\/ada\/my \$\$5 100%%\/cli\.js" "join"$/m);
    assert.ok(u.includes('Environment="KEY=a\\"b\\\\c%%d$e"\n'), u);
    assert.match(u, /^Restart=always$/m);
    assert.match(u, /^StartLimitIntervalSec=0$/m);
    assert.match(u, /^WantedBy=default\.target$/m);
  });

  it('reads back what it wrote, for a node moved to another release from another terminal', () => {
    const o = { command: ['/opt/a & b/npx', '-y', 'orrery-node@1.15.0', 'join', '--config', '/home/ada/my $5 100%/provider.json'], env: { PATH: '/bin', [BY_COMPUTER]: '1', ORRERY_HOME: '/n', UP_KEY: 'a"b\\c%d$e<f>&amp;' }, log: '/l' };
    for (const [m, text] of [['launchd', plist(o)], ['systemd', unit(o)]] as const) {
      const got = readService(m, text);
      assert.deepEqual(got, { command: o.command, env: o.env }, m);
      assert.equal(configOf(got.command), '/home/ada/my $5 100%/provider.json');
      assert.equal(releaseOf(got.command), '1.15.0');
    }
    assert.deepEqual(readService('systemd', ''), { command: [], env: {} });
    assert.equal(configOf(['node', 'cli.js', 'join']), null);
    assert.equal(releaseOf(['/opt/homebrew/bin/node', INSTALLED, 'join', '--config', CONFIG]), null);
  });

  it('brings along what the kept node was started with and this terminal does not set, and nothing over what it does', () => {
    const env: Record<string, string | undefined> = { PATH: '/here', ORRERY_RPC_URL: 'https://mine.example.org' };
    assert.deepEqual(bringAlong(env, { PATH: '/there', [BY_COMPUTER]: '1', ORRERY_HOME: '/n', ORRERY_RPC_URL: 'https://old.example.org', UP_KEY: 'k1' }), ['ORRERY_HOME', 'UP_KEY']);
    assert.deepEqual(env, { PATH: '/here', ORRERY_RPC_URL: 'https://mine.example.org', ORRERY_HOME: '/n', UP_KEY: 'k1' });
  });

  it('puts the node that was on before back when the one that was to replace it does not get there', () => {
    const file = serviceFile('launchd', join(dir, 'c')), ran: string[] = [];
    let busy = 2, waited = 0;
    const run = (c: string[]) => { ran.push(c[1]); return c[1] === 'bootstrap' && busy-- > 0 ? 5 : c[1] === 'bootout' ? 3 : 0; };
    assert.equal(putBack({ manager: 'launchd', file, text: 'as it was', uid: 501, run, wait: (ms) => { waited += ms; } }), true);
    assert.equal(readFileSync(file, 'utf8'), 'as it was');
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(ran, ['bootout', 'enable', 'bootstrap', 'bootstrap', 'bootstrap']);
    assert.equal(waited, 2_000);
    assert.equal(putBack({ manager: 'systemd', file, text: 'x', uid: 1000, run: () => 1, wait: () => undefined }), false);
  });

  it('writes the file for its owner alone, has the computer start it, and takes it away when turned off', async () => {
    const ran: string[] = [];
    const d = { platform: 'linux', home: join(dir, 'a'), uid: 1000, run: async (c: string[]) => { ran.push(c.join(' ')); return { code: 0, said: '' }; } };
    assert.equal(await alwaysOff(d), false, 'nothing is on yet');
    assert.equal(ran.length, 0);
    const file = await alwaysOn({ command: ['/usr/bin/node', '/cli.js', 'join'], env: { PATH: '/bin' }, log: join(dir, 'a', '.orrery', 'node.log') }, d);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.ok(existsSync(join(dir, 'a', '.orrery')), 'the folder of the log is there before anything writes to it');
    assert.deepEqual(ran, ['systemctl --user daemon-reload', 'systemctl --user enable orrery-node.service', 'systemctl --user restart orrery-node.service']);
    assert.equal(await alwaysOff(d), true);
    assert.equal(existsSync(file), false);
    assert.deepEqual(ran.slice(3), ['systemctl --user disable --now orrery-node.service', 'systemctl --user daemon-reload']);
  });

  it('leaves no file behind when the computer refuses it, and says the command so it can be run another way', async () => {
    const d = { platform: 'linux', home: join(dir, 'b'), uid: 1000, run: async () => ({ code: 1, said: 'Failed to connect to bus' }) };
    await assert.rejects(alwaysOn({ command: ['/usr/bin/node', '/cli.js', 'join'], env: {}, log: join(dir, 'b', 'node.log') }, d), /^Error: systemctl --user did not take the node \(Failed to connect to bus\), so it is not always on\. What runs it is \/usr\/bin\/node \/cli\.js join$/);
    assert.equal(existsSync(serviceFile('systemd', d.home)), false);
    await assert.rejects(alwaysOn({ command: ['node', 'x'], env: {}, log: '/x' }, { ...d, platform: 'win32' }), /neither launchd nor systemd/);
  });

  it('asks launchd again while it is still taking down the last run, and passes over what there was not to replace', async () => {
    let busy = 3, waited = 0;
    const steps = turnOn('launchd', '/f.plist', 501);
    const run = async (c: string[]) => (c[1] === 'bootstrap' ? { code: busy-- > 0 ? 5 : 0, said: 'Bootstrap failed: 5: Input/output error' } : { code: 3, said: 'No such process' });
    assert.equal(await take(steps, { run, wait: async (ms) => { waited += ms; } }), null);
    assert.equal(waited, 3_000);
    busy = 99;
    assert.equal(await take(steps, { run, wait: async () => undefined }), 'launchctl bootstrap did not take the node (Bootstrap failed: 5: Input/output error)');
  });

  it('keeps its log from filling the disk: the old part is put aside and the same file goes on', () => {
    const log = join(dir, 'node.log');
    assert.equal(trimLog(log, 10), false, 'no log yet');
    writeFileSync(log, '0123456789');
    assert.equal(trimLog(log, 10), false);
    writeFileSync(log, '0123456789a');
    const ino = statSync(log).ino;
    assert.equal(trimLog(log, 10), true);
    assert.equal(readFileSync(`${log}.1`, 'utf8'), '0123456789a');
    assert.equal(statSync(log).size, 0);
    assert.equal(statSync(log).ino, ino);
  });

  it('says what it did, where the log is, and how to turn it off, in the command this person has', () => {
    const mac = onLines({ manager: 'launchd', typed: 'npx -y orrery-node', config: CONFIG, log: '/Users/ada/.orrery/node.log', missing: [], user: 'ada' });
    assert.match(mac[0], /^always on: this node starts with the computer and starts again if it stops\. You can close this window\.$/);
    assert.match(mac.join('\n'), /A Mac starts it when you log in/);
    assert.match(mac.join('\n'), /turn it off {9}npx -y orrery-node join --always-on off$/m);
    assert.ok(mac.some((l) => l.endsWith(`npx -y orrery-node provider status --config ${CONFIG}`)));
    const linux = onLines({ manager: 'systemd', typed: 'orrery', config: CONFIG, log: '/l', missing: ['UP_KEY', 'HOOK_URL'], user: 'ada' }).join('\n');
    assert.match(linux, /sudo loginctl enable-linger ada/);
    assert.match(linux, /names UP_KEY and HOOK_URL, which are not set in this terminal/);
    assert.match(alreadyOn('orrery', '/l'), /^this node is already on: the computer keeps it running/);
    assert.ok(!alreadyOn('orrery', '/l').includes('To move it'));
    assert.match(alreadyOn('npx -y orrery-node', '/l', { runs: '1.15.0', here: '1.17.0' }), /It runs 1\.15\.0 and this is 1\.17\.0\. To move it here, settings and all: npx -y orrery-node join --always-on\. Turn that off with/);
    const moved = { manager: 'launchd' as const, typed: 'orrery', config: CONFIG, log: '/l', missing: [], user: 'ada', to: '1.17.0' };
    assert.equal(onLines({ ...moved, from: '1.15.0', kept: ['ORRERY_HOME', 'UP_KEY'] })[1], '  moved from 1.15.0 to 1.17.0, with ORRERY_HOME, UP_KEY as before');
    assert.equal(onLines({ ...moved, from: null, kept: ['UP_KEY'] })[1], '  kept from before    UP_KEY');
    assert.equal(onLines(moved).length, onLines({ ...moved, from: '1.17.0', kept: [] }).length);
  });

  it('is offered once the node is listed, to someone whose window it lives in', () => {
    const on = joinedLines({ listing: 'L', tx: 't', config: 'c', typed: 'npx -y orrery-node', stay: true });
    assert.equal(on[1], 'its settings and prices are in c. To start it again: npx -y orrery-node join');
    assert.equal(on[2], 'closing this window stops it. To keep it on, after a restart too: Ctrl-C, then npx -y orrery-node join --always-on');
    assert.equal(joinedLines({ listing: 'L', config: 'c' }).length, 1);
  });

  it('is not offered where nothing can be handed the node: there the window stays open and sleep is turned off', () => {
    const on = joinedLines({ listing: 'L', tx: 't', config: 'c', open: managerOf('win32') === null });
    assert.equal(on.length, 3);
    assert.match(on[2], /^closing this window stops it, and so does this computer going to sleep: leave the window open/);
    assert.ok(!on.join(' ').includes('--always-on'));
  });
});

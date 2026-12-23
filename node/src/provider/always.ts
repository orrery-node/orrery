import { existsSync, mkdirSync, realpathSync, rmSync, statSync, copyFileSync, truncateSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { writePrivate } from '../keys.ts';

/** `orrery join --always-on`: a node started in a terminal ends when its window is closed or the computer restarts, and
 * a node that is off is not asked. This hands it to what the computer already has for keeping programs running, for this
 * user and without administrator rights: launchd on a Mac, systemd on Linux. */

export const LABEL = 'com.orrerynode.node';
const UNIT = 'orrery-node.service';
const PACKAGE = 'orrery-node';
/** Past this the log is put aside and begun again, so a busy node does not fill the disk: launchd never does it. */
export const LOG_MAX = 20_000_000;

/** Set for a node the computer started, so it knows from one typed into a terminal. */
export const BY_COMPUTER = 'ORRERY_ALWAYS_ON';

export type Manager = 'launchd' | 'systemd';
export const managerOf = (platform: string): Manager | null => (platform === 'darwin' ? 'launchd' : platform === 'linux' ? 'systemd' : null);

/** Where the file goes that tells the computer to run the node. */
export const serviceFile = (m: Manager, home = homedir()): string => (m === 'launchd' ? posix.join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`) : posix.join(home, '.config', 'systemd', 'user', UNIT));

/** Whether this command was started by npx, whose copy of the package can be cleared at any time. */
export const byNpx = (script: string): boolean => /[\\/]_npx[\\/]/.test(script);
/** The command as this person types it. */
export const typedAs = (script: string): string => (byNpx(script) ? `npx -y ${PACKAGE}` : 'orrery');

/** The folder node was started from as it is on the PATH: `/opt/homebrew/bin` stays when Homebrew replaces the version
 * its links point at, the folder behind the link does not. */
export function nodeFolder(execPath: string, path: string, real: (p: string) => string = realpathSync): string {
  const same = path.split(':').filter((d) => d.startsWith('/')).find((d) => {
    try {
      return real(posix.join(d, 'node')) === real(execPath);
    } catch {
      return false;
    }
  });
  return same ?? posix.dirname(execPath);
}

/** What the computer runs: the command the operator typed, by its full path. */
export function serviceCommand(o: { bin: string; script: string; version: string | null; config: string; hasNpx: boolean }): string[] {
  const join_ = ['join', '--config', o.config];
  return byNpx(o.script) && o.hasNpx ? [posix.join(o.bin, 'npx'), '-y', o.version ? `${PACKAGE}@${o.version}` : PACKAGE, ...join_] : [posix.join(o.bin, 'node'), o.script, ...join_];
}

/** What the node needs from this terminal's environment, which a program started by the computer does not get: the ORRERY_
 * settings, and the variables provider.json names. */
export function serviceEnv(o: { bin: string; env: Record<string, string | undefined>; named: (string | undefined)[] }): { env: Record<string, string>; missing: string[] } {
  const keep = [...Object.keys(o.env).filter((k) => k.startsWith('ORRERY_') && k !== BY_COMPUTER).sort(), ...o.named.filter((k): k is string => !!k)];
  const env: Record<string, string> = { PATH: [...new Set([o.bin, '/usr/local/bin', '/usr/bin', '/bin'])].join(':'), [BY_COMPUTER]: '1' };
  const missing: string[] = [];
  for (const k of new Set(keep)) {
    const v = o.env[k];
    if (v) env[k] = v;
    else missing.push(k);
  }
  return { env, missing };
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** launchd's file: run at login and again whenever it stops, at most once in 30 seconds. Told to stop, it gets 30 seconds
 * to finish its answers (stop.ts). */
export function plist(o: { command: string[]; env: Record<string, string>; log: string }): string {
  const str = (s: string, pad: string) => `${pad}<string>${xml(s)}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${o.command.map((c) => str(c, '    ')).join('\n')}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${Object.entries(o.env).map(([k, v]) => `    <key>${xml(k)}</key>\n${str(v, '    ')}`).join('\n')}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>ExitTimeOut</key>
  <integer>30</integer>
  <key>StandardOutPath</key>
${str(o.log, '  ')}
  <key>StandardErrorPath</key>
${str(o.log, '  ')}
</dict>
</plist>
`;
}

/** systemd reads % and $ in a command as its own, and quotes as a shell would. */
const word = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%').replace(/\$/g, '$$$$')}"`;
const setting = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%')}"`;

/** systemd's file for this user: start with the computer (once lingering is on) and again whenever it stops. */
export function unit(o: { command: string[]; env: Record<string, string>; log: string }): string {
  return `[Unit]
Description=Orrery node
StartLimitIntervalSec=0

[Service]
ExecStart=${o.command.map(word).join(' ')}
${Object.entries(o.env).map(([k, v]) => `Environment=${setting(`${k}=${v}`)}`).join('\n')}
Restart=always
RestartSec=30
StandardOutput=append:${o.log.replace(/%/g, '%%')}
StandardError=append:${o.log.replace(/%/g, '%%')}

[Install]
WantedBy=default.target
`;
}

const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const unword = (s: string) => s.replace(/\\(.)/g, '$1').replace(/%%/g, '%');
const quoted = (line: string) => [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => unword(m[1]));

/** The command and the environment in a file written by `plist` or `unit`: what the computer starts now. */
export function readService(m: Manager, text: string): { command: string[]; env: Record<string, string> } {
  const env: Record<string, string> = {};
  if (m === 'launchd') {
    const strings = (s: string) => [...s.matchAll(/<string>([\s\S]*?)<\/string>/g)].map((x) => unxml(x[1]));
    const set = /<key>EnvironmentVariables<\/key>\s*<dict>([\s\S]*?)<\/dict>/.exec(text)?.[1] ?? '';
    for (const x of set.matchAll(/<key>([\s\S]*?)<\/key>\s*<string>([\s\S]*?)<\/string>/g)) env[unxml(x[1])] = unxml(x[2]);
    return { command: strings(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(text)?.[1] ?? ''), env };
  }
  for (const line of text.matchAll(/^Environment=(.*)$/gm)) {
    const [set = ''] = quoted(line[1]);
    if (set.includes('=')) env[set.slice(0, set.indexOf('='))] = set.slice(set.indexOf('=') + 1);
  }
  return { command: quoted(/^ExecStart=(.*)$/m.exec(text)?.[1] ?? '').map((w) => w.split('$$').join('$')), env };
}

/** The settings file a kept node was started with. */
export const configOf = (command: string[]): string | null => command[command.indexOf('--config') + 1 || command.length] ?? null;
/** The release npx is asked for by name in a kept node's command; null for an installed one, whose files say it. */
export const releaseOf = (command: string[]): string | null => command.map((w) => new RegExp(`^${PACKAGE}@(\\d+\\.\\d+\\.\\d+)$`).exec(w)?.[1]).find((v) => v) ?? null;

/** Gives this command what the kept node was started with and this terminal does not set, so a node moved to another
 * release from another terminal keeps its folder, its RPC and its keys. The names of what it took. */
export function bringAlong(env: Record<string, string | undefined>, was: Record<string, string>): string[] {
  const took = Object.keys(was).filter((k) => k !== 'PATH' && k !== BY_COMPUTER && env[k] === undefined);
  for (const k of took) env[k] = was[k];
  return took;
}

type Step = { run: string[]; mayFail?: boolean; tries?: number };
/** The commands that turn it on and off. Some may fail, when there was nothing to replace. launchd refuses a program whose
 * last run it is still taking down, and a node takes a moment to finish its answers, so that one is tried until it is gone. */
export const turnOn = (m: Manager, file: string, uid: number): Step[] => (m === 'launchd'
  ? [{ run: ['launchctl', 'bootout', `gui/${uid}/${LABEL}`], mayFail: true }, { run: ['launchctl', 'enable', `gui/${uid}/${LABEL}`], mayFail: true }, { run: ['launchctl', 'bootstrap', `gui/${uid}`, file], tries: 25 }]
  : [{ run: ['systemctl', '--user', 'daemon-reload'] }, { run: ['systemctl', '--user', 'enable', UNIT] }, { run: ['systemctl', '--user', 'restart', UNIT] }]);
export const turnOff = (m: Manager, uid: number): Step[] => (m === 'launchd'
  ? [{ run: ['launchctl', 'bootout', `gui/${uid}/${LABEL}`], mayFail: true }]
  : [{ run: ['systemctl', '--user', 'disable', '--now', UNIT], mayFail: true }]);

export type Ran = { code: number | null; said: string };
type Deps = { platform: string; home: string; uid: number; run: (command: string[]) => Promise<Ran>; wait?: (ms: number) => Promise<unknown> };

/** Runs the steps in order. Gives what stopped them, or null. */
export async function take(steps: Step[], d: Pick<Deps, 'run' | 'wait'>): Promise<string | null> {
  for (const s of steps) {
    let r = await d.run(s.run);
    for (let i = 1; r.code !== 0 && i < (s.tries ?? 1); i++) {
      await (d.wait ?? sleep)(1_000);
      r = await d.run(s.run);
    }
    if (r.code !== 0 && !s.mayFail) return `${s.run.slice(0, 2).join(' ')} did not take the node${r.said ? ` (${r.said})` : ''}`;
  }
  return null;
}

/** Puts the file of the node that was kept on before back and has the computer start it again. In one go, without waiting
 * for anything else: it runs while the command that was to replace it is ending. */
export function putBack(o: { manager: Manager; file: string; text: string; uid: number; run: (command: string[]) => number | null; wait?: (ms: number) => void }): boolean {
  writePrivate(o.file, o.text);
  for (const s of turnOn(o.manager, o.file, o.uid)) {
    let code = o.run(s.run);
    for (let i = 1; code !== 0 && i < (s.tries ?? 1); i++) {
      (o.wait ?? ((ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)))(1_000);
      code = o.run(s.run);
    }
    if (code !== 0 && !s.mayFail) return false;
  }
  return true;
}

const NO_MANAGER = 'this system has neither launchd nor systemd for a node to be handed to. Keep it running with the program manager you use: the command is';

/** Writes the file and has the computer start the node. */
export async function alwaysOn(o: { command: string[]; env: Record<string, string>; log: string }, d: Deps): Promise<string> {
  const m = managerOf(d.platform);
  if (!m) throw new Error(`${NO_MANAGER} ${o.command.join(' ')}`);
  const file = serviceFile(m, d.home);
  mkdirSync(dirname(file), { recursive: true });
  mkdirSync(dirname(o.log), { recursive: true });
  // Only this user can read it: it may hold a key the node takes from the environment.
  writePrivate(file, m === 'launchd' ? plist(o) : unit(o));
  const refused = await take(turnOn(m, file, d.uid), d);
  if (refused) {
    rmSync(file, { force: true });
    throw new Error(`${refused}, so it is not always on. What runs it is ${o.command.join(' ')}`);
  }
  return file;
}

/** Stops the node and takes the file away. False when it was not on. */
export async function alwaysOff(d: Deps): Promise<boolean> {
  const m = managerOf(d.platform);
  if (!m) throw new Error('this system has neither launchd nor systemd, so there is nothing to turn off');
  const file = serviceFile(m, d.home);
  if (!existsSync(file)) return false;
  await take(turnOff(m, d.uid), d);
  rmSync(file, { force: true });
  if (m === 'systemd') await d.run(['systemctl', '--user', 'daemon-reload']);
  return true;
}

/** What the operator reads once it is on. */
export function onLines(o: { manager: Manager; typed: string; config: string; log: string; missing: string[]; user: string; kept?: string[]; from?: string | null; to?: string | null }): string[] {
  return [
    'always on: this node starts with the computer and starts again if it stops. You can close this window.',
    ...(o.from && o.to && o.from !== o.to ? [`  moved from ${o.from} to ${o.to}${o.kept?.length ? `, with ${o.kept.join(', ')} as before` : ''}`] : o.kept?.length ? [`  kept from before    ${o.kept.join(', ')}`] : []),
    ...(o.manager === 'systemd' ? [`  To keep it on while nobody is logged in: sudo loginctl enable-linger ${o.user}`] : ['  A Mac starts it when you log in. Closing a laptop\u2019s lid still puts the computer to sleep']),
    ...(o.missing.length ? [`  provider.json names ${o.missing.join(' and ')}, which ${o.missing.length === 1 ? 'is' : 'are'} not set in this terminal: set ${o.missing.length === 1 ? 'it' : 'them'} and run this again, or the node starts without ${o.missing.length === 1 ? 'it' : 'them'}`] : []),
    `  what it says        ${o.log}`,
    `  how it is doing     ${o.typed} provider status --config ${o.config}`,
    `  a newer release     npx -y ${PACKAGE}@latest join --always-on`,
    `  turn it off         ${o.typed} join --always-on off`,
    `  leave the network   ${o.typed} leave`,
  ];
}

/** Whether a node answers on this port of this computer. Asked directly, never through a proxy: nothing leaves it. */
export const answersHere = (port: number): Promise<boolean> => fetch(`http://127.0.0.1:${port}/v1/manifest`, { signal: AbortSignal.timeout(2_000) }).then((r) => r.ok, () => false);

/** Said when the node is typed into a terminal while the computer already runs it. */
export const alreadyOn = (typed: string, log: string, newerHere?: { runs: string; here: string }): string =>
  `this node is already on: the computer keeps it running, and what it says is in ${log}. ${newerHere ? `It runs ${newerHere.runs} and this is ${newerHere.here}. To move it here, settings and all: ${typed} join --always-on. ` : ''}Turn that off with ${typed} join --always-on off`;

/** Puts a log that has grown past the limit aside as `<name>.1` and begins it again. The file stays the same one, since
 * the computer holds it open and only ever adds to its end. */
export function trimLog(path: string, max = LOG_MAX): boolean {
  try {
    if (statSync(path).size <= max) return false;
    copyFileSync(path, join(dirname(path), `${basename(path)}.1`));
    truncateSync(path, 0);
    return true;
  } catch {
    return false;
  }
}

#!/usr/bin/env node
// For the rehearsal of `orrery join --always-on` only: does with the node's unit file what systemd does, starting what it
// says with the environment it says and nothing else, so the file is tested without handing this computer's own process
// manager anything. The command finds it as `systemctl` on its PATH. The node's process id is kept in $HOME/service.pid.
const { openSync, readFileSync, writeFileSync } = require('node:fs');
const { spawn } = require('node:child_process');
const { join } = require('node:path');

const asked = process.argv.slice(2);
const home = process.env.HOME;
const pidFile = join(home, 'service.pid');

function stop() {
  try {
    process.kill(Number(readFileSync(pidFile, 'utf8')));
  } catch {
    // nothing was running
  }
}

/** The quoted words of a line, as systemd reads them. */
const words = (line) => [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1').replace(/%%/g, '%'));

if (asked.includes('disable') && asked.includes('--now')) stop();
if (asked.includes('restart')) {
  stop();
  const unit = readFileSync(join(home, '.config', 'systemd', 'user', 'orrery-node.service'), 'utf8');
  const [program, ...args] = words(/^ExecStart=(.*)$/m.exec(unit)[1]).map((w) => w.split('$$').join('$'));
  const env = { HOME: home };
  for (const line of unit.matchAll(/^Environment=(.*)$/gm)) {
    const [set] = words(line[1]);
    env[set.slice(0, set.indexOf('='))] = set.slice(set.indexOf('=') + 1);
  }
  const log = openSync(/^StandardOutput=append:(.*)$/m.exec(unit)[1], 'a');
  // The rehearsal runs the source, which node reads with tsx; the published command is plain JavaScript.
  const node = spawn(program, ['--import', 'tsx', ...args], { env, stdio: ['ignore', log, log], detached: true, cwd: join(__dirname, '..') });
  writeFileSync(pidFile, String(node.pid));
  node.unref();
}

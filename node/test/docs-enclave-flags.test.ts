import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { firmwareFloor, parseFirmware } from '../src/tee/snp.ts';
import { ENCLAVE_FLAGS } from '../../web/src/lib/docs-enclave-flags.ts';

// The docs list the switches that decide which enclaves a router seals to. Each row is held to what orrery router
// reads, so a switch it stops reading, or one it reads under another name, cannot stay on the page as it is.
describe('the docs on the router\'s enclave switches', () => {
  const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
  const registry = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
  const help = (flag: string) => cli.split('\n').find((l) => l.trimStart().startsWith(`${flag} `));

  it('lists only switches the router has, each in its help', () => {
    for (const { flag } of ENCLAVE_FLAGS) assert.ok(help(flag), `${flag} is in orrery router --help`);
  });

  it('reads each switch where the router starts, under the environment variable given', () => {
    assert.match(cli, /has\('private-only'\) \|\| process\.env\.ORRERY_PRIVATE_ONLY === '1'/);
    assert.match(cli, /fullCheck: has\('full-check'\) \|\| process\.env\.ORRERY_FULL_CHECK === '1'/);
    assert.match(cli, /allowOutdated: has\('allow-outdated'\)/);
    assert.match(cli, /const minFirmware = flag\('min-firmware'\) \? parseFirmware\(flag\('min-firmware'\)!\) : null;/);
    assert.match(registry, /firmwareFloor\(this\.tee\.minFirmware, process\.env\.ORRERY_SNP_MIN_FIRMWARE\)/);
    const env = (f: string) => ENCLAVE_FLAGS.find((r) => r.flag === f)!.env;
    assert.equal(env('--private-only'), 'ORRERY_PRIVATE_ONLY=1');
    assert.equal(env('--full-check'), 'ORRERY_FULL_CHECK=1');
    assert.equal(env('--allow-outdated'), null);
    assert.equal(env('--min-firmware'), 'ORRERY_SNP_MIN_FIRMWARE');
  });

  it('gives a firmware example the router takes, and the variable as the fallback', () => {
    const example = ENCLAVE_FLAGS.find((r) => r.flag === '--min-firmware')!.does.match(/e\.g\. (\S+)/)![1];
    assert.deepEqual(parseFirmware(example), { bootloader: 3, tee: 0, snp: 8, microcode: 115 });
    assert.deepEqual(firmwareFloor(null, example), parseFirmware(example));
  });

  it('says each is off by default, as the router starts', () => {
    for (const { flag, def } of ENCLAVE_FLAGS) assert.ok(def === 'off' || def === 'none', `${flag} has no default`);
    assert.match(help('--allow-outdated')!, /refused by default/);
    assert.match(help('--full-check')!, /passed and named by default/);
  });

  it('shows the rows in the router\'s flags table', () => {
    const docs = readFileSync(new URL('../../web/src/app/docs/page.tsx', import.meta.url), 'utf8');
    assert.match(docs, /ENCLAVE_FLAGS\.map/);
    const start = docs.indexOf('<td><code>--rpc</code>');
    assert.ok(start > 0);
    const table = docs.slice(start, docs.indexOf('</tbody>', start));
    assert.match(table, /<td><code>--trust-first-image<\/code>/);
    assert.match(table, /ENCLAVE_FLAGS\.map/);
  });
});

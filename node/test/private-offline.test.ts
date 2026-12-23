import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CRL_URLS } from '../src/tee/crl.ts';
import { readCrlFiles, readTcbFile } from '../src/tee/lists-from-files.ts';
import { tdxFmspc } from '../src/tee/tdx.ts';
import { OFFLINE_CMD, OFFLINE_FROM, OFFLINE_NOTE } from '../../web/src/lib/private-offline.ts';

// The private inference page shows how to check a TDX quote with no network, every check included. The command and the
// folders are held to what orrery keeps and reads.
describe('the private inference page on checking a report with no network', () => {
  const fx = (n: string) => new URL(`./fixtures/${n}`, import.meta.url);
  const words = OFFLINE_CMD.split(' ');
  const arg = (f: string) => words[words.indexOf(f) + 1];

  it('names one revocation list for each one orrery keeps for Intel, under the names it keeps them by', () => {
    assert.deepEqual(arg('--crl').split(','), CRL_URLS.intel.map((_, i) => `intel-${i}.crl`));
  });

  it('names the TCB file for the platform family of a real Sapphire Rapids quote', () => {
    const fmspc = tdxFmspc(readFileSync(fx('tdx-spr-quote.dat')));
    assert.equal(arg('--tcb'), `tdx-${fmspc}.json`);
  });

  it('takes files the way orrery reads them', () => {
    assert.equal(readCrlFiles([fileURLToPath(fx('intel-pck-platform.crl')), fileURLToPath(fx('intel-root.crl'))]).length, 2);
    assert.ok(readTcbFile(fileURLToPath(fx('intel-tdx-tcb.json'))).body.length > 0);
  });

  it('asks the network for nothing once both lists are given', () => {
    const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
    assert.match(cli, /const crls = crlFiles \?\? \(has\('offline'\) \? undefined : await fetchCrls\(quotePath/);
    assert.match(cli, /tcbFile \? \{ tcb: tcbFile \} : has\('offline'\) \? \{\} : \{ tcb: await fetchTcbInfo/);
  });

  it('says where the copies come from, as orrery\'s own hint does', () => {
    const hints = readFileSync(new URL('../src/tee/lists-from-files.ts', import.meta.url), 'utf8');
    assert.match(hints, new RegExp(`copy ${OFFLINE_FROM.tcb.replace(/[.~/]/g, '\\$&')}/tdx-<fmspc>\\.json`));
    assert.match(hints, new RegExp(`copy ${OFFLINE_FROM.crl.replace(/[.~/]/g, '\\$&')}/<maker>-<n>\\.crl`));
    assert.match(OFFLINE_NOTE, /pinned roots/);
  });

  it('shows the command on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /With no network/);
    assert.match(page, /\{OFFLINE_CMD\}/);
    assert.match(page, /\{OFFLINE_NOTE\}/);
  });
});

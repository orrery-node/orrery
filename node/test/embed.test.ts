import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import { startRouter } from '../src/embed.ts';

test('an app starts its router with its user’s wallet, a folder of its own and an RPC; anything missing is said before anything is written', async () => {
  const home = mkdtempSync(join(tmpdir(), 'orrery-embed-'));
  try {
    const wallet = Keypair.generate();
    await assert.rejects(startRouter({ wallet, home: '', rpc: 'http://127.0.0.1:9' }), /home is a folder of the app/);
    await assert.rejects(startRouter({ wallet, home, rpc: '' }), /rpc is the Solana RPC/);
    await assert.rejects(startRouter({ wallet, home, rpc: 'http://127.0.0.1:9', route: 'fastest' as never }), /unknown route fastest/);
    await assert.rejects(startRouter({ wallet, home, rpc: 'http://127.0.0.1:9', dailyCap: -1 }), /dailyCap is a number of dollars/);
    assert.equal(existsSync(join(home, 'session.json')), false, 'nothing written for a start that was refused');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('the package’s entry is the embedded router, and the deep paths the site loads still resolve', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { main?: string; exports?: Record<string, string>; bin?: Record<string, string> };
  assert.equal(pkg.main, './dist/embed.js');
  assert.equal(pkg.exports?.['.'], './dist/embed.js');
  assert.equal(pkg.exports?.['./dist/*'], './dist/*', 'orrery-node/dist/router/server.js and the rest keep working');
  assert.equal(pkg.bin?.orrery, './dist/cli.js', 'the CLI is unchanged');
});

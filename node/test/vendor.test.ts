// Installing orrery-node fetches one package. This builds the package into an empty folder, with no node_modules anywhere
// near it, and holds what it ships against the libraries it was made from.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as web3 from '@solana/web3.js';
import bs58 from 'bs58';
import { vendor } from '../devtools/vendor.ts';

const NODE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = mkdtempSync(join(tmpdir(), 'orrery-package-')), dist = join(at, 'dist');
after(() => rmSync(at, { recursive: true, force: true }));
cpSync(join(NODE, 'package.json'), join(at, 'package.json'));
execFileSync(process.execPath, [createRequire(import.meta.url).resolve('typescript/bin/tsc'), '-p', join(NODE, 'tsconfig.build.json'), '--outDir', dist], { stdio: 'pipe' });
const made = await vendor(dist);
const files = (readdirSync(dist, { recursive: true }) as string[]).filter((f) => f.endsWith('.js'));
const read = (f: string) => readFileSync(join(dist, f), 'utf8');
const shipped = (await import(pathToFileURL(join(dist, 'vendor', 'web3.js')).href)) as typeof web3;

test('the package asks npm for nothing else', () => {
  const p = JSON.parse(readFileSync(join(NODE, 'package.json'), 'utf8')) as Record<string, unknown>;
  for (const k of ['dependencies', 'peerDependencies', 'optionalDependencies', 'bundledDependencies']) assert.equal(p[k], undefined, k);
});

test('every import in it is a file of its own or a part of Node', () => {
  const own = new Set(builtinModules);
  for (const f of files) for (const [line, from] of read(f).matchAll(/^(?:import|export) (?:[^'"\n]*? from )?'([^']+)';$/gm)) {
    if (from!.startsWith('node:') || own.has(from!)) continue;
    assert.ok(from!.startsWith('.') && existsSync(join(dist, dirname(f), from!)), `${f}: ${line}`);
  }
});

test('it starts in a folder with no library in reach', () => {
  const r = spawnSync(process.execPath, [join(dist, 'cli.js'), '--version'], { cwd: at, encoding: 'utf8', env: { ...process.env, NODE_PATH: '', ORRERY_NO_UPDATE_CHECK: '1' } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^orrery-node \d+\.\d+\.\d+/);
  assert.equal(r.stderr, '');
});

test('each part says what it came from, and the notice of every license is there', () => {
  const code = read(join('vendor', 'web3.js')), notes = readFileSync(join(dist, 'vendor', 'LICENSES.txt'), 'utf8');
  assert.ok(made.packages.includes('@solana/web3.js@1.98.4'));
  for (const p of made.packages) assert.ok(notes.includes(`${p}\n\n`), p);
  assert.match(code, /^\/\/ @solana\/web3\.js@1\.98\.4\/lib\//m);
  for (const f of ['web3.js', 'bs58.js']) {
    assert.ok(!read(join('vendor', f)).includes('node_modules/'), f);
    assert.ok(!read(join('vendor', f)).includes(homedir()), f);
  }
});

test('what a node never runs is not in it', () => {
  for (const p of ['typescript', 'node-fetch', 'tr46', '@solana/spl-token', 'bigint-buffer', 'stream-json']) assert.ok(!made.packages.some((x) => x.startsWith(`${p}@`)), p);
});

test('built twice, it is the same to the byte', async () => {
  const again = mkdtempSync(join(tmpdir(), 'orrery-package-'));
  try {
    execFileSync(process.execPath, [createRequire(import.meta.url).resolve('typescript/bin/tsc'), '-p', join(NODE, 'tsconfig.build.json'), '--outDir', again], { stdio: 'pipe' });
    await vendor(again);
    for (const f of [...files, join('vendor', 'LICENSES.txt')]) assert.equal(readFileSync(join(again, f), 'utf8'), read(f), f);
  } finally {
    rmSync(again, { recursive: true, force: true });
  }
});

test('a transaction it signs is the one the library signs, byte for byte', () => {
  for (let i = 1; i <= 20; i++) {
    const seed = new Uint8Array(32).fill(i), blockhash = bs58.encode(new Uint8Array(32).fill(200 - i));
    const signed = (lib: typeof web3) => {
      const from = lib.Keypair.fromSeed(seed), to = lib.PublicKey.findProgramAddressSync([Buffer.from('to'), seed], lib.SystemProgram.programId)[0];
      const tx = new lib.Transaction({ feePayer: from.publicKey, blockhash, lastValidBlockHeight: 1 }).add(lib.SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports: 1_000 * i }));
      tx.sign(from);
      return Buffer.from(tx.serialize()).toString('hex');
    };
    assert.equal(signed(shipped), signed(web3));
  }
});

test('an app may hand it a keypair or an address made with its own copy of the library', () => {
  const theirs = web3.Keypair.generate(), key = new shipped.PublicKey(theirs.publicKey);
  assert.equal(key.toBase58(), theirs.publicKey.toBase58());
  assert.ok(key.equals(theirs.publicKey) && theirs.publicKey.equals(key));
  const tx = new shipped.Transaction({ feePayer: theirs.publicKey, blockhash: bs58.encode(new Uint8Array(32).fill(7)), lastValidBlockHeight: 1 }).add(shipped.SystemProgram.transfer({ fromPubkey: theirs.publicKey, toPubkey: key, lamports: 5 }));
  tx.sign(theirs);
  assert.ok(web3.Transaction.from(tx.serialize()).verifySignatures());
});

test('the holder check signs with an app\u2019s own keypair', async () => {
  const embed = (await import(pathToFileURL(join(dist, 'embed.js')).href)) as typeof import('../src/embed.ts');
  const theirs = web3.Keypair.generate(), own = shipped.Keypair.fromSecretKey(theirs.secretKey);
  assert.deepEqual(await embed.holderCheckProof(theirs, 'my-app', 1_700_000_000_000), await embed.holderCheckProof(own, 'my-app', 1_700_000_000_000));
});
